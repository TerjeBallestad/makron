using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Makron.Api.Data;

namespace Makron.Api.Tests;

public class MemberTests(MakronFactory factory) : IClassFixture<MakronFactory>
{
    [Fact]
    public async Task An_employee_is_refused_on_every_admin_route()
    {
        var ada = await factory.LoginAs("ada@turtle.test");
        var eve = await AddPerson(ada, "eve@turtle.test");
        var http = await factory.LoginAs("eve@turtle.test");

        Assert.Equal(HttpStatusCode.Forbidden, (await http.GetAsync("/api/members")).StatusCode);
        (string Url, object Body)[] posts =
        [
            ("/api/clients", new { name = "Eve's client" }),
            ("/api/members", NewPerson("friend@turtle.test")),
            ($"/api/members/{eve}/role", new { role = "admin" }),
            ($"/api/members/{eve}/deactivate", new { }),
            ($"/api/members/{eve}/activate", new { }),
            ($"/api/members/{eve}/password", new { password = "a brand new password" }),
        ];
        foreach (var (url, body) in posts)
        {
            var res = await http.PostAsJsonAsync(url, body);
            Assert.True(res.StatusCode == HttpStatusCode.Forbidden, $"{url}: {res.StatusCode}");
        }
    }

    [Fact]
    public async Task Without_a_login_the_member_list_is_refused()
    {
        var res = await factory.CreateClient().GetAsync("/api/members");
        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
    }

    [Fact]
    public async Task An_added_person_can_log_in_and_is_listed_with_their_role()
    {
        var ada = await factory.LoginAs("ada@turtle.test");
        await AddPerson(ada, "new@turtle.test");

        var http = await factory.LoginAs("new@turtle.test");
        var me = await http.GetFromJsonAsync<MeBody>("/api/me");
        Assert.Equal(factory.Turtle.Id, me!.CompanyId);
        Assert.Equal("employee", me.Role);
        Assert.Contains(await List(ada), m => m.Email == "new@turtle.test" && m.Role == "employee");
    }

    [Fact]
    public async Task The_list_holds_only_the_chosen_company()
    {
        var list = await List(await factory.LoginAs("ada@turtle.test"));
        Assert.Contains(list, m => m.Email == "carol@both.test");
        Assert.DoesNotContain(list, m => m.Email == "bob@other.test");
    }

    [Fact]
    public async Task An_admin_cannot_change_a_person_in_another_company()
    {
        var ada = await factory.LoginAs("ada@turtle.test");
        var bob = await factory.MembershipOf("bob@other.test", factory.Other);
        (string Action, object Body)[] posts =
        [
            ("role", new { role = "employee" }),
            ("deactivate", new { }),
            ("activate", new { }),
            ("password", new { password = "a brand new password" }),
        ];
        foreach (var (action, body) in posts)
        {
            var res = await ada.PostAsJsonAsync($"/api/members/{bob}/{action}", body);
            Assert.True(res.StatusCode == HttpStatusCode.NotFound, $"{action}: {res.StatusCode}");
        }
    }

    [Fact]
    public async Task A_new_role_counts_on_the_next_request()
    {
        var ada = await factory.LoginAs("ada@turtle.test");
        var id = await AddPerson(ada, "rising@turtle.test");
        var http = await factory.LoginAs("rising@turtle.test");
        Assert.Equal(HttpStatusCode.Forbidden, (await http.GetAsync("/api/members")).StatusCode);

        await SetRole(ada, id, "admin");
        Assert.Equal(HttpStatusCode.OK, (await http.GetAsync("/api/members")).StatusCode);

        await SetRole(ada, id, "employee");
        Assert.Equal(HttpStatusCode.Forbidden, (await http.GetAsync("/api/members")).StatusCode);
    }

    [Fact]
    public async Task Deactivation_ends_the_login_and_the_assignments_and_activation_allows_a_login()
    {
        var ada = await factory.LoginAs("ada@turtle.test");
        var id = await AddPerson(ada, "leaver@turtle.test");
        await factory.WithDb(async db =>
        {
            var project = new Project
            {
                CompanyId = factory.Turtle.Id,
                Code = "LEAVE",
                Name = "Leaver's project",
            };
            db.Add(project);
            db.Add(
                new Assignment
                {
                    CompanyId = factory.Turtle.Id,
                    MembershipId = id,
                    ProjectId = project.Id,
                }
            );
            return await db.SaveChangesAsync();
        });
        var http = await factory.LoginAs("leaver@turtle.test");

        var res = await ada.PostAsync($"/api/members/{id}/deactivate", null);
        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);

