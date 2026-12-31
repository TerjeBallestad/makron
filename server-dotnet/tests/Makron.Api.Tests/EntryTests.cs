using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Makron.Api.Data;

namespace Makron.Api.Tests;

public class EntryTests(MakronFactory factory) : IClassFixture<MakronFactory>
{
    private const string AdaMail = "ada@turtle.test";
    private const string CarolMail = "carol@both.test";

    [Theory]
    [InlineData(90, null, null, 90)]
    [InlineData(1440, null, null, 1440)]
    [InlineData(null, "09:00", "10:30", 90)]
    [InlineData(null, "23:00", "01:00", 120)] // An end before the start is the next morning.
    [InlineData(null, "22:00", "00:00", 120)]
    public async Task Hours_are_logged_as_minutes_or_as_start_and_end(
        int? minutes,
        string? start,
        string? end,
        int expected
    )
    {
        var carol = await Carol();
        var on = await factory.PutOnProject(CarolMail, factory.Turtle, $"T{Guid.NewGuid()}");
        var made = await Log(
            carol,
            new
            {
                assignmentId = on,
                date = "2026-03-02",
                minutes,
                start,
                end,
                label = " Build ",
                note = "n",
            }
        );
        Assert.Equal((expected, "Build", "n"), (made.Minutes, made.Label, made.Note));
        Assert.Equal((start, end), (made.Start?[..5], made.End?[..5]));
        Assert.Contains(await List(carol, "2026-03-02", "2026-03-02"), e => e == made);
    }

