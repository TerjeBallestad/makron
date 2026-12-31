using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Makron.Api.Data;
using Makron.Api.Segments;

namespace Makron.Api.Tests;

public class SegmentTests(MakronFactory factory) : IClassFixture<MakronFactory>
{
    private const string AdaMail = "ada@turtle.test";

    // Monday 2 March 2026.
    private const string Week = "2026-03-02";

    [Theory]
    [InlineData("2026-03-02", "2026-03-02", "2026-03-08")] // Monday
    [InlineData("2026-03-08", "2026-03-02", "2026-03-08")] // Sunday
    [InlineData("2026-04-30", "2026-04-27", "2026-04-30")] // The month ends on a Thursday.
    [InlineData("2026-05-01", "2026-05-01", "2026-05-03")]
    [InlineData("2027-01-01", "2027-01-01", "2027-01-03")]
    [InlineData("9999-12-31", "9999-12-27", "9999-12-31")]
    public void A_segment_is_one_week_inside_one_month(string date, string start, string end)
    {
        Assert.Equal(
            new Segment(DateOnly.Parse(start), DateOnly.Parse(end)),
            Segment.Of(DateOnly.Parse(date))
        );
    }

    [Fact]
    public async Task The_list_has_every_segment_that_touches_the_range_with_its_state()
    {
        var p = await Person();
        await Log(p, "2026-04-28", 60);
        await Log(p, "2026-04-30", 30);
        await Log(p, "2026-05-01", 45);
        await Ok(p.Http, "/api/segments/2026-04-27/submit");
        await Ok(await Ada(), Path(p, "2026-04-27", "approve"));
        await Ok(p.Http, "/api/segments/2026-05-01/submit");

        var list = await Segments(p.Http, "2026-04-29", "2026-05-04");
        Assert.Equal(
            [
                ("2026-04-27", "2026-04-30", 90, true, true),
                ("2026-05-01", "2026-05-03", 45, true, false),
                ("2026-05-04", "2026-05-10", 0, false, false),
            ],
            list.Select(s =>
                (s.Start, s.End, s.Minutes, s.SubmittedAt != null, s.ApprovedAt != null)
            )
        );
        Assert.Equal(list, await Segments(await Ada(), "2026-04-29", "2026-05-04", p.MemberId));
    }

    [Fact]
    public async Task Submitted_hours_are_closed_for_their_owner_until_a_withdraw()
    {
        var p = await Person();
        var entry = await Log(p, "2026-03-03", 60);
        var outside = await Log(p, "2026-03-10", 60);
        await Ok(p.Http, $"/api/segments/{Week}/submit");

        await AssertClosed(p.Http, p, entry, outside);
        Assert.Equal(60, (await Saved(entry)).Minutes);

        await Ok(p.Http, $"/api/segments/{Week}/withdraw");
        await Status(HttpStatusCode.OK, Edit(p.Http, entry, new { minutes = 30 }));
        await Log(p, "2026-03-04", 60);
        await Status(HttpStatusCode.NoContent, p.Http.DeleteAsync($"/api/entries/{entry}"));
    }

    [Fact]
    public async Task An_admin_corrects_submitted_hours_but_not_approved_ones()
    {
        var ada = await Ada();
        var p = await Person();
        var entry = await Log(p, "2026-03-03", 60);
        var outside = await Log(p, "2026-03-10", 60);
        await Ok(p.Http, $"/api/segments/{Week}/submit");
        await Status(HttpStatusCode.OK, Edit(ada, entry, new { minutes = 90 }));

        await Ok(ada, Path(p, Week, "approve"));
        await AssertClosed(ada, p, entry, outside);
        await AssertClosed(p.Http, p, entry, outside);
        await Status(HttpStatusCode.Conflict, Edit(ada, entry, new { billable = false }));
        Assert.Equal(90, (await Saved(entry)).Minutes);

        // A release leaves it submitted: the admin corrects, or the person withdraws.
        await Ok(ada, Path(p, Week, "release"));
        await Status(HttpStatusCode.OK, Edit(ada, entry, new { minutes = 30 }));
        await Status(HttpStatusCode.Conflict, Edit(p.Http, entry, new { minutes = 15 }));
        await Ok(p.Http, $"/api/segments/{Week}/withdraw");
        await Status(HttpStatusCode.OK, Edit(p.Http, entry, new { minutes = 15 }));
    }

