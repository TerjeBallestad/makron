using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Makron.Api.Data;

namespace Makron.Api.Tests;

public class ProjectAdminTests(MakronFactory factory) : IClassFixture<MakronFactory>
{
    [Fact]
    public async Task An_employee_is_refused_on_every_admin_route()
    {
        var ada = await Ada();
        var project = await NewProject(ada, "GUARD");
        var assignment = await Assign(ada, project.Id, await Carol());
        var client = await NewClient(ada, "Guarded");
        var carol = await factory.LoginInTurtle("carol@both.test");

        (HttpMethod Method, string Url, object? Body)[] calls =
        [
            (HttpMethod.Patch, $"/api/clients/{client}", new { name = "Mine" }),
            (HttpMethod.Post, "/api/projects", new { code = "MINE", name = "Mine" }),
            (HttpMethod.Patch, $"/api/projects/{project.Id}", new { name = "Mine" }),
            (HttpMethod.Post, $"/api/projects/{project.Id}/client", new { clientId = client }),
            (HttpMethod.Get, "/api/assignments", null),
            (
                HttpMethod.Post,
                "/api/assignments",
                new { memberId = await Carol(), projectId = project.Id }
            ),
            (HttpMethod.Post, $"/api/assignments/{assignment}/end", null),
            (HttpMethod.Put, $"/api/assignments/{assignment}/rates/2026-01-01", new { rate = 1 }),
            (HttpMethod.Delete, $"/api/assignments/{assignment}/rates/2026-01-01", null),
        ];
        foreach (var (method, url, body) in calls)
        {
            var res = await Send(carol, method, url, body);
            Assert.True(
                res.StatusCode == HttpStatusCode.Forbidden,
                $"{method} {url}: {res.StatusCode}"
            );
        }
    }

    [Fact]
    public async Task Rows_of_another_company_are_not_found()
    {
        var bob = await factory.LoginAs("bob@other.test");
        var theirs = await NewProject(bob, "THEIRS");
        var theirClient = await NewClient(bob, "Their client");
        var bobId = await factory.MembershipOf("bob@other.test", factory.Other);
        var theirAssignment = await Assign(bob, theirs.Id, bobId);

        var ada = await Ada();
        var ours = await NewProject(ada, "OURS");
        (HttpMethod Method, string Url, object? Body)[] calls =
        [
            (HttpMethod.Patch, $"/api/clients/{theirClient}", new { name = "Mine" }),
            (
                HttpMethod.Post,
                "/api/projects",
                new
                {
                    code = "X",
                    name = "X",
                    clientId = theirClient,
                }
            ),
            (HttpMethod.Patch, $"/api/projects/{theirs.Id}", new { name = "Mine" }),
            (HttpMethod.Post, $"/api/projects/{ours.Id}/client", new { clientId = theirClient }),
            (HttpMethod.Post, "/api/assignments", new { memberId = bobId, projectId = ours.Id }),
            (
                HttpMethod.Post,
                "/api/assignments",
                new { memberId = await Carol(), projectId = theirs.Id }
            ),
            (HttpMethod.Post, $"/api/assignments/{theirAssignment}/end", null),
            (
                HttpMethod.Put,
                $"/api/assignments/{theirAssignment}/rates/2026-01-01",
                new { rate = 1 }
            ),
            (HttpMethod.Delete, $"/api/assignments/{theirAssignment}/rates/2026-01-01", null),
        ];
        foreach (var (method, url, body) in calls)
        {
            var res = await Send(ada, method, url, body);
            Assert.True(
                res.StatusCode == HttpStatusCode.NotFound,
                $"{method} {url}: {res.StatusCode}"
            );
        }
        Assert.DoesNotContain(await Assignments(ada), a => a.Id == theirAssignment);
        Assert.DoesNotContain(await Projects(ada), p => p.Code == "THEIRS");
    }

    [Fact]
    public async Task An_admin_sees_every_project_and_their_own_assignment()
    {
        var ada = await Ada();
        var unassigned = await NewProject(ada, "NOTMINE");
        var mine = await NewProject(ada, "MINE");
        var assignment = await Assign(
            ada,
            mine.Id,
            await factory.MembershipOf("ada@turtle.test", factory.Turtle)
        );
        await Assign(ada, unassigned.Id, await Carol());

        var list = await Projects(ada);
        Assert.Null(list.Single(p => p.Code == "NOTMINE").AssignmentId);
        Assert.Equal(assignment, list.Single(p => p.Code == "MINE").AssignmentId);
    }