        Assert.Equal(HttpStatusCode.Unauthorized, (await http.GetAsync("/api/me")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, await TryLogin("leaver@turtle.test"));
        var ended = await factory.WithDb(db =>
            db.Assignments.IgnoreQueryFilters()
                .Where(a => a.MembershipId == id)
                .Select(a => a.EndedAt)
                .SingleAsync()
        );
        Assert.NotNull(ended);

        await ada.PostAsync($"/api/members/{id}/activate", null);
        Assert.Equal(HttpStatusCode.OK, await TryLogin("leaver@turtle.test"));
    }

    [Fact]
    public async Task A_person_deactivated_in_one_company_keeps_the_other()
    {
        var ada = await factory.LoginAs("ada@turtle.test");
        var bob = await factory.LoginAs("bob@other.test");
        await AddPerson(ada, "dave@both.test");
        var inOther = await AddPerson(bob, "dave@both.test");
        await bob.PostAsync($"/api/members/{inOther}/deactivate", null);

        // One active company is left, so login chooses it.
        var dave = await factory.LoginAs("dave@both.test");
        var me = await dave.GetFromJsonAsync<MeBody>("/api/me");
        Assert.Equal(factory.Turtle.Id, me!.CompanyId);
        var chose = await dave.PostAsJsonAsync(
            "/api/session/company",
            new { companyId = factory.Other.Id }
        );
        Assert.Equal(HttpStatusCode.Forbidden, chose.StatusCode);
    }

    [Fact]
    public async Task The_last_active_admin_can_be_neither_demoted_nor_deactivated()
    {
        await using var own = await OwnCompany.Create(factory, "last");
        var demote = await own.First.PostAsJsonAsync(
            $"/api/members/{own.FirstId}/role",
            new { role = "employee" }
        );
        Assert.Equal(HttpStatusCode.Conflict, demote.StatusCode);
        var leave = await own.First.PostAsync($"/api/members/{own.FirstId}/deactivate", null);
        Assert.Equal(HttpStatusCode.Conflict, leave.StatusCode);
        // Refused means unchanged.
        Assert.Equal(HttpStatusCode.OK, (await own.First.GetAsync("/api/members")).StatusCode);
    }

    [Fact]
    public async Task Two_admins_who_demote_each_other_at_once_leave_one_admin()
    {
        await using var own = await OwnCompany.Create(factory, "race");
        var secondId = await AddPerson(own.First, "race-second@own.test", "admin");
        var second = await factory.LoginAs("race-second@own.test");

        for (var round = 0; round < 20; round++)
        {
            await Task.WhenAll(
                own.First.PostAsJsonAsync($"/api/members/{secondId}/role", new { role = "employee" }),
                second.PostAsJsonAsync($"/api/members/{own.FirstId}/role", new { role = "employee" })
            );
            var admins = await factory.WithDb(db =>
                db.Memberships.CountAsync(m =>
                    m.CompanyId == own.Company.Id && m.Role == Role.Admin
                )
            );
            Assert.True(admins >= 1, $"round {round}: no admin left");
            await factory.WithDb(db =>
                db.Memberships.Where(m => m.CompanyId == own.Company.Id)
                    .ExecuteUpdateAsync(s => s.SetProperty(m => m.Role, Role.Admin))
            );
        }
    }

    [Fact]
    public async Task A_password_reset_ends_the_old_logins_and_the_old_password()
    {
        var ada = await factory.LoginAs("ada@turtle.test");
        var id = await AddPerson(ada, "forgot@turtle.test");
        var old = await factory.LoginAs("forgot@turtle.test");

        var res = await ada.PostAsJsonAsync(
            $"/api/members/{id}/password",
            new { password = "a brand new password" }
        );
        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);

        Assert.Equal(HttpStatusCode.Unauthorized, (await old.GetAsync("/api/me")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, await TryLogin("forgot@turtle.test"));
        Assert.Equal(
            HttpStatusCode.OK,
            await TryLogin("forgot@turtle.test", "a brand new password")
        );
    }

    [Fact]
    public async Task An_admin_cannot_reset_a_person_who_also_works_elsewhere()
    {
        var ada = await factory.LoginAs("ada@turtle.test");
        var carol = await factory.MembershipOf("carol@both.test", factory.Turtle);
        var res = await ada.PostAsJsonAsync(
            $"/api/members/{carol}/password",
            new { password = "a brand new password" }
        );
        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
        Assert.Equal(HttpStatusCode.OK, await TryLogin("carol@both.test"));
    }

    [Fact]
    public async Task An_admin_cannot_reset_their_own_password_without_the_current_one()
    {
        var ada = await factory.LoginAs("ada@turtle.test");
        var id = await factory.MembershipOf("ada@turtle.test", factory.Turtle);
        var res = await ada.PostAsJsonAsync(
            $"/api/members/{id}/password",
            new { password = "a brand new password" }
        );
        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
    }