    [Fact]
    public async Task An_admin_withdraws_their_own_hours_before_changing_them()
    {
        var admin = await Person(Role.Admin);
        var entry = await Log(admin, "2026-03-03", 60);
        await Ok(admin.Http, $"/api/segments/{Week}/submit");
        await Status(HttpStatusCode.Conflict, Edit(admin.Http, entry, new { minutes = 30 }));
        // A company with one person must be able to approve too.
        await Ok(admin.Http, Path(admin, Week, "approve"));
    }

    [Fact]
    public async Task An_approval_needs_a_submit_and_blocks_a_withdraw()
    {
        var ada = await Ada();
        var p = await Person();
        await Status(HttpStatusCode.Conflict, Post(ada, Path(p, Week, "approve")));
        await Ok(p.Http, $"/api/segments/{Week}/submit");
        await Ok(ada, Path(p, Week, "approve"));
        await Status(
            HttpStatusCode.Conflict,
            Post(p.Http, $"/api/segments/{Week}/withdraw")
        );
        var segment = Assert.Single(await Segments(p.Http, Week, Week));
        Assert.NotNull(segment.SubmittedAt);
        Assert.NotNull(segment.ApprovedAt);
    }

    [Fact]
    public async Task The_last_hours_of_a_deactivated_person_can_be_approved_without_a_submit()
    {
        var ada = await Ada();
        var p = await Person(rate: 1000);
        var entry = await Log(p, "2026-03-03", 60);
        await Ok(ada, $"/api/members/{p.MemberId}/deactivate");
        await Ok(ada, Path(p, Week, "approve"));
        Assert.Equal(1000, (await Saved(entry)).FrozenAmount);
    }

    [Fact]
    public async Task Only_an_admin_of_the_company_approves_and_releases()
    {
        var p = await Person();
        await Ok(p.Http, $"/api/segments/{Week}/submit");
        var bob = await factory.LoginAs("bob@other.test");
        foreach (var verb in new[] { "approve", "release" })
        {
            await Status(HttpStatusCode.Forbidden, Post(p.Http, Path(p, Week, verb)));
            await Status(HttpStatusCode.NotFound, Post(bob, Path(p, Week, verb)));
        }
        await Status(HttpStatusCode.Forbidden, p.Http.GetAsync("/api/segments/waiting"));
        Assert.DoesNotContain(await Waiting(bob), w => w.MemberId == p.MemberId);

        var other = await Person();
        await Status(
            HttpStatusCode.Forbidden,
            other.Http.GetAsync($"/api/segments?from={Week}&to={Week}&memberId={p.MemberId}")
        );
        // Another company's admin sees an empty week, not that it is submitted.
        var seen = Assert.Single(await Segments(bob, Week, Week, p.MemberId));
        Assert.Null(seen.SubmittedAt);
        await Ok(await Ada(), Path(p, Week, "approve"));
        seen = Assert.Single(await Segments(bob, Week, Week, p.MemberId));
        Assert.Null(seen.ApprovedAt);
    }

    [Fact]
    public async Task Waiting_holds_what_is_submitted_and_not_approved()
    {
        var ada = await Ada();
        var p = await Person();
        async Task<IEnumerable<string>> Mine() =>
            (await Waiting(ada)).Where(w => w.MemberId == p.MemberId).Select(w => w.Start);

        await Ok(p.Http, "/api/segments/2026-03-09/submit");
        await Ok(p.Http, $"/api/segments/{Week}/submit");
        Assert.Equal(["2026-03-09", Week], await Mine());
        await Ok(ada, Path(p, Week, "approve"));
        Assert.Equal(["2026-03-09"], await Mine());
        await Ok(ada, Path(p, Week, "release"));
        Assert.Equal(["2026-03-09", Week], await Mine());
    }