    [Fact]
    public async Task A_renamed_project_keeps_its_assignments()
    {
        var ada = await Ada();
        var project = await NewProject(ada, "OLDCODE");
        var assignment = await Assign(ada, project.Id, await Carol());
        var renamed = await Edit(ada, project.Id, new { code = " newcode ", name = "New name" });
        Assert.Equal(("NEWCODE", "New name"), (renamed.Code, renamed.Name));

        var carol = await factory.LoginInTurtle("carol@both.test");
        var seen = Assert.Single(await Projects(carol), p => p.Id == project.Id);
        Assert.Equal(("NEWCODE", (Guid?)assignment), (seen.Code, seen.AssignmentId));
    }

    [Fact]
    public async Task An_active_code_cannot_be_used_twice()
    {
        var ada = await Ada();
        await NewProject(ada, "TWICE");
        var other = await NewProject(ada, "ONCE");
        // The same code in small letters is the same code.
        var create = await ada.PostAsJsonAsync("/api/projects", new { code = "twice", name = "N" });
        Assert.Equal(HttpStatusCode.Conflict, create.StatusCode);
        var rename = await ada.PatchAsJsonAsync($"/api/projects/{other.Id}", new { code = "TWICE" });
        Assert.Equal(HttpStatusCode.Conflict, rename.StatusCode);
    }

    [Fact]
    public async Task An_unarchived_project_gets_the_first_free_number_when_its_code_is_taken()
    {
        var ada = await Ada();
        var first = await NewProject(ada, "ACME");
        await Edit(ada, first.Id, new { archived = true });
        var second = await NewProject(ada, "ACME");
        await Edit(ada, second.Id, new { archived = true });
        await NewProject(ada, "ACME");

        Assert.Equal("ACME-2", (await Edit(ada, first.Id, new { archived = false })).Code);
        Assert.Equal("ACME-3", (await Edit(ada, second.Id, new { archived = false })).Code);
    }

    [Fact]
    public async Task An_unarchived_project_keeps_a_free_code_and_a_typed_code_is_never_changed()
    {
        var ada = await Ada();
        var project = await NewProject(ada, "BACK");
        await Edit(ada, project.Id, new { archived = true });
        Assert.Equal("BACK", (await Edit(ada, project.Id, new { archived = false })).Code);

        await Edit(ada, project.Id, new { archived = true });
        await NewProject(ada, "BACK");
        var res = await ada.PatchAsJsonAsync(
            $"/api/projects/{project.Id}",
            new { archived = false, code = "BACK" }
        );
        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
    }

    [Fact]
    public async Task Projects_unarchived_at_the_same_moment_all_get_a_code()
    {
        var ada = await Ada();
        var ids = new List<Guid>();
        for (var i = 0; i < 4; i++)
        {
            var project = await NewProject(ada, "RUSH");
            await Edit(ada, project.Id, new { archived = true });
            ids.Add(project.Id);
        }
        var back = await Task.WhenAll(ids.Select(id => Edit(ada, id, new { archived = false })));
        Assert.Equal(["RUSH", "RUSH-2", "RUSH-3", "RUSH-4"], back.Select(p => p.Code).Order());
    }

    [Fact]
    public async Task A_project_can_change_client_and_become_internal()
    {
        var ada = await Ada();
        var project = await NewProject(ada, "MOVES");
        var client = await NewClient(ada, "Umbrella");
        var url = $"/api/projects/{project.Id}/client";
        await ada.PostAsJsonAsync(url, new { clientId = client });
        Assert.Equal("Umbrella", (await Projects(ada)).Single(p => p.Id == project.Id).ClientName);
        await ada.PostAsJsonAsync(url, new { clientId = (Guid?)null });
        Assert.Null((await Projects(ada)).Single(p => p.Id == project.Id).ClientId);
    }

    [Fact]
    public async Task An_archived_client_is_hidden_from_employees_and_can_come_back()
    {
        var ada = await Ada();
        var carol = await factory.LoginInTurtle("carol@both.test");
        var id = await NewClient(ada, "Dormant");
        await ada.PatchAsJsonAsync($"/api/clients/{id}", new { archived = true });
        Assert.DoesNotContain(await Clients(carol), c => c.Id == id);
        Assert.Contains(await Clients(ada), c => c.Id == id && c.Archived);

        await ada.PatchAsJsonAsync($"/api/clients/{id}", new { name = "Awake", archived = false });
        Assert.Contains(await Clients(carol), c => c.Id == id && c.Name == "Awake");
    }

