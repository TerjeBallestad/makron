using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Makron.Api.Data;

namespace Makron.Api.Tests;

public class TimerTests(MakronFactory factory) : IClassFixture<MakronFactory>, IAsyncLifetime
{
    private const string CarolMail = "carol@both.test";

    // Every test uses Carol's one timer, and tests in a class run one at a time.
    public Task InitializeAsync() =>
        factory.WithDb(db => db.RunningTimers.ExecuteDeleteAsync());

    public Task DisposeAsync() => Task.CompletedTask;

    [Fact]
    public async Task A_stopped_timer_becomes_an_entry()
    {
        var carol = await Carol();
        var on = await On("TIMED");
        Assert.Null(await Current(carol));
        var started = DateTimeOffset.UtcNow.AddMinutes(-90);
        var res = await carol.PostAsJsonAsync(
            "/api/timer",
            new
            {
                assignmentId = on,
                label = "Work",
                note = "N",
                startedAt = started,
            }
        );
        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        Assert.Equal("TIMED", (await Current(carol))!.ProjectCode);

        var stopped = await Stop(carol);
        Assert.InRange(stopped.Minutes, 90, 91);
        Assert.Null(await Current(carol));
        var entry = await Saved(stopped.EntryId);
        Assert.Equal(("Work", "N", on), (entry.Label, entry.Note, entry.AssignmentId));
        Assert.Equal((stopped.Minutes, stopped.Date), (entry.Minutes, entry.EntryDate));
    }

    [Fact]
    public async Task A_second_timer_is_refused_and_the_first_keeps_running()
    {
        var carol = await Carol();
        await Start(carol, await On("FIRST"));
        var res = await carol.PostAsJsonAsync(
            "/api/timer",
            new { assignmentId = await On("SECOND") }
        );
        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
        Assert.Equal("FIRST", (await Current(carol))!.ProjectCode);
    }

    // Winter: Oslo is UTC+1. The clock goes forward on 29 March 2026 at 01:00 UTC.
    [Theory]
    [InlineData("2026-01-12T08:00:50Z", "2026-01-12T09:30:10Z", "2026-01-12", "09:00", "10:30", 90)]
    [InlineData("2026-01-12T22:30:00Z", "2026-01-13T01:00:00Z", "2026-01-12", "23:30", "02:00", 150)]
    [InlineData("2026-01-12T23:30:00Z", "2026-01-13T00:30:00Z", "2026-01-13", "00:30", "01:30", 60)]
    [InlineData("2026-03-29T00:30:00Z", "2026-03-29T01:30:00Z", "2026-03-29", "01:30", "03:30", 60)]
    [InlineData("2026-01-12T08:00:00Z", "2026-01-13T08:00:00Z", "2026-01-12", "09:00", "09:00", 1440)]
    public async Task The_entry_is_in_the_companys_local_time_on_the_day_it_started(
        string started,
        string stoppedAt,
        string date,
        string start,
        string end,
        int minutes
    )
    {
        var carol = await Carol();
        await Running(await On($"Z{Guid.NewGuid()}"), DateTimeOffset.Parse(started));
        var entry = await Saved((await Stop(carol, stoppedAt)).EntryId);
        Assert.Equal(DateOnly.Parse(date), entry.EntryDate);
        Assert.Equal(TimeOnly.Parse(start), entry.StartTime);
        Assert.Equal(TimeOnly.Parse(end), entry.EndTime);
        Assert.Equal(minutes, entry.Minutes);
    }

    [Fact]
    public async Task A_timer_past_24_hours_needs_the_time_it_should_have_stopped()
    {
        var carol = await Carol();
        await Running(await On("FORGOTTEN"), DateTimeOffset.UtcNow.AddHours(-30));
        var now = await carol.PostAsJsonAsync("/api/timer/stop", new { });
        Assert.Equal(HttpStatusCode.Conflict, now.StatusCode);
        Assert.NotNull(await Current(carol));

        var typed = DateTimeOffset.UtcNow.AddHours(-28);
        Assert.InRange((await Stop(carol, typed.ToString("O"))).Minutes, 119, 121);
    }