    [Fact]
    public async Task A_date_that_starts_no_segment_is_refused()
    {
        var ada = await Ada();
        var p = await Person();
        foreach (var verb in new[] { "submit", "withdraw" })
        {
            await Status(
                HttpStatusCode.BadRequest,
                Post(p.Http, $"/api/segments/2026-03-03/{verb}")
            );
        }
        foreach (var verb in new[] { "approve", "release" })
        {
            await Status(HttpStatusCode.BadRequest, Post(ada, Path(p, "2026-03-03", verb)));
        }
    }

    [Fact]
    public async Task An_approval_freezes_the_money_and_a_release_prices_it_again()
    {
        var ada = await Ada();
        var p = await Person(rate: 1000);
        var entry = await Log(p, "2026-03-03", 50);
        Assert.Equal((true, 1000m, 833.33m), await Money(ada, p, entry));
        await Ok(p.Http, $"/api/segments/{Week}/submit");

        // A submit freezes nothing (DD-030).
        await SetRate(ada, p, "2026-03-01", 1200);
        Assert.Equal((true, 1200m, 1000m), await Money(ada, p, entry));

        await Ok(ada, Path(p, Week, "approve"));
        await SetRate(ada, p, "2026-03-01", 6000);
        Assert.Equal((true, 1200m, 1000m), await Money(ada, p, entry));
        // Approving again changes nothing.
        await Ok(ada, Path(p, Week, "approve"));
        Assert.Equal((true, 1200m, 1000m), await Money(ada, p, entry));

        await Ok(ada, Path(p, Week, "release"));
        Assert.Equal((true, 6000m, 5000m), await Money(ada, p, entry));
        await Ok(ada, Path(p, Week, "approve"));
        Assert.Equal(5000, (await Saved(entry)).FrozenAmount);
    }

    [Fact]
    public async Task Approved_hours_without_a_rate_stay_unbilled_when_a_rate_comes_later()
    {
        var ada = await Ada();
        var p = await Person();
        var entry = await Log(p, "2026-03-03", 60);
        var waiting = await Log(p, "2026-03-10", 60);
        await Ok(p.Http, $"/api/segments/{Week}/submit");
        await Ok(ada, Path(p, Week, "approve"));
        await SetRate(ada, p, "2026-01-01", 1000);
        Assert.Equal((false, null, 0m), await Money(ada, p, entry));
        Assert.Equal((true, 1000m, 1000m), await Money(ada, p, waiting));
    }

    [Fact]
    public async Task The_newest_rate_on_the_date_counts_and_a_half_ore_rounds_up()
    {
        var ada = await Ada();
        var p = await Person(rate: 1000);
        await SetRate(ada, p, "2026-03-04", 0.30m);
        await SetRate(ada, p, "2026-03-06", 2000);
        var before = await Log(p, "2026-03-03", 60);
        var on = await Log(p, "2026-03-04", 1);
        var after = await Log(p, "2026-03-06", 60);
        Assert.Equal((true, 1000m, 1000m), await Money(ada, p, before));
        Assert.Equal((true, 0.30m, 0.01m), await Money(ada, p, on));
        Assert.Equal((true, 2000m, 2000m), await Money(ada, p, after));
    }

    [Fact]
    public async Task An_admins_exception_decides_what_is_billed()
    {
        var ada = await Ada();
        var p = await Person(rate: 1000);
        var free = await Log(p, "2026-03-03", 60);
        await Edit(ada, free, new { billable = false });
        await Ok(p.Http, $"/api/segments/{Week}/submit");
        await Ok(ada, Path(p, Week, "approve"));
        Assert.Equal((false, null, 0m), await Money(ada, p, free));
    }

