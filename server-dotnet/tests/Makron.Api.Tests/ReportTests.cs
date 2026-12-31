using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Makron.Api.Data;

namespace Makron.Api.Tests;

public class ReportTests(MakronFactory factory) : IClassFixture<MakronFactory>
{
    // Monday 2 March 2026.
    private const string Week = "2026-03-02";

    [Fact]
    public async Task A_person_sees_the_sums_of_their_own_hours_for_each_project()
    {
        var p = await Person(rate: 1000);
        var second = await factory.PutOnProject(p.Email, factory.Turtle, Code());
        await Log(p.Http, p.On, "2026-03-02", 60);
        await Log(p.Http, p.On, "2026-03-31", 45);
        await Log(p.Http, second, "2026-03-10", 20);
        // Outside the range, one day on each side.
        await Log(p.Http, p.On, "2026-03-01", 500);
        await Log(p.Http, p.On, "2026-04-01", 500);
        var other = await Person();
        await Log(other.Http, other.On, "2026-03-02", 7);

        var rows = await Report(p.Http, "own", "?from=2026-03-02&to=2026-03-31");
        Assert.Equal([(20, 1), (105, 2)], rows.Select(r => (r.Minutes, r.Entries)).Order());
        Assert.All(rows, r => Assert.Equal(p.MemberId, r.MemberId));
    }

