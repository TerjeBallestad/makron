using System.Security.Claims;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.DataProtection.KeyManagement;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Makron.Api.Auth;
using Makron.Api.Clients;
using Makron.Api.Data;
using Makron.Api.Members;
using Makron.Api.Projects;

var builder = WebApplication.CreateBuilder(args);

var connectionString =
    builder.Configuration.GetConnectionString("makron")
    ?? throw new InvalidOperationException("The connection string is not set");

builder.Services.AddNpgsqlDataSource(connectionString);
builder.Services.AddDbContext<MakronDb>(o =>
    o.UseNpgsql(connectionString).UseSnakeCaseNamingConvention()
);

builder
    .Services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme)
    .AddCookie(o =>
    {
        o.Events.OnRedirectToLogin = ctx =>
        {
            ctx.Response.StatusCode = StatusCodes.Status401Unauthorized;
            return Task.CompletedTask;
        };
        o.Events.OnRedirectToAccessDenied = ctx =>
        {
            ctx.Response.StatusCode = StatusCodes.Status403Forbidden;
            return Task.CompletedTask;
        };
        o.Events.OnValidatePrincipal = async ctx =>
        {
            using var scope = ctx.HttpContext.RequestServices.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<MakronDb>();
            var claims = ctx.Principal!;
            var userId = Guid.Parse(claims.FindFirstValue(ClaimTypes.NameIdentifier)!);
            var stamp = claims.FindFirstValue("stamp");
            var company = claims.FindFirstValue("company");

            var user = await db.Users.SingleOrDefaultAsync(u => u.Id == userId);
            bool ok = user != null && user.SecurityStamp.ToString() == stamp;

            // The role comes from the database on every request and never from the cookie, so
            // a changed role or a deactivation counts from the person's next request.
            var identity = (ClaimsIdentity)claims.Identity!;
            foreach (var old in identity.FindAll(identity.RoleClaimType).ToList())
            {
                identity.RemoveClaim(old);
            }

            if (ok && company != null)
            {
                var companyId = Guid.Parse(company);
                var role = await db
                    .Memberships.Where(m =>
                        m.UserId == userId && m.CompanyId == companyId && m.DeactivatedAt == null
                    )
                    .Select(m => (Role?)m.Role)
                    .SingleOrDefaultAsync();
                ok = role != null;
                if (ok)
                {
                    identity.AddClaim(new Claim(identity.RoleClaimType, role.ToString()!));
                }
            }
            if (!ok)
            {
                ctx.RejectPrincipal();
                await ctx.HttpContext.SignOutAsync();
            }
        };
    });

var certPath =
    builder.Configuration["KeyCertificate:Path"]
    ?? throw new InvalidOperationException("KeyCertificate:Path is not set");
var keyCertificate = X509CertificateLoader.LoadPkcs12FromFile(
    certPath,
    builder.Configuration["KeyCertificate:Password"]
);
builder
    .Services.AddDataProtection()
    .PersistKeysToDbContext<MakronDb>()
    .ProtectKeysWithCertificate(keyCertificate);

builder.Services.AddAuthorization(o =>
    o.AddPolicy(
        Policies.Admin,
        p => p.RequireClaim("company").RequireRole(nameof(Role.Admin))
    )
);
builder.Services.ConfigureHttpJsonOptions(o =>
    o.SerializerOptions.Converters.Add(
        new JsonStringEnumConverter(JsonNamingPolicy.CamelCase, allowIntegerValues: false)
    )
);
builder.Services.AddHttpContextAccessor();
builder.Services.AddSingleton<PasswordHasher<User>>();
builder.Services.AddScoped<CurrentUser>();

var app = builder.Build();

using (var scope = app.Services.CreateScope())
{
    await scope.ServiceProvider.GetRequiredService<MakronDb>().Database.MigrateAsync();
}

foreach (var key in app.Services.GetRequiredService<IKeyManager>().GetAllKeys())
{
    try
    {
        _ = key.Descriptor;
    }
    catch (CryptographicException ex)
    {
        throw new InvalidOperationException(
            $"Key {key.KeyId} cannot be decrypted with the certificate in KeyCertificate:Path",
            ex
        );
    }
}

app.MapGet(
    "/api/health",
    async (NpgsqlDataSource db) =>
    {
        try
        {
            await using var cmd = db.CreateCommand("SELECT 1");
            await cmd.ExecuteScalarAsync();
            return Results.Ok(new { ok = true });
        }
        catch (NpgsqlException ex) when (ex.IsTransient)
        {
            return Results.Json(new { ok = false }, statusCode: 503);
        }
    }
);