    [Fact]
    public async Task Adding_a_person_with_a_login_keeps_their_password_and_name()
    {
        var bob = await factory.LoginAs("bob@other.test");
        var ada = await factory.LoginAs("ada@turtle.test");
        await AddPerson(ada, "frank@both.test");
        var res = await bob.PostAsJsonAsync(
            "/api/members",
            new
            {
                email = "frank@both.test",
                name = "Someone else",
                password = "bob knows this one",
                role = "employee",
            }
        );
        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, await TryLogin("frank@both.test", "bob knows this one"));
        Assert.Equal(HttpStatusCode.OK, await TryLogin("frank@both.test"));
        Assert.Contains(await List(ada), m => m.Email == "frank@both.test" && m.Name == "Person");
    }

    [Fact]
    public async Task An_email_is_one_login_in_any_spelling()
    {
        var ada = await factory.LoginAs("ada@turtle.test");
        await AddPerson(ada, " Grace@Turtle.test ");
        Assert.Equal(HttpStatusCode.OK, await TryLogin("GRACE@turtle.test"));
        var again = await ada.PostAsJsonAsync("/api/members", NewPerson("grace@turtle.test"));
        Assert.Equal(HttpStatusCode.Conflict, again.StatusCode);
    }

    [Theory]
    [InlineData("not-an-address", "Person", "long enough password", "employee")]
    [InlineData("x1@turtle.test", " ", "long enough password", "employee")]
    [InlineData("x2@turtle.test", "Person", "short", "employee")]
    [InlineData("x3@turtle.test", "Person", "long enough password", null)]
    [InlineData("x4@turtle.test", "Person", "long enough password", "owner")]
    public async Task A_bad_new_person_is_refused(
        string email,
        string name,
        string password,
        string? role
    )
    {
        var ada = await factory.LoginAs("ada@turtle.test");
        var res = await ada.PostAsJsonAsync("/api/members", new { email, name, password, role });
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
        Assert.DoesNotContain(await List(ada), m => m.Email == email);
    }

    private static object NewPerson(string email, string role = "employee") =>
        new
        {
            email,
            name = "Person",
            password = MakronFactory.Password,
            role,
        };

    private static async Task<Guid> AddPerson(
        HttpClient admin,
        string email,
        string role = "employee"
    )
    {
        var res = await admin.PostAsJsonAsync("/api/members", NewPerson(email, role));
        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        return (await res.Content.ReadFromJsonAsync<MemberBody>())!.Id;
    }

    private static async Task SetRole(HttpClient admin, Guid id, string role)
    {
        var res = await admin.PostAsJsonAsync($"/api/members/{id}/role", new { role });
        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
    }

    private static async Task<List<MemberBody>> List(HttpClient admin) =>
        (await admin.GetFromJsonAsync<List<MemberBody>>("/api/members"))!;

    private async Task<HttpStatusCode> TryLogin(
        string email,
        string password = MakronFactory.Password
    )
    {
        var res = await factory
            .CreateClient()
            .PostAsJsonAsync("/api/login", new { email, password });
        return res.StatusCode;
    }

    // A company with one admin, so a test about the last admin disturbs no other test.
    private sealed record OwnCompany(Company Company, Guid FirstId, HttpClient First)
        : IAsyncDisposable
    {
        public static async Task<OwnCompany> Create(MakronFactory factory, string name)
        {
            var company = new Company { Name = name };
            var email = $"{name}-first@own.test";
            var id = await factory.WithDb(async db =>
            {
                // Bob's password hash works for this user too: every test user has one password.
                var hash = await db
                    .Users.Where(u => u.Email == "bob@other.test")
                    .Select(u => u.PasswordHash)
                    .SingleAsync();
                var user = new User
                {
                    Email = email,
                    Name = "First",
                    PasswordHash = hash,
                };
                db.AddRange(company, user);
                var member = new Membership
                {
                    UserId = user.Id,
                    CompanyId = company.Id,
                    Role = Role.Admin,
                };
                db.Add(member);
                await db.SaveChangesAsync();
                return member.Id;
            });
            return new OwnCompany(company, id, await factory.LoginAs(email));
        }

        public ValueTask DisposeAsync()
        {
            First.Dispose();
            return ValueTask.CompletedTask;
        }
    }

    private record MemberBody(
        Guid Id,
        string Email,
        string Name,
        string Role,
        DateTimeOffset? DeactivatedAt
    );

    private record MeBody(Guid Id, string Email, string Name, Guid? CompanyId, string? Role);
}