    [Fact]
    public async Task An_employee_gets_no_money_and_no_team_report()
    {
        var p = await Person(rate: 1000);
        await Log(p.Http, p.On, "2026-03-02", 60);
        var text = await p.Http.GetStringAsync("/api/reports/own");
        Assert.Contains("minutes", text);
        Assert.DoesNotContain("amount", text, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("billable", text, StringComparison.OrdinalIgnoreCase);

        await Status(HttpStatusCode.Forbidden, p.Http.GetAsync("/api/reports/team"));
        var client = await NewClient();
        await Status(
            HttpStatusCode.Forbidden,
            p.Http.GetAsync($"/api/clients/{client}/invoice-basis?month=2026-03")
        );
    }

    [Fact]
    public async Task A_report_needs_a_chosen_company()
    {
        var carol = await factory.LoginAs("carol@both.test");
        await Status(HttpStatusCode.Forbidden, carol.GetAsync("/api/reports/own"));
    }

    [Fact]
    public async Task The_projects_of_a_person_come_in_the_order_of_their_codes()
    {
        var p = await Person();
        // The person's first project has a code that starts with R.
        var early = await factory.PutOnProject(p.Email, factory.Turtle, $"A{Guid.NewGuid()}");
        var late = await factory.PutOnProject(p.Email, factory.Turtle, $"Z{Guid.NewGuid()}");
        await Log(p.Http, p.On, "2026-03-02", 1);
        await Log(p.Http, early, "2026-03-02", 2);
        await Log(p.Http, late, "2026-03-02", 3);
        Assert.Equal([2, 1, 3], (await Report(p.Http, "own")).Select(r => r.Minutes));
    }

    [Fact]
    public async Task An_admin_gets_money_on_their_own_report_and_only_their_own_hours()
    {
        var admin = await Person(Role.Admin, 1000);
        await Log(admin.Http, admin.On, "2026-03-02", 30);
        var other = await Person(rate: 1000);
        await Log(other.Http, other.On, "2026-03-02", 60);
        var row = Assert.Single(await Report(admin.Http, "own"));
        Assert.Equal((admin.MemberId, 30, 500m), (row.MemberId, row.BillableMinutes, row.Amount));
    }

    [Fact]
    public async Task The_team_report_sums_billable_hours_and_money_for_each_person()
    {
        var ada = await Ada();
        var a = await Person(rate: 1000);
        var b = await Person();
        await Log(a.Http, a.On, "2026-03-02", 60);
        var free = await Log(a.Http, a.On, "2026-03-03", 30);
        await Status(
            HttpStatusCode.OK,
            ada.PatchAsJsonAsync($"/api/entries/{free}", new { billable = false })
        );
        await Log(b.Http, b.On, "2026-03-02", 45);

        var rows = await Report(ada, "team");
        var rowA = rows.Single(r => r.MemberId == a.MemberId);
        Assert.Equal(
            (90, 60, 1000m, 2),
            (rowA.Minutes, rowA.BillableMinutes, rowA.Amount, rowA.Entries)
        );
        var rowB = rows.Single(r => r.MemberId == b.MemberId);
        Assert.Equal((45, 0, 0m), (rowB.Minutes, rowB.BillableMinutes, rowB.Amount));
        Assert.Null(rowB.ClientId);
    }

    // Three times 20 minutes at 100 is 33.33 each. The sum must match the lines of the invoice.
    [Fact]
    public async Task The_report_and_the_invoice_add_up_the_same_rounded_amounts()
    {
        var (ada, p, client) = await OnClient(100);
        foreach (var day in new[] { "02", "03", "04" })
        {
            await Log(p.Http, p.On, $"2026-03-{day}", 20);
        }
        Assert.Equal(99.99m, (await TeamRow(ada, p)).Amount);
        await Approve(ada, p, Week);
        Assert.Equal(99.99m, (await TeamRow(ada, p)).Amount);
        var basis = await Basis(ada, client);
        Assert.Equal(99.99m, basis.Amount);
        Assert.Equal(60, basis.Minutes);
    }

    [Fact]
    public async Task A_new_rate_moves_open_hours_and_not_approved_ones()
    {
        var (ada, p, client) = await OnClient(1000);
        await Log(p.Http, p.On, "2026-03-03", 60);
        await Log(p.Http, p.On, "2026-03-10", 60);
        await Approve(ada, p, Week);
        await Status(
            HttpStatusCode.NoContent,
            ada.PutAsJsonAsync($"/api/assignments/{p.On}/rates/2026-02-01", new { rate = 1500 })
        );
        Assert.Equal(2500, (await TeamRow(ada, p)).Amount);
        var line = Assert.Single((await Basis(ada, client)).Lines);
        Assert.Equal((1000m, 1000m), (line.Rate, line.Amount));
    }

    [Fact]
    public async Task Work_that_has_ended_still_counts()
    {
        var (ada, p, client) = await OnClient(1000);
        await Log(p.Http, p.On, "2026-03-03", 60);
        await Approve(ada, p, Week);
        await factory.WithDb(async db =>
        {
            var first = await db.Assignments.IgnoreQueryFilters().SingleAsync(a => a.Id == p.On);
            first.EndedAt = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync();
            // The same person comes back to the same project.
            var again = new Assignment
            {
                CompanyId = first.CompanyId,
                MembershipId = first.MembershipId,
                ProjectId = first.ProjectId,
            };
            db.Add(again);
            db.Add(
                new Entry
                {
                    AssignmentId = again.Id,
                    MembershipId = again.MembershipId,
                    EntryDate = new DateOnly(2026, 3, 20),
                    Minutes = 15,
                }
            );
            var project = await db
                .Projects.IgnoreQueryFilters()
                .SingleAsync(x => x.Id == first.ProjectId);
            project.Archived = true;
            return await db.SaveChangesAsync();
        });
        await Status(
            HttpStatusCode.OK,
            ada.PatchAsJsonAsync($"/api/clients/{client}", new { archived = true })
        );
        await Status(
            HttpStatusCode.NoContent,
            ada.PostAsync($"/api/members/{p.MemberId}/deactivate", null)
        );

        var row = await TeamRow(ada, p);
        Assert.Equal((75, 60, 2), (row.Minutes, row.BillableMinutes, row.Entries));
        Assert.Equal(client, row.ClientId);
        Assert.Single((await Basis(ada, client)).Lines);
    }

    [Fact]
    public async Task The_invoice_basis_has_approved_billable_hours_of_one_client_and_month()
    {
        var (ada, p, client) = await OnClient(1000);
        var (_, elsewhere, _) = await OnClient(1000);
        var wanted = await Log(p.Http, p.On, "2026-03-31", 90);
        var free = await Log(p.Http, p.On, "2026-03-31", 30);
        await Status(
            HttpStatusCode.OK,
            ada.PatchAsJsonAsync($"/api/entries/{free}", new { billable = false })
        );
        await Log(p.Http, p.On, "2026-04-01", 60);
        await Log(p.Http, p.On, "2026-02-28", 60);
        await Log(elsewhere.Http, elsewhere.On, "2026-03-31", 60);
        // The week of 31 March is two segments, and one of them is in April.
        await Approve(ada, p, "2026-03-30");
        await Approve(ada, p, "2026-04-01");
        await Approve(ada, p, "2026-02-23");
        await Approve(ada, elsewhere, "2026-03-30");

        var basis = await Basis(ada, client);
        var line = Assert.Single(basis.Lines);
        Assert.Equal(
            (wanted, "2026-03-31", 90, 1500m),
            (line.EntryId, line.Date, line.Minutes, line.Amount)
        );
        Assert.Equal((90, 1500m), (basis.Minutes, basis.Amount));
        Assert.Equal(("2026-03-01", "2026-03-31"), (basis.From, basis.To));
        Assert.Empty(basis.NotApproved);
    }

    [Fact]
    public async Task The_lines_of_the_invoice_basis_come_by_date_from_the_first_of_the_month()
    {
        var (ada, p, client) = await OnClient(1000);
        await Log(p.Http, p.On, "2026-03-03", 60);
        await Log(p.Http, p.On, "2026-03-01", 60);
        await Log(p.Http, p.On, "2026-03-02", 60);
        await Approve(ada, p, "2026-03-01");
        await Approve(ada, p, Week);
        Assert.Equal(
            ["2026-03-01", "2026-03-02", "2026-03-03"],
            (await Basis(ada, client)).Lines.Select(l => l.Date)
        );
    }

    [Fact]
    public async Task The_invoice_basis_says_who_has_hours_that_are_not_approved()
    {
        var (ada, p, client) = await OnClient(1000);
        await Log(p.Http, p.On, "2026-03-03", 60);
        await Log(p.Http, p.On, "2026-03-10", 25);
        await Log(p.Http, p.On, "2026-03-11", 20);
        await Approve(ada, p, Week);
        await Status(
            HttpStatusCode.NoContent,
            p.Http.PostAsync("/api/segments/2026-03-09/submit", null)
        );

        var basis = await Basis(ada, client);
        Assert.Equal(60, basis.Minutes);
        Assert.Equal(new NotApprovedBody(p.MemberId, 45), Assert.Single(basis.NotApproved));

        await Status(
            HttpStatusCode.NoContent,
            ada.PostAsync($"/api/members/{p.MemberId}/segments/{Week}/release", null)
        );
        basis = await Basis(ada, client);
        Assert.Empty(basis.Lines);
        Assert.Equal((0, 0m), (basis.Minutes, basis.Amount));
        Assert.Equal(105, Assert.Single(basis.NotApproved).Minutes);
    }

    [Fact]
    public async Task Another_company_is_not_in_the_reports()
    {
        var (ada, p, client) = await OnClient(1000);
        await Log(p.Http, p.On, "2026-03-03", 60);
        var bob = await factory.LoginAs("bob@other.test");
        Assert.DoesNotContain(await Report(bob, "team"), r => r.MemberId == p.MemberId);
        await Status(
            HttpStatusCode.NotFound,
            bob.GetAsync($"/api/clients/{client}/invoice-basis?month=2026-03")
        );
    }

    [Fact]
    public async Task A_bad_range_or_month_is_refused()
    {
        var ada = await Ada();
        var client = await NewClient();
        await Status(
            HttpStatusCode.BadRequest,
            ada.GetAsync("/api/reports/team?from=2026-03-02&to=2026-03-01")
        );
        foreach (var month in new[] { "2026-13", "2026-3", "2026-03-01", "march" })
        {
            await Status(
                HttpStatusCode.BadRequest,
                ada.GetAsync($"/api/clients/{client}/invoice-basis?month={month}")
            );
        }
        await Status(
            HttpStatusCode.OK,
            ada.GetAsync($"/api/clients/{client}/invoice-basis?month=9999-12")
        );
    }

    private record Someone(HttpClient Http, string Email, Guid MemberId, Guid On);

    private static string Code() => $"R{Guid.NewGuid()}";

    private Task<HttpClient> Ada() => factory.LoginAs("ada@turtle.test");

    private async Task<Someone> Person(Role role = Role.Employee, decimal? rate = null)
    {
        var email = await factory.NewPerson(role);
        return new Someone(
            await factory.LoginAs(email),
            email,
            await factory.MembershipOf(email, factory.Turtle),
            await factory.PutOnProject(email, factory.Turtle, Code(), rate)
        );
    }

    private Task<Guid> NewClient() =>
        factory.WithDb(async db =>
        {
            var client = new Client { CompanyId = factory.Turtle.Id, Name = Code() };
            db.Add(client);
            await db.SaveChangesAsync();
            return client.Id;
        });

    // A new person on a new project for a new client.
    private async Task<(HttpClient Ada, Someone Person, Guid Client)> OnClient(decimal rate)
    {
        var p = await Person(rate: rate);
        var client = await NewClient();
        await factory.WithDb(async db =>
        {
            var on = await db.Assignments.IgnoreQueryFilters().SingleAsync(a => a.Id == p.On);
            var project = await db
                .Projects.IgnoreQueryFilters()
                .SingleAsync(x => x.Id == on.ProjectId);
            project.ClientId = client;
            return await db.SaveChangesAsync();
        });
        return (await Ada(), p, client);
    }

    private static async Task<Guid> Log(HttpClient http, Guid on, string date, int minutes)
    {
        var res = await http.PostAsJsonAsync(
            "/api/entries",
            new
            {
                assignmentId = on,
                date,
                minutes,
            }
        );
        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        return (await res.Content.ReadFromJsonAsync<EntryBody>())!.Id;
    }

    private static async Task Approve(HttpClient admin, Someone p, string start)
    {
        await Status(
            HttpStatusCode.NoContent,
            p.Http.PostAsync($"/api/segments/{start}/submit", null)
        );
        await Status(
            HttpStatusCode.NoContent,
            admin.PostAsync($"/api/members/{p.MemberId}/segments/{start}/approve", null)
        );
    }

    private static async Task<List<RowBody>> Report(
        HttpClient http,
        string name,
        string range = ""
    ) => (await http.GetFromJsonAsync<List<RowBody>>($"/api/reports/{name}{range}"))!;

    private static async Task<RowBody> TeamRow(HttpClient admin, Someone p) =>
        (await Report(admin, "team")).Single(r => r.MemberId == p.MemberId);

    private static async Task<BasisBody> Basis(HttpClient admin, Guid client) =>
        (
            await admin.GetFromJsonAsync<BasisBody>(
                $"/api/clients/{client}/invoice-basis?month=2026-03"
            )
        )!;

    private static async Task Status(HttpStatusCode expected, Task<HttpResponseMessage> request)
    {
        var res = await request;
        Assert.True(
            expected == res.StatusCode,
            $"{res.RequestMessage!.Method} {res.RequestMessage.RequestUri} gave {res.StatusCode}, "
                + $"not {expected}: {await res.Content.ReadAsStringAsync()}"
        );
    }

    private record EntryBody(Guid Id);

    private record RowBody(
        Guid MemberId,
        Guid? ClientId,
        int Entries,
        int Minutes,
        int? BillableMinutes,
        decimal? Amount
    );

    private record BasisBody(
        string From,
        string To,
        int Minutes,
        decimal Amount,
        List<LineBody> Lines,
        List<NotApprovedBody> NotApproved
    );

    private record LineBody(Guid EntryId, string Date, int Minutes, decimal Rate, decimal Amount);

    private record NotApprovedBody(Guid MemberId, int Minutes);
}