    [Fact]
    public async Task Billable_hours_without_a_rate_stop_the_approval()
    {
        var ada = await Ada();
        var p = await Person();
        var entry = await Log(p, "2026-03-03", 60);
        await Edit(ada, entry, new { billable = true });
        await Ok(p.Http, $"/api/segments/{Week}/submit");
        await Status(HttpStatusCode.Conflict, Post(ada, Path(p, Week, "approve")));
        Assert.Null((await Saved(entry)).FrozenAmount);
        await SetRate(ada, p, "2026-03-01", 500);
        await Ok(ada, Path(p, Week, "approve"));
        Assert.Equal(500, (await Saved(entry)).FrozenAmount);
    }

    [Fact]
    public async Task An_approval_touches_only_its_own_segment_and_person()
    {
        var ada = await Ada();
        var p = await Person(rate: 1000);
        var q = await Person(rate: 1000);
        var approved = await Log(p, "2026-03-08", 60);
        Guid[] untouched =
        [
            await Log(p, "2026-03-01", 60),
            await Log(p, "2026-03-09", 60),
            await Log(q, "2026-03-03", 60),
        ];
        await Ok(p.Http, $"/api/segments/{Week}/submit");
        await Ok(ada, Path(p, Week, "approve"));
        Assert.NotNull((await Saved(approved)).FrozenAmount);
        foreach (var id in untouched)
        {
            Assert.Null((await Saved(id)).FrozenAmount);
        }
    }

    [Fact]
    public async Task A_week_with_a_running_timer_cannot_be_submitted()
    {
        var p = await Person();
        var start = Segment.Of(LocalTime.DateOf(DateTimeOffset.UtcNow, "Europe/Oslo")).Start;
        var submit = $"/api/segments/{start:yyyy-MM-dd}/submit";
        await Status(HttpStatusCode.Created, StartTimer(p));
        await Status(HttpStatusCode.Conflict, Post(p.Http, submit));
        await Ok(p.Http, $"/api/segments/{Week}/submit"); // Another week.
        await p.Http.DeleteAsync("/api/timer");
        await Ok(p.Http, submit);
        await Status(HttpStatusCode.Conflict, StartTimer(p));
    }