app.MapPost(
    "/api/login",
    async (LoginRequest request, MakronDb db, PasswordHasher<User> hasher) =>
    {
        var email = Emails.Normalize(request.Email);
        var user = await db.Users.SingleOrDefaultAsync(u => u.Email == email);
        if (user == null)
        {
            return Results.Unauthorized();
        }

        var check = hasher.VerifyHashedPassword(user, user.PasswordHash, request.Password);
        if (check == PasswordVerificationResult.Failed)
        {
            return Results.Unauthorized();
        }
        var companyIds = await db
            .Memberships.Where(m => m.UserId == user.Id && m.DeactivatedAt == null)
            .Select(m => m.CompanyId)
            .ToListAsync();
        // Deactivated everywhere means no login (DD-037).
        if (companyIds.Count == 0)
        {
            return Results.Unauthorized();
        }

        var claims = new List<Claim>
        {
            new(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new("stamp", user.SecurityStamp.ToString()),
        };

        if (companyIds.Count == 1)
        {
            claims.Add(new("company", companyIds[0].ToString()));
        }
        return SignIn(claims);
    }
);

app.MapGet(
        "/api/me",
        async (MakronDb db, CurrentUser me) =>
        {
            var meUser = await db.Users.SingleOrDefaultAsync(u => u.Id == me.UserId);
            if (meUser == null)
            {
                return Results.Unauthorized();
            }

            return Results.Ok(
                new MeDto(meUser.Id, meUser.Email, meUser.Name, me.CompanyId, me.Role)
            );
        }
    )
    .RequireAuthorization();

app.MapPost(
        "/api/session/company",
        async (ChooseCompany request, MakronDb db, CurrentUser me) =>
        {
            bool isMember = await db.Memberships.AnyAsync(m =>
                m.CompanyId == request.CompanyId
                && m.UserId == me.UserId
                && m.DeactivatedAt == null
            );

            if (!isMember)
            {
                return Results.Forbid();
            }

            var claims = new List<Claim>
            {
                new(ClaimTypes.NameIdentifier, me.UserId.ToString()!),
                new("company", request.CompanyId.ToString()),
                new("stamp", me.Stamp.ToString()!),
            };
            return SignIn(claims);
        }
    )
    .RequireAuthorization();

app.MapPost(
        "/api/me/password",
        async (ChangePassword request, MakronDb db, CurrentUser me, PasswordHasher<User> hasher) =>
        {
            if (!Passwords.LongEnough(request.NewPassword))
            {
                return Passwords.TooShort("newPassword");
            }
            var user = await db.Users.SingleAsync(u => u.Id == me.UserId);
            var check = hasher.VerifyHashedPassword(
                user,
                user.PasswordHash,
                request.CurrentPassword
            );
            if (check == PasswordVerificationResult.Failed)
            {
                return Results.Forbid();
            }
            user.SecurityStamp = Guid.NewGuid();
            user.PasswordHash = hasher.HashPassword(user, request.NewPassword);
            await db.SaveChangesAsync();

            var claims = new List<Claim>
            {
                new(ClaimTypes.NameIdentifier, user.Id.ToString()),
                new("stamp", user.SecurityStamp.ToString()),
            };

            if (me.CompanyId != null)
            {
                claims.Add(new("company", me.CompanyId.ToString()!));
            }
            return SignIn(claims);
        }
    )
    .RequireAuthorization();

app.MapGet(
        "/api/clients",
        async (MakronDb db) =>
        {
            return await db
                .Clients.Where(c => !c.Archived)
                .OrderBy(c => c.Name)
                .Select(c => new ClientDto(c.Id, c.Name))
                .ToListAsync();
        }
    )
    .RequireAuthorization(p => p.RequireClaim("company"));

app.MapPost(
        "/api/clients",
        async (NewClient req, MakronDb db, CurrentUser me) =>
        {
            if (string.IsNullOrWhiteSpace(req.Name))
            {
                return Results.ValidationProblem(
                    new Dictionary<string, string[]> { ["name"] = ["The name cannot be empty"] }
                );
            }
            try
            {
                var client = new Client { Name = req.Name.Trim(), CompanyId = me.CompanyId!.Value };
                db.Add(client);
                await db.SaveChangesAsync();
                return Results.Created(
                    $"/api/clients/{client.Id}",
                    new ClientDto(client.Id, client.Name)
                );
            }
            catch (DbUpdateException ex)
                when (ex.InnerException
                        is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation }
                )
            {
                return Results.Conflict();
            }
        }
    )
    .RequireAuthorization(Policies.Admin);

// The caller's projects: the ones they have an active assignment on (DD-032).
// The query filter keeps it to the chosen company.
app.MapGet(
        "/api/projects",
        async (MakronDb db, CurrentUser me) =>
        {
            return await db
                .Projects.Where(p =>
                    !p.Archived
                    && db.Assignments.Any(a =>
                        a.ProjectId == p.Id
                        && a.EndedAt == null
                        && db.Memberships.Any(m => m.Id == a.MembershipId && m.UserId == me.UserId)
                    )
                )
                .OrderBy(p => p.Code)
                .Select(p => new ProjectDto(
                    p.Id,
                    p.Code,
                    p.Name,
                    p.ClientId,
                    db.Clients.Where(c => c.Id == p.ClientId).Select(c => c.Name).FirstOrDefault()
                ))
                .ToListAsync();
        }
    )
    .RequireAuthorization(p => p.RequireClaim("company"));

app.MapMembers();

app.Run();

static IResult SignIn(List<Claim> claims) =>
    Results.SignIn(
        new ClaimsPrincipal(
            new ClaimsIdentity(claims, CookieAuthenticationDefaults.AuthenticationScheme)
        )
    );
