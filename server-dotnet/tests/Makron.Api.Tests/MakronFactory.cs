using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Testcontainers.PostgreSql;
using Makron.Api.Data;

namespace Makron.Api.Tests;

public class MakronFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    public const string Password = "correct horse battery";

    // Ada is admin of Turtle AS and Bob of Other AS. Carol is an employee in both.
    public Company Turtle { get; } = new() { Name = "Turtle AS" };
    public Company Other { get; } = new() { Name = "Other AS" };

    private readonly PostgreSqlContainer _pg = new PostgreSqlBuilder("postgres:18").Build();
    private readonly string _certPath = WritePfx("CN=makron-test-keys");

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseSetting("ConnectionStrings:makron", _pg.GetConnectionString());
        builder.UseSetting("KeyCertificate:Path", _certPath);
        builder.UseSetting("KeyCertificate:Password", "test");
        // Tests log in as the same few people all the time. LoginLimitTests sets its own limits.
        builder.UseSetting("LoginLimits:PerAccount", "100000");
        builder.UseSetting("LoginLimits:PerAddress", "100000");
        builder.ConfigureServices(s => s.AddTransient<IStartupFilter, AnswerCheck>());
    }

    // The environment for the server started as its own process, on the same database.
    public Dictionary<string, string?> ProcessSettings =>
        new()
        {
            ["ConnectionStrings__makron"] = _pg.GetConnectionString(),
            ["KeyCertificate__Path"] = _certPath,
            ["KeyCertificate__Password"] = "test",
        };

    public async Task InitializeAsync()
    {
        await _pg.StartAsync();
        using var scope = Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<MakronDb>();

        var ada = NewUser("ada@turtle.test", "Ada");
        var bob = NewUser("bob@other.test", "Bob");
        var carol = NewUser("carol@both.test", "Carol");
        db.AddRange(Turtle, Other, ada, bob, carol);
        await db.SaveChangesAsync();
        db.AddRange(
            new Membership { UserId = ada.Id, CompanyId = Turtle.Id, Role = Role.Admin },
            new Membership { UserId = bob.Id, CompanyId = Other.Id, Role = Role.Admin },
            new Membership { UserId = carol.Id, CompanyId = Turtle.Id },
            new Membership { UserId = carol.Id, CompanyId = Other.Id }
        );
        await db.SaveChangesAsync();
    }

    public static string WritePfx(string subject)
    {
        var path = Path.Combine(Path.GetTempPath(), $"turtle-keys-{Guid.NewGuid()}.pfx");
        using var rsa = RSA.Create(2048);
        var request = new CertificateRequest(
            subject,
            rsa,
            HashAlgorithmName.SHA256,
            RSASignaturePadding.Pkcs1
        );
        using var cert = request.CreateSelfSigned(
            DateTimeOffset.UtcNow,
            DateTimeOffset.UtcNow.AddDays(1)
        );
        File.WriteAllBytes(path, cert.Export(X509ContentType.Pfx, "test"));
        return path;
    }

    private static User NewUser(string email, string name)
    {
        var user = new User
        {
            Email = email,
            Name = name,
            PasswordHash = "",
        };
        user.PasswordHash = new PasswordHasher<User>().HashPassword(user, Password);
        return user;
    }

    // A client that logged in as this user. The cookie stays in the client.
    public async Task<HttpClient> LoginAs(string email)
    {
        var http = CreateClient();
        var res = await http.PostAsJsonAsync("/api/login", new { email, password = Password });
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        return http;
    }

    // Carol works in two companies and must choose one. This chooses Turtle AS.
    public async Task<HttpClient> LoginInTurtle(string email)
    {
        var http = await LoginAs(email);
        var res = await http.PostAsJsonAsync("/api/session/company", new { companyId = Turtle.Id });
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        return http;
    }

    // A MakronDb outside any request, so no company is chosen and the query filters hide
    // every company's rows. Tests that read back use IgnoreQueryFilters().
    public async Task<T> WithDb<T>(Func<MakronDb, Task<T>> work)
    {
        using var scope = Services.CreateScope();
        return await work(scope.ServiceProvider.GetRequiredService<MakronDb>());
    }

    // A MakronDb as if a request had chosen this company, so the query filters apply.
    public async Task<T> WithDbAs<T>(Company company, Func<MakronDb, Task<T>> work)
    {
        using var scope = Services.CreateScope();
        var http = scope.ServiceProvider.GetRequiredService<IHttpContextAccessor>();
        http.HttpContext = new DefaultHttpContext
        {
            User = new ClaimsPrincipal(
                new ClaimsIdentity([new Claim("company", company.Id.ToString())])
            ),
        };
        try
        {
            return await work(scope.ServiceProvider.GetRequiredService<MakronDb>());
        }
        finally
        {
            http.HttpContext = null;
        }
    }

    public Task<Guid> MembershipOf(string email, Company company) =>
        WithDb(db =>
            db.Memberships.Where(m =>
                    m.CompanyId == company.Id
                    && db.Users.Any(u => u.Id == m.UserId && u.Email == email)
                )
                .Select(m => m.Id)
                .SingleAsync()
        );

    // A new person with one job, in Turtle AS. Returns the email to log in with.
    public Task<string> NewPerson(Role role = Role.Employee) =>
        WithDb(async db =>
        {
            var user = NewUser($"{Guid.NewGuid()}@turtle.test", "Someone");
            db.Add(user);
            db.Add(
                new Membership
                {
                    UserId = user.Id,
                    CompanyId = Turtle.Id,
                    Role = role,
                }
            );
            await db.SaveChangesAsync();
            return user.Email;
        });

    // A new project with this person on it, and a rate from 1 January 2026 when one is given.
    // Returns the assignment's id: what hours are logged on.
    public async Task<Guid> PutOnProject(
        string email,
        Company company,
        string code,
        decimal? rate = null
    )
    {
        var member = await MembershipOf(email, company);
        return await WithDb(async db =>
        {
            var project = new Project
            {
                CompanyId = company.Id,
                Code = code,
                Name = $"Project {code}",
            };
            db.Add(project);
            var assignment = new Assignment
            {
                CompanyId = company.Id,
                MembershipId = member,
                ProjectId = project.Id,
            };
            db.Add(assignment);
            if (rate != null)
            {
                db.Add(
                    new AssignmentRate
                    {
                        AssignmentId = assignment.Id,
                        ValidFrom = new DateOnly(2026, 1, 1),
                        Rate = rate.Value,
                    }
                );
            }
            await db.SaveChangesAsync();
            return assignment.Id;
        });
    }

    public new async Task DisposeAsync()
    {
        File.Delete(_certPath);
        await _pg.DisposeAsync();
    }
}