    [Fact]
    public async Task A_stop_before_the_start_or_in_the_future_is_refused()
    {
        var carol = await Carol();
        await Running(await On("BADSTOP"), DateTimeOffset.UtcNow.AddHours(-1));
        foreach (var hours in new[] { -2, 1 })
        {
            var res = await carol.PostAsJsonAsync(
                "/api/timer/stop",
                new { stoppedAt = DateTimeOffset.UtcNow.AddHours(hours) }
            );
            Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
        }
        Assert.NotNull(await Current(carol));
    }

    [Fact]
    public async Task A_timer_stopped_within_the_minute_leaves_no_entry()
    {
        var carol = await Carol();
        await Running(await On("BLINK"), DateTimeOffset.Parse("2026-01-12T08:00:10Z"));
        var stopped = await Stop(carol, "2026-01-12T08:00:50Z");
        Assert.Equal((null, 0), (stopped.EntryId, stopped.Minutes));
        Assert.Null(await Current(carol));
    }

    [Fact]
    public async Task Two_stops_at_the_same_moment_make_one_entry()
    {
        var laptop = await Carol();
        var desktop = await Carol();
        var on = await On("DOUBLE");
        for (var round = 1; round <= 20; round++)
        {
            await Running(on, DateTimeOffset.UtcNow.AddHours(-1));
            var both = await Task.WhenAll(
                laptop.PostAsJsonAsync("/api/timer/stop", new { }),
                desktop.PostAsJsonAsync("/api/timer/stop", new { })
            );
            Assert.Equal(
                [HttpStatusCode.OK, HttpStatusCode.NotFound],
                both.Select(r => r.StatusCode).Order()
            );
            var entries = await factory.WithDb(db =>
                db.Entries.IgnoreQueryFilters().CountAsync(e => e.AssignmentId == on)
            );
            Assert.Equal(round, entries);
        }
    }

    [Fact]
    public async Task A_running_timer_can_be_corrected_and_discarded()
    {
        var carol = await Carol();
        await Start(carol, await On("WRONG"));
        var startedAt = DateTimeOffset.UtcNow.AddHours(-2);
        var res = await carol.PatchAsJsonAsync(
            "/api/timer",
            new
            {
                assignmentId = await On("RIGHT"),
                label = "New",
                startedAt,
            }
        );
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var timer = (await Current(carol))!;
        Assert.Equal(("RIGHT", "New"), (timer.ProjectCode, timer.Label));
        Assert.Equal(startedAt, timer.StartedAt, TimeSpan.FromMilliseconds(1));

        Assert.Equal(HttpStatusCode.NoContent, (await carol.DeleteAsync("/api/timer")).StatusCode);
        Assert.Null(await Current(carol));
        var again = await carol.PostAsJsonAsync("/api/timer/stop", new { });
        Assert.Equal(HttpStatusCode.NotFound, again.StatusCode);
    }

    [Fact]
    public async Task A_start_outside_the_last_24_hours_is_refused()
    {
        var carol = await Carol();
        var on = await On("BADSTART");
        foreach (var hours in new[] { -25, 1 })
        {
            var res = await carol.PostAsJsonAsync(
                "/api/timer",
                new { assignmentId = on, startedAt = DateTimeOffset.UtcNow.AddHours(hours) }
            );
            Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
        }
    }

    [Fact]
    public async Task A_timer_runs_only_on_the_callers_own_open_work()
    {
        var carol = await Carol();
        var adas = await factory.PutOnProject("ada@turtle.test", factory.Turtle, "NOTCAROLS");
        var closed = await On("SHUT");
        await factory.WithDb(db =>
            db.Assignments.IgnoreQueryFilters()
                .Where(a => a.Id == closed)
                .ExecuteUpdateAsync(s => s.SetProperty(a => a.EndedAt, DateTimeOffset.UtcNow))
        );
        async Task Refused(Guid on, HttpStatusCode expected)
        {
            var start = await carol.PostAsJsonAsync("/api/timer", new { assignmentId = on });
            Assert.Equal(expected, start.StatusCode);
            await Running(await On($"R{Guid.NewGuid()}"), DateTimeOffset.UtcNow);
            var edit = await carol.PatchAsJsonAsync("/api/timer", new { assignmentId = on });
            Assert.Equal(expected, edit.StatusCode);
            await carol.DeleteAsync("/api/timer");
        }
        await Refused(adas, HttpStatusCode.NotFound);
        await Refused(closed, HttpStatusCode.Conflict);
    }