    [Fact]
    public async Task A_person_is_on_a_project_once_and_can_return_after_an_end()
    {
        var ada = await Ada();
        var project = await NewProject(ada, "ONEEACH");
        var first = await Assign(ada, project.Id, await Carol());
        var body = new { memberId = await Carol(), projectId = project.Id };
        var twice = await ada.PostAsJsonAsync("/api/assignments", body);
        Assert.Equal(HttpStatusCode.Conflict, twice.StatusCode);

        var end = await ada.PostAsync($"/api/assignments/{first}/end", null);
        Assert.Equal(HttpStatusCode.NoContent, end.StatusCode);
        var carol = await factory.LoginInTurtle("carol@both.test");
        Assert.DoesNotContain(await Projects(carol), p => p.Id == project.Id);

        await Assign(ada, project.Id, await Carol());
        Assert.Contains(await Assignments(ada), a => a.Id == first && a.EndedAt != null);
    }

    [Fact]
    public async Task A_deactivated_person_and_an_archived_project_cannot_be_assigned()
    {
        var ada = await Ada();
        var member = await NewMember(ada, "gone@turtle.test");
        await ada.PostAsync($"/api/members/{member}/deactivate", null);
        var open = await NewProject(ada, "OPEN");
        var closed = await NewProject(ada, "CLOSED");
        await Edit(ada, closed.Id, new { archived = true });

        var person = await ada.PostAsJsonAsync(
            "/api/assignments",
            new { memberId = member, projectId = open.Id }
        );
        Assert.Equal(HttpStatusCode.Conflict, person.StatusCode);
        var project = await ada.PostAsJsonAsync(
            "/api/assignments",
            new { memberId = await Carol(), projectId = closed.Id }
        );
        Assert.Equal(HttpStatusCode.Conflict, project.StatusCode);
    }

    [Fact]
    public async Task Assigning_a_person_waits_for_their_deactivation_and_is_refused()
    {
        var ada = await Ada();
        var member = await NewMember(ada, "rush@turtle.test");
        var project = await NewProject(ada, "RUSHED");

        // A deactivation that has done its work but not committed yet, as in MemberRoutes.
        var assign = await factory.WithDb(async db =>
        {
            await using var transaction = await db.Database.BeginTransactionAsync();
            await db.LockCompany(factory.Turtle.Id);
            await db
                .Memberships.Where(m => m.Id == member)
                .ExecuteUpdateAsync(s => s.SetProperty(m => m.DeactivatedAt, DateTimeOffset.UtcNow));

            var request = ada.PostAsJsonAsync(
                "/api/assignments",
                new { memberId = member, projectId = project.Id }
            );
            // Long enough for a request that does not wait to finish.
            await Task.WhenAny(request, Task.Delay(500));
            await transaction.CommitAsync();
            return await request;
        });

        Assert.Equal(HttpStatusCode.Conflict, assign.StatusCode);
        Assert.DoesNotContain(await Assignments(ada), a => a.MemberId == member);
    }

    [Fact]
    public async Task A_rate_is_set_corrected_and_removed_by_its_date()
    {
        var ada = await Ada();
        var project = await NewProject(ada, "RATED");
        var id = await Assign(ada, project.Id, await Carol());
        var url = $"/api/assignments/{id}/rates";
        await ada.PutAsJsonAsync($"{url}/2026-07-01", new { rate = 1400 });
        await ada.PutAsJsonAsync($"{url}/2026-01-01", new { rate = 1250.5m });
        await ada.PutAsJsonAsync($"{url}/2026-07-01", new { rate = 1500 });
        Assert.Equal(
            [new RateBody("2026-01-01", 1250.5m), new RateBody("2026-07-01", 1500m)],
            (await Assignments(ada)).Single(a => a.Id == id).Rates
        );

        await ada.DeleteAsync($"{url}/2026-07-01");
        Assert.Single((await Assignments(ada)).Single(a => a.Id == id).Rates);
    }