    [Fact]
    public async Task A_timer_neither_moves_nor_stops_into_a_closed_week_and_keeps_running()
    {
        var p = await Person();
        // The start of a running timer, put in the closed week as if the lock had come after it.
        await Ok(p.Http, $"/api/segments/{Week}/submit");
        await Status(HttpStatusCode.Created, StartTimer(p));
        await factory.WithDb(db =>
            db.RunningTimers.Where(t => t.AssignmentId == p.On)
                .ExecuteUpdateAsync(s =>
                    s.SetProperty(t => t.StartedAt, DateTimeOffset.Parse("2026-03-03T08:00Z"))
                )
        );
        var stop = new { stoppedAt = "2026-03-03T09:00:00Z" };
        await Status(HttpStatusCode.Conflict, p.Http.PostAsJsonAsync("/api/timer/stop", stop));
        await Status(
            HttpStatusCode.Conflict,
            p.Http.PatchAsJsonAsync("/api/timer", new { assignmentId = p.On })
        );
        await Ok(p.Http, $"/api/segments/{Week}/withdraw");
        await Status(HttpStatusCode.OK, p.Http.PostAsJsonAsync("/api/timer/stop", stop));
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task A_closed_week_stops_the_timer_also_from_another_company(bool approved)
    {
        const string carolMail = "carol@both.test";
        var carol = await factory.LoginInTurtle(carolMail);
        var member = await factory.MembershipOf(carolMail, factory.Turtle);
        var on = await factory.PutOnProject(carolMail, factory.Turtle, $"S{Guid.NewGuid()}");
        var start = new DateOnly(2026, 3, approved ? 9 : 16);
        await factory.WithDb(async db =>
        {
            db.Add(
                new RunningTimer
                {
                    UserId = await db
                        .Users.Where(u => u.Email == carolMail)
                        .Select(u => u.Id)
                        .SingleAsync(),
                    AssignmentId = on,
                    StartedAt = new DateTimeOffset(start, new TimeOnly(8, 0), TimeSpan.Zero),
                }
            );
            // Only one of the two rows, so each check is proven alone.
            db.Add(
                approved
                    ? new SegmentApproval
                    {
                        MembershipId = member,
                        SegmentStart = start,
                        ApprovedBy = member,
                        ApprovedAt = DateTimeOffset.UtcNow,
                    }
                    : new SegmentSubmit
                    {
                        MembershipId = member,
                        SegmentStart = start,
                        SubmittedAt = DateTimeOffset.UtcNow,
                    }
            );
            return await db.SaveChangesAsync();
        });
        await carol.PostAsJsonAsync("/api/session/company", new { companyId = factory.Other.Id });
        await Status(
            HttpStatusCode.Conflict,
            carol.PostAsJsonAsync("/api/timer/stop", new { stoppedAt = $"{start:yyyy-MM-dd}T09:00:00Z" })
        );
        await Status(HttpStatusCode.NoContent, carol.DeleteAsync("/api/timer"));
    }

    [Fact]
    public async Task An_edit_and_an_approval_at_the_same_moment_never_freeze_a_wrong_amount()
    {
        var ada = await Ada();
        var editor = await Ada();
        var p = await Person(rate: 60);
        var entry = await Log(p, "2026-03-03", 1);
        await Ok(p.Http, $"/api/segments/{Week}/submit");
        for (var minutes = 2; minutes <= 40; minutes++)
        {
            var edit = Edit(editor, entry, new { minutes });
            var add = editor.PostAsJsonAsync("/api/entries", Hours(p, "2026-03-04", 5));
            await Ok(ada, Path(p, Week, "approve"));
            await Task.WhenAll(edit, add);
            var rows = await factory.WithDb(db =>
                db.Entries.IgnoreQueryFilters().Where(e => e.AssignmentId == p.On).ToListAsync()
            );
            // At 60 an hour, a minute is worth one.
            Assert.All(rows, e => Assert.Equal(e.Minutes, e.FrozenAmount));
            await Ok(ada, Path(p, Week, "release"));
        }
    }

    [Fact]
    public async Task Two_admins_who_approve_each_other_do_not_block_each_other()
    {
        var a = await Person(Role.Admin);
        var b = await Person(Role.Admin);
        await Ok(a.Http, $"/api/segments/{Week}/submit");
        await Ok(b.Http, $"/api/segments/{Week}/submit");
        for (var round = 0; round < 20; round++)
        {
            await Task.WhenAll(
                Ok(a.Http, Path(b, Week, "approve")),
                Ok(b.Http, Path(a, Week, "approve"))
            );
            await Ok(a.Http, Path(b, Week, "release"));
            await Ok(b.Http, Path(a, Week, "release"));
        }
    }

    [Fact]
    public async Task Two_submits_at_the_same_moment_are_one()
    {
        var p = await Person();
        for (var day = new DateOnly(2026, 6, 8); day.Month == 6; day = day.AddDays(7))
        {
            var url = $"/api/segments/{day:yyyy-MM-dd}/submit";
            await Task.WhenAll(Ok(p.Http, url), Ok(p.Http, url), Ok(p.Http, url));
        }
    }

    // Every way to change hours in the closed week.
    private static async Task AssertClosed(
        HttpClient http,
        Someone p,
        Guid inside,
        Guid outside
    )
    {
        await Status(HttpStatusCode.Conflict, Edit(http, inside, new { minutes = 5 }));
        await Status(HttpStatusCode.Conflict, Edit(http, inside, new { date = "2026-03-10" }));
        await Status(HttpStatusCode.Conflict, Edit(http, outside, new { date = "2026-03-03" }));
        await Status(HttpStatusCode.Conflict, http.DeleteAsync($"/api/entries/{inside}"));
        await Status(
            HttpStatusCode.Conflict,
            http.PostAsJsonAsync("/api/entries", Hours(p, "2026-03-08", 5))
        );
    }

    private record Someone(HttpClient Http, Guid MemberId, Guid On);

    private async Task<Someone> Person(Role role = Role.Employee, decimal? rate = null)
    {
        var email = await factory.NewPerson(role);
        return new Someone(
            await factory.LoginAs(email),
            await factory.MembershipOf(email, factory.Turtle),
            await factory.PutOnProject(email, factory.Turtle, $"S{Guid.NewGuid()}", rate)
        );
    }

    private Task<HttpClient> Ada() => factory.LoginAs(AdaMail);

    private static string Path(Someone p, string start, string verb) =>
        $"/api/members/{p.MemberId}/segments/{start}/{verb}";

    private static Task<HttpResponseMessage> Post(HttpClient http, string url) =>
        http.PostAsync(url, null);

    private static Task Ok(HttpClient http, string url) =>
        Status(HttpStatusCode.NoContent, Post(http, url));

    private static async Task Status(HttpStatusCode expected, Task<HttpResponseMessage> request)
    {
        var res = await request;
        Assert.True(
            expected == res.StatusCode,
            $"{res.RequestMessage!.Method} {res.RequestMessage.RequestUri} gave {res.StatusCode}, "
                + $"not {expected}: {await res.Content.ReadAsStringAsync()}"
        );
    }

    private static object Hours(Someone p, string date, int minutes) =>
        new
        {
            assignmentId = p.On,
            date,
            minutes,
        };

    private static async Task<Guid> Log(Someone p, string date, int minutes)
    {
        var res = await p.Http.PostAsJsonAsync("/api/entries", Hours(p, date, minutes));
        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        return (await res.Content.ReadFromJsonAsync<EntryBody>())!.Id;
    }

    private static Task<HttpResponseMessage> Edit(HttpClient http, Guid id, object body) =>
        http.PatchAsJsonAsync($"/api/entries/{id}", body);

    private static Task<HttpResponseMessage> StartTimer(Someone p) =>
        p.Http.PostAsJsonAsync("/api/timer", new { assignmentId = p.On });

    private static Task SetRate(HttpClient admin, Someone p, string from, decimal rate) =>
        Status(
            HttpStatusCode.NoContent,
            admin.PutAsJsonAsync($"/api/assignments/{p.On}/rates/{from}", new { rate })
        );

    // What an admin sees for this entry.
    private static async Task<(bool?, decimal?, decimal?)> Money(
        HttpClient admin,
        Someone p,
        Guid id
    )
    {
        var list = await admin.GetFromJsonAsync<List<EntryBody>>(
            $"/api/entries?from=2026-01-01&to=2026-12-31&memberId={p.MemberId}"
        );
        var entry = list!.Single(e => e.Id == id);
        return (entry.Billable, entry.Rate, entry.Amount);
    }

    private static async Task<List<SegmentBody>> Segments(
        HttpClient http,
        string from,
        string to,
        Guid? memberId = null
    ) =>
        (
            await http.GetFromJsonAsync<List<SegmentBody>>(
                $"/api/segments?from={from}&to={to}"
                    + (memberId == null ? "" : $"&memberId={memberId}")
            )
        )!;

    private static async Task<List<WaitingBody>> Waiting(HttpClient admin) =>
        (await admin.GetFromJsonAsync<List<WaitingBody>>("/api/segments/waiting"))!;

    private Task<Entry> Saved(Guid id) =>
        factory.WithDb(db => db.Entries.IgnoreQueryFilters().SingleAsync(e => e.Id == id));

    private record EntryBody(Guid Id, bool? Billable, decimal? Rate, decimal? Amount);

    private record SegmentBody(
        string Start,
        string End,
        int Minutes,
        DateTimeOffset? SubmittedAt,
        DateTimeOffset? ApprovedAt
    );

    private record WaitingBody(Guid MemberId, string Start);
}