    [Theory]
    [InlineData(0, null, null)]
    [InlineData(-5, null, null)]
    [InlineData(1441, null, null)]
    [InlineData(null, null, null)]
    [InlineData(null, "09:00", null)]
    [InlineData(null, null, "09:00")]
    [InlineData(null, "09:00", "09:00")]
    [InlineData(null, "09:00:30", "10:00")]
    [InlineData(60, "09:00", "10:00")]
    public async Task A_time_that_makes_no_sense_is_refused(int? minutes, string? start, string? end)
    {
        var carol = await Carol();
        var on = await factory.PutOnProject(CarolMail, factory.Turtle, $"B{Guid.NewGuid()}");
        var res = await carol.PostAsJsonAsync(
            "/api/entries",
            new
            {
                assignmentId = on,
                date = "2026-03-03",
                minutes,
                start,
                end,
            }
        );
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task An_employee_reaches_only_their_own_entries()
    {
        var ada = await factory.LoginAs(AdaMail);
        var carol = await Carol();
        var adaOn = await factory.PutOnProject(AdaMail, factory.Turtle, "ADAONLY");
        var adas = await Log(ada, Hour(adaOn, "2026-03-04"));
        var adaMember = await factory.MembershipOf(AdaMail, factory.Turtle);

        var list = await carol.GetAsync(
            $"/api/entries?from=2026-03-04&to=2026-03-04&memberId={adaMember}"
        );
        Assert.Equal(HttpStatusCode.Forbidden, list.StatusCode);
        Assert.DoesNotContain(await List(carol, "2026-03-04", "2026-03-04"), e => e.Id == adas.Id);

        var log = await carol.PostAsJsonAsync("/api/entries", Hour(adaOn, "2026-03-04"));
        Assert.Equal(HttpStatusCode.NotFound, log.StatusCode);
        var edit = await carol.PatchAsJsonAsync($"/api/entries/{adas.Id}", new { note = "x" });
        Assert.Equal(HttpStatusCode.NotFound, edit.StatusCode);
        var delete = await carol.DeleteAsync($"/api/entries/{adas.Id}");
        Assert.Equal(HttpStatusCode.NotFound, delete.StatusCode);
        Assert.Contains(await List(ada, "2026-03-04", "2026-03-04"), e => e == adas);
    }

    [Fact]
    public async Task An_admin_does_not_reach_another_company()
    {
        var ada = await factory.LoginAs(AdaMail);
        var bob = await factory.LoginAs("bob@other.test");
        var bobOn = await factory.PutOnProject("bob@other.test", factory.Other, "BOBS");
        var bobs = await Log(bob, Hour(bobOn, "2026-03-05"));
        var bobMember = await factory.MembershipOf("bob@other.test", factory.Other);

        Assert.Empty(await List(ada, "2026-03-05", "2026-03-05", bobMember));
        var log = await ada.PostAsJsonAsync("/api/entries", Hour(bobOn, "2026-03-05"));
        Assert.Equal(HttpStatusCode.NotFound, log.StatusCode);
        var edit = await ada.PatchAsJsonAsync($"/api/entries/{bobs.Id}", new { note = "x" });
        Assert.Equal(HttpStatusCode.NotFound, edit.StatusCode);
        var delete = await ada.DeleteAsync($"/api/entries/{bobs.Id}");
        Assert.Equal(HttpStatusCode.NotFound, delete.StatusCode);
    }

    [Fact]
    public async Task An_admins_change_to_another_persons_hours_is_marked_and_their_own_is_not()
    {
        var ada = await factory.LoginAs(AdaMail);
        var carol = await Carol();
        var carolOn = await factory.PutOnProject(CarolMail, factory.Turtle, "MARKED");
        var carols = await Log(carol, Hour(carolOn, "2026-03-06"));
        Assert.False(carols.EditedByAdmin);

        var edited = await Edit(ada, carols.Id, new { minutes = 30 });
        Assert.Equal((30, true), (edited.Minutes, edited.EditedByAdmin));
        // The employee's next edit does not wash the mark off.
        Assert.True((await Edit(carol, carols.Id, new { note = "mine" })).EditedByAdmin);
        Assert.True((await Log(ada, Hour(carolOn, "2026-03-06"))).EditedByAdmin);

        var adaOn = await factory.PutOnProject(AdaMail, factory.Turtle, "UNMARKED");
        var own = await Log(ada, Hour(adaOn, "2026-03-06"));
        Assert.False((await Edit(ada, own.Id, new { minutes = 30 })).EditedByAdmin);
    }

    [Fact]
    public async Task An_employee_neither_sees_nor_sets_billable()
    {
        var carol = await Carol();
        var on = await factory.PutOnProject(CarolMail, factory.Turtle, "MONEY", rate: 1500);
        var entry = await Log(carol, Hour(on, "2026-03-07"));

        var raw = await carol.GetFromJsonAsync<JsonElement>(
            "/api/entries?from=2026-03-07&to=2026-03-07"
        );
        Assert.DoesNotContain(
            raw[0].EnumerateObject(),
            f =>
                f.Name.Contains("bill", StringComparison.OrdinalIgnoreCase)
                || f.Name.Contains("rate", StringComparison.OrdinalIgnoreCase)
                || f.Name.Contains("amount", StringComparison.OrdinalIgnoreCase)
        );

        var create = await carol.PostAsJsonAsync(
            "/api/entries",
            new
            {
                assignmentId = on,
                date = "2026-03-07",
                minutes = 60,
                billable = false,
            }
        );
        Assert.Equal(HttpStatusCode.Forbidden, create.StatusCode);
        var edit = await carol.PatchAsJsonAsync($"/api/entries/{entry.Id}", new { billable = false });
        Assert.Equal(HttpStatusCode.Forbidden, edit.StatusCode);
    }

    [Fact]
    public async Task Hours_are_billable_from_the_date_the_rate_is_valid_also_when_it_comes_late()
    {
        var ada = await factory.LoginAs(AdaMail);
        var on = await factory.PutOnProject(AdaMail, factory.Turtle, "LATERATE");
        var before = await Log(ada, Hour(on, "2026-03-09"));
        var after = await Log(ada, Hour(on, "2026-03-10"));
        Assert.Equal((false, false), (before.Billable, after.Billable));

        await ada.PutAsJsonAsync($"/api/assignments/{on}/rates/2026-03-10", new { rate = 1000 });
        var list = await List(ada, "2026-03-09", "2026-03-10");
        Assert.False(list.Single(e => e.Id == before.Id).Billable);
        Assert.True(list.Single(e => e.Id == after.Id).Billable);
    }

    [Fact]
    public async Task An_admins_billable_exception_stays_until_the_hours_move_to_other_work()
    {
        var ada = await factory.LoginAs(AdaMail);
        var on = await factory.PutOnProject(AdaMail, factory.Turtle, "FREE", rate: 1000);
        var other = await factory.PutOnProject(AdaMail, factory.Turtle, "PAID", rate: 1000);
        var entry = await Log(ada, Hour(on, "2026-03-11"));
        Assert.False((await Edit(ada, entry.Id, new { billable = false })).Billable);
        Assert.False((await Edit(ada, entry.Id, new { date = "2026-03-12", minutes = 5 })).Billable);
        Assert.True((await Edit(ada, entry.Id, new { assignmentId = other })).Billable);
    }

    [Fact]
    public async Task Ended_and_archived_work_takes_no_new_hours_but_old_ones_can_be_fixed()
    {
        var carol = await Carol();
        var open = await factory.PutOnProject(CarolMail, factory.Turtle, "STILLOPEN");
        var ended = await factory.PutOnProject(CarolMail, factory.Turtle, "NOWENDED");
        var archived = await factory.PutOnProject(CarolMail, factory.Turtle, "NOWARCHIVED");
        var old = await Log(carol, Hour(ended, "2026-03-13"));
        var movable = await Log(carol, Hour(open, "2026-03-13"));
        await factory.WithDb(async db =>
        {
            await db
                .Assignments.IgnoreQueryFilters()
                .Where(a => a.Id == ended)
                .ExecuteUpdateAsync(s => s.SetProperty(a => a.EndedAt, DateTimeOffset.UtcNow));
            return await db
                .Projects.IgnoreQueryFilters()
                .Where(p => p.Code == "NOWARCHIVED")
                .ExecuteUpdateAsync(s => s.SetProperty(p => p.Archived, true));
        });

        foreach (var closed in new[] { ended, archived })
        {
            var log = await carol.PostAsJsonAsync("/api/entries", Hour(closed, "2026-03-13"));
            Assert.Equal(HttpStatusCode.Conflict, log.StatusCode);
            var move = await carol.PatchAsJsonAsync(
                $"/api/entries/{movable.Id}",
                new { assignmentId = closed }
            );
            Assert.Equal(HttpStatusCode.Conflict, move.StatusCode);
        }
        Assert.Equal(15, (await Edit(carol, old.Id, new { minutes = 15 })).Minutes);
        Assert.Contains(
            await List(carol, "2026-03-13", "2026-03-13"),
            e => e.Id == old.Id && e.ProjectCode == "NOWENDED"
        );
    }

    [Fact]
    public async Task An_edit_changes_only_what_it_names_and_replaces_the_time_as_a_whole()
    {
        var carol = await Carol();
        var on = await factory.PutOnProject(CarolMail, factory.Turtle, "PARTS");
        var entry = await Log(
            carol,
            new
            {
                assignmentId = on,
                date = "2026-03-14",
                start = "09:00",
                end = "10:00",
                label = "L",
                note = "N",
            }
        );
        var noted = await Edit(carol, entry.Id, new { note = "" });
        Assert.Equal(entry with { Note = "" }, noted);
        var timed = await Edit(carol, entry.Id, new { minutes = 45 });
        Assert.Equal((45, null, null, "L"), (timed.Minutes, timed.Start, timed.End, timed.Label));
        var half = await carol.PatchAsJsonAsync($"/api/entries/{entry.Id}", new { start = "08:00" });
        Assert.Equal(HttpStatusCode.BadRequest, half.StatusCode);
    }

    [Fact]
    public async Task Hours_cannot_move_to_another_persons_assignment()
    {
        var ada = await factory.LoginAs(AdaMail);
        var adaOn = await factory.PutOnProject(AdaMail, factory.Turtle, "ADAS");
        var carolOn = await factory.PutOnProject(CarolMail, factory.Turtle, "CAROLS");
        var entry = await Log(ada, Hour(adaOn, "2026-03-15"));
        // Ada is an admin and may reach both, but the hours are hers.
        var res = await ada.PatchAsJsonAsync(
            $"/api/entries/{entry.Id}",
            new { assignmentId = carolOn }
        );
        Assert.Equal(HttpStatusCode.NotFound, res.StatusCode);
    }

    [Fact]
    public async Task A_deleted_entry_is_gone()
    {
        var carol = await Carol();
        var on = await factory.PutOnProject(CarolMail, factory.Turtle, "DELETED");
        var entry = await Log(carol, Hour(on, "2026-03-16"));
        var res = await carol.DeleteAsync($"/api/entries/{entry.Id}");
        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
        Assert.Empty(await List(carol, "2026-03-16", "2026-03-16"));
    }

    [Theory]
    [InlineData("2026-03-02", "2026-03-01")]
    [InlineData("2025-01-01", "2026-01-02")]
    public async Task A_backwards_or_endless_range_is_refused(string from, string to)
    {
        var res = await (await Carol()).GetAsync($"/api/entries?from={from}&to={to}");
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task Postgres_refuses_an_entry_whose_person_is_not_the_assignments()
    {
        var on = await factory.PutOnProject(CarolMail, factory.Turtle, "MISMATCH");
        var ada = await factory.MembershipOf(AdaMail, factory.Turtle);
        var ex = await Assert.ThrowsAsync<DbUpdateException>(() =>
            factory.WithDb(db =>
            {
                db.Add(
                    new Entry
                    {
                        AssignmentId = on,
                        MembershipId = ada,
                        EntryDate = new DateOnly(2026, 3, 17),
                        Minutes = 60,
                    }
                );
                return db.SaveChangesAsync();
            })
        );
        Assert.Equal(
            PostgresErrorCodes.ForeignKeyViolation,
            Assert.IsType<PostgresException>(ex.InnerException).SqlState
        );
    }

    [Fact]
    public async Task Templates_are_a_persons_own()
    {
        var ada = await factory.LoginAs(AdaMail);
        var carol = await Carol();
        var on = await factory.PutOnProject(CarolMail, factory.Turtle, "STAMP");
        var res = await carol.PostAsJsonAsync(
            "/api/templates",
            new { label = " Stand-up ", assignmentId = on }
        );
        var made = (await res.Content.ReadFromJsonAsync<TemplateBody>())!;
        Assert.Equal(("Stand-up", (Guid?)on), (made.Label, made.AssignmentId));

        var url = $"/api/templates/{made.Id}";
        Assert.Empty((await ada.GetFromJsonAsync<List<TemplateBody>>("/api/templates"))!);
        var steal = await ada.PutAsJsonAsync(url, new { label = "Mine" });
        Assert.Equal(HttpStatusCode.NotFound, steal.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await ada.DeleteAsync(url)).StatusCode);
        var borrow = await ada.PostAsJsonAsync(
            "/api/templates",
            new { label = "Hers", assignmentId = on }
        );
        Assert.Equal(HttpStatusCode.NotFound, borrow.StatusCode);
        var empty = await carol.PutAsJsonAsync(url, new { label = " " });
        Assert.Equal(HttpStatusCode.BadRequest, empty.StatusCode);

        await carol.PutAsJsonAsync(url, new { label = "Retro" });
        Assert.Equal(
            [new TemplateBody(made.Id, "Retro", null)],
            await carol.GetFromJsonAsync<List<TemplateBody>>("/api/templates")
        );
        await carol.PostAsJsonAsync("/api/session/company", new { companyId = factory.Other.Id });
        Assert.Empty((await carol.GetFromJsonAsync<List<TemplateBody>>("/api/templates"))!);
        await carol.PostAsJsonAsync("/api/session/company", new { companyId = factory.Turtle.Id });
        Assert.Equal(HttpStatusCode.NoContent, (await carol.DeleteAsync(url)).StatusCode);
    }

    private Task<HttpClient> Carol() => factory.LoginInTurtle(CarolMail);

    private static object Hour(Guid assignmentId, string date) =>
        new
        {
            assignmentId,
            date,
            minutes = 60,
        };

    private static async Task<EntryBody> Log(HttpClient http, object body)
    {
        var res = await http.PostAsJsonAsync("/api/entries", body);
        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        return (await res.Content.ReadFromJsonAsync<EntryBody>())!;
    }

    private static async Task<EntryBody> Edit(HttpClient http, Guid id, object body)
    {
        var res = await http.PatchAsJsonAsync($"/api/entries/{id}", body);
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        return (await res.Content.ReadFromJsonAsync<EntryBody>())!;
    }

    private static async Task<List<EntryBody>> List(
        HttpClient http,
        string from,
        string to,
        Guid? memberId = null
    ) =>
        (
            await http.GetFromJsonAsync<List<EntryBody>>(
                $"/api/entries?from={from}&to={to}" + (memberId == null ? "" : $"&memberId={memberId}")
            )
        )!;

    private record EntryBody(
        Guid Id,
        Guid AssignmentId,
        string ProjectCode,
        string Date,
        int Minutes,
        string? Start,
        string? End,
        string Label,
        string Note,
        bool EditedByAdmin,
        bool? Billable
    );

    private record TemplateBody(Guid Id, string Label, Guid? AssignmentId);
}
