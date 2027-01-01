using System.Security.Claims;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.DataProtection.KeyManagement;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Makron.Api;
using Makron.Api.Auth;
using Makron.Api.Assignments;
using Makron.Api.Clients;
using Makron.Api.Data;
using Makron.Api.Entries;
using Makron.Api.Members;
using Makron.Api.Projects;
using Makron.Api.Reports;
using Makron.Api.Segments;
using Makron.Api.Templates;
using Makron.Api.Timer;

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

// Behind a proxy, every request comes from the proxy. Each one adds the address it got the
// request from, so the visitor is as many addresses from the end as there are proxies. An address
// before that is what the visitor wrote, and does not count.
var proxies = builder.Configuration.GetValue("Proxies", 0);
builder.Services.Configure<ForwardedHeadersOptions>(o =>
{
    o.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    o.ForwardLimit = proxies;
    // The proxies have no fixed address in a cluster. The count is what is trusted.
    o.KnownProxies.Clear();
    o.KnownIPNetworks.Clear();
});

builder.Services.AddAuthorization(o =>
    o.AddPolicy(
        Policies.Admin,
        p => p.RequireClaim("company").RequireRole(nameof(Role.Admin))
    )
);
builder.Services.ConfigureHttpJsonOptions(o =>
{
    o.SerializerOptions.Converters.Add(
        new JsonStringEnumConverter(JsonNamingPolicy.CamelCase, allowIntegerValues: false)
    );
    // A number is a number. The default also takes "30", and then the contract says so.
    o.SerializerOptions.NumberHandling = JsonNumberHandling.Strict;
});
builder.Services.AddContract();
builder.Services.AddHttpContextAccessor();
builder.Services.AddSingleton<PasswordHasher<User>>();
builder.Services.AddScoped<CurrentUser>();
builder.Services.AddSingleton<LoginLimits>();

var app = builder.Build();

using (var scope = app.Services.CreateScope())
{
    await scope.ServiceProvider.GetRequiredService<MakronDb>().Database.MigrateAsync();
}

if (args is [CreateAdmin.Name, .. var options])
{
    using var scope = app.Services.CreateScope();
    return await CreateAdmin.Run(
        options,
        scope.ServiceProvider.GetRequiredService<MakronDb>(),
        scope.ServiceProvider.GetRequiredService<PasswordHasher<User>>(),
        CreateAdmin.ReadPassword,
        Console.Error
    );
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

if (proxies > 0)
{
    app.UseForwardedHeaders();
}

// The built client, which the image has in wwwroot. In development Vite serves it. Before the
// login check, which reads the database.
app.UseDefaultFiles();
app.UseStaticFiles(
    new StaticFileOptions
    {
        // The build puts a hash in the names under /assets, so those never change. A browser asks
        // for the others again each time, or after an update it would look for assets that are gone.
        OnPrepareResponse = ctx =>
            ctx.Context.Response.Headers.CacheControl = ctx.Context.Request.Path.StartsWithSegments(
                "/assets"
            )
                ? "public, max-age=31536000, immutable"
                : "no-cache",
    }
);
app.UseAuthentication();
app.UseAuthorization();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

app.MapGet(
    "/api/health",
    async (NpgsqlDataSource db) =>
    {
        try
        {
            await using var cmd = db.CreateCommand("SELECT 1");
            await cmd.ExecuteScalarAsync();
            return Results.Ok(new Health(true));
        }
        catch (NpgsqlException ex) when (ex.IsTransient)
        {
            return Results.Json(new Health(false), statusCode: 503);
        }
    }
)
    .Produces<Health>();

// Nobody's password. A login for an unknown email is checked against it.
var nobody = new User
{
    Email = "",
    Name = "",
    PasswordHash = "",
};
nobody.PasswordHash = new PasswordHasher<User>().HashPassword(nobody, Guid.NewGuid().ToString());

app.MapPost(
    "/api/login",
    async (
        LoginRequest request,
        HttpContext http,
        MakronDb db,
        PasswordHasher<User> hasher,
        LoginLimits limits
    ) =>
    {
        var email = Emails.Normalize(request.Email);
        if (limits.Login(http, email) is { } tooMany)
        {
            return tooMany;
        }
        var user = await db.Users.SingleOrDefaultAsync(u => u.Email == email);

        // The check is the slow part. An unknown email goes through it too, or a fast answer
        // would tell that nobody has a login with it.
        var check = hasher.VerifyHashedPassword(
            user ?? nobody,
            (user ?? nobody).PasswordHash,
            request.Password ?? ""
        );
        if (user == null || check == PasswordVerificationResult.Failed)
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
)
    .Produces(StatusCodes.Status200OK);

// Ends the session in this browser only. A new password ends them all. It asks for no login, so
// that somebody whose session has already ended still gets a clean cookie.
app.MapPost(
    "/api/logout",
    async (HttpContext http) =>
    {
        await http.SignOutAsync();
        return Results.NoContent();
    }
)
    .Produces(StatusCodes.Status204NoContent);

app.MapGet(
        "/api/me",
        async (MakronDb db, CurrentUser me) =>
        {
            var meUser = await db.Users.SingleOrDefaultAsync(u => u.Id == me.UserId);
            if (meUser == null)
            {
                return Results.Unauthorized();
            }

            // The same companies a login accepts: the ones the person is active in.
            var companies = await db
                .Memberships.Where(m => m.UserId == meUser.Id && m.DeactivatedAt == null)
                .Join(db.Companies, m => m.CompanyId, c => c.Id, (m, c) => c)
                .OrderBy(c => c.Name)
                .Select(c => new CompanyDto(c.Id, c.Name))
                .ToListAsync();

            return Results.Ok(
                new MeDto(
                    meUser.Id,
                    meUser.Email,
                    meUser.Name,
                    me.CompanyId,
                    me.Role,
                    companies
                )
            );
        }
    )
    .Produces<MeDto>()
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
    .Produces(StatusCodes.Status200OK)
    .RequireAuthorization();

app.MapPost(
        "/api/me/password",
        async (
            ChangePassword request,
            HttpContext http,
            MakronDb db,
            CurrentUser me,
            PasswordHasher<User> hasher,
            LoginLimits limits
        ) =>
        {
            if (!Passwords.LongEnough(request.NewPassword))
            {
                return Passwords.TooShort("newPassword");
            }
            if (limits.PasswordChange(http, me.UserId) is { } tooMany)
            {
                return tooMany;
            }
            var user = await db.Users.SingleAsync(u => u.Id == me.UserId);
            var check = hasher.VerifyHashedPassword(
                user,
                user.PasswordHash,
                request.CurrentPassword ?? ""
            );
            if (check == PasswordVerificationResult.Failed)
            {
                return Results.Forbid();
            }
            user.SecurityStamp = Guid.NewGuid();
            user.PasswordHash = hasher.HashPassword(user, request.NewPassword!);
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
    .Produces(StatusCodes.Status200OK)
    .RequireAuthorization();

app.MapClients();
app.MapProjects();
app.MapAssignments();
app.MapEntries();
app.MapSegments();
app.MapReports();
app.MapTemplates();
app.MapTimer();
app.MapMembers();

app.Run();
return 0;

static IResult SignIn(List<Claim> claims) =>
    Results.SignIn(
        new ClaimsPrincipal(
            new ClaimsIdentity(claims, CookieAuthenticationDefaults.AuthenticationScheme)
        )
    );

public record Health(bool Ok);