    [Theory]
    [InlineData("1250.125")]
    [InlineData("-1")]
    [InlineData("10000000000")]
    [InlineData(null)]
    public async Task A_rate_the_column_cannot_hold_exactly_is_refused(string? rate)
    {
        var ada = await Ada();
        var project = await NewProject(ada, $"BAD{rate}");
        var id = await Assign(ada, project.Id, await Carol());
        decimal? value = rate == null
            ? null
            : decimal.Parse(rate, System.Globalization.CultureInfo.InvariantCulture);
        var res = await ada.PutAsJsonAsync(
            $"/api/assignments/{id}/rates/2026-01-01",
            new { rate = value }
        );
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Theory]
    [InlineData(" ", "Name")]
    [InlineData("CODE", " ")]
    [InlineData(null, "Name")]
    public async Task An_empty_code_or_name_is_refused(string? code, string? name)
    {
        var ada = await Ada();
        var create = await ada.PostAsJsonAsync("/api/projects", new { code, name });
        Assert.Equal(HttpStatusCode.BadRequest, create.StatusCode);
    }

    [Fact]
    public async Task An_edit_cannot_empty_the_code_or_the_name()
    {
        var ada = await Ada();
        var project = await NewProject(ada, "KEEPS");
        foreach (var body in new object[] { new { code = " " }, new { name = " " } })
        {
            var res = await ada.PatchAsJsonAsync($"/api/projects/{project.Id}", body);
            Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
        }
    }

    private Task<HttpClient> Ada() => factory.LoginAs("ada@turtle.test");

    private Task<Guid> Carol() => factory.MembershipOf("carol@both.test", factory.Turtle);

    private static Task<HttpResponseMessage> Send(
        HttpClient http,
        HttpMethod method,
        string url,
        object? body
    ) =>
        http.SendAsync(
            new HttpRequestMessage(method, url)
            {
                Content = body == null ? null : JsonContent.Create(body),
            }
        );

    private static async Task<T> Read<T>(HttpResponseMessage res)
    {
        Assert.True(res.IsSuccessStatusCode, $"{res.RequestMessage!.RequestUri}: {res.StatusCode}");
        return (await res.Content.ReadFromJsonAsync<T>())!;
    }

    private static async Task<ProjectBody> NewProject(HttpClient admin, string code) =>
        await Read<ProjectBody>(
            await admin.PostAsJsonAsync("/api/projects", new { code, name = $"Project {code}" })
        );

    private static async Task<ProjectBody> Edit(HttpClient admin, Guid id, object body) =>
        await Read<ProjectBody>(await admin.PatchAsJsonAsync($"/api/projects/{id}", body));

    private static async Task<Guid> NewClient(HttpClient admin, string name) =>
        (await Read<IdBody>(await admin.PostAsJsonAsync("/api/clients", new { name }))).Id;

    private static async Task<Guid> NewMember(HttpClient admin, string email) =>
        (
            await Read<IdBody>(
                await admin.PostAsJsonAsync(
                    "/api/members",
                    new
                    {
                        email,
                        name = "Person",
                        password = MakronFactory.Password,
                        role = "employee",
                    }
                )
            )
        ).Id;

    private static async Task<Guid> Assign(HttpClient admin, Guid projectId, Guid memberId) =>
        (
            await Read<IdBody>(
                await admin.PostAsJsonAsync("/api/assignments", new { memberId, projectId })
            )
        ).Id;

    private static async Task<List<ProjectBody>> Projects(HttpClient http) =>
        await Read<List<ProjectBody>>(await http.GetAsync("/api/projects"));

    private static async Task<List<ClientBody>> Clients(HttpClient http) =>
        await Read<List<ClientBody>>(await http.GetAsync("/api/clients"));

    private static async Task<List<AssignmentBody>> Assignments(HttpClient http) =>
        await Read<List<AssignmentBody>>(await http.GetAsync("/api/assignments"));

    private record IdBody(Guid Id);

    private record ClientBody(Guid Id, string Name, bool Archived);

    private record ProjectBody(
        Guid Id,
        string Code,
        string Name,
        Guid? ClientId,
        string? ClientName,
        bool Archived,
        Guid? AssignmentId
    );

    private record AssignmentBody(
        Guid Id,
        Guid MemberId,
        Guid ProjectId,
        DateTimeOffset? EndedAt,
        List<RateBody> Rates
    );

    private record RateBody(string ValidFrom, decimal Rate);
}