    [Fact]
    public async Task A_timer_from_another_company_is_seen_and_stops_into_that_company()
    {
        var carol = await Carol();
        await Start(carol, await On("ACROSS"));
        await carol.PostAsJsonAsync("/api/session/company", new { companyId = factory.Other.Id });

        Assert.Equal(factory.Turtle.Id, (await Current(carol))!.CompanyId);
        var theirs = await factory.PutOnProject(CarolMail, factory.Other, "ELSEWHERE");
        var second = await carol.PostAsJsonAsync("/api/timer", new { assignmentId = theirs });
        Assert.Equal(HttpStatusCode.Conflict, second.StatusCode);

        await factory.WithDb(db =>
            db.RunningTimers.ExecuteUpdateAsync(s =>
                s.SetProperty(t => t.StartedAt, DateTimeOffset.UtcNow.AddHours(-1))
            )
        );
        var entry = await Saved((await Stop(carol)).EntryId);
        var inTurtle = await factory.MembershipOf(CarolMail, factory.Turtle);
        Assert.Equal(inTurtle, entry.MembershipId);
    }

    [Fact]
    public async Task Another_persons_timer_is_not_touched()
    {
        var carol = await Carol();
        await Start(carol, await On("PRIVATE"));
        var ada = await factory.LoginAs("ada@turtle.test");
        Assert.Null(await Current(ada));
        var stop = await ada.PostAsJsonAsync("/api/timer/stop", new { });
        Assert.Equal(HttpStatusCode.NotFound, stop.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await ada.DeleteAsync("/api/timer")).StatusCode);
        Assert.NotNull(await Current(carol));
    }

    private Task<HttpClient> Carol() => factory.LoginInTurtle(CarolMail);

    private Task<Guid> On(string code) => factory.PutOnProject(CarolMail, factory.Turtle, code);

    private static async Task Start(HttpClient http, Guid assignmentId)
    {
        var res = await http.PostAsJsonAsync("/api/timer", new { assignmentId });
        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
    }

    // Carol's timer as if she had started it then.
    private Task<int> Running(Guid assignmentId, DateTimeOffset startedAt) =>
        factory.WithDb(async db =>
        {
            var carol = await db
                .Users.Where(u => u.Email == CarolMail)
                .Select(u => u.Id)
                .SingleAsync();
            db.Add(
                new RunningTimer
                {
                    UserId = carol,
                    AssignmentId = assignmentId,
                    StartedAt = startedAt.ToUniversalTime(),
                }
            );
            return await db.SaveChangesAsync();
        });

    private static async Task<StoppedBody> Stop(HttpClient http, string? stoppedAt = null)
    {
        var res = await http.PostAsJsonAsync("/api/timer/stop", new { stoppedAt });
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        return (await res.Content.ReadFromJsonAsync<StoppedBody>())!;
    }

    private static async Task<TimerBody?> Current(HttpClient http) =>
        (await http.GetFromJsonAsync<CurrentBody>("/api/timer"))!.Timer;

    private Task<Entry> Saved(Guid? id) =>
        factory.WithDb(db => db.Entries.IgnoreQueryFilters().SingleAsync(e => e.Id == id));

    private record CurrentBody(TimerBody? Timer);

    private record TimerBody(
        Guid AssignmentId,
        Guid CompanyId,
        string ProjectCode,
        string Label,
        string Note,
        DateTimeOffset StartedAt
    );

    private record StoppedBody(Guid? EntryId, DateOnly Date, int Minutes);
}
