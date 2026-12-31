using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Makron.Api.Auth;
using Makron.Api.Data;

namespace Makron.Api.Members;

// The people of the chosen company, for its admins. Memberships have no query filter, because
// login must read them before a company is chosen. So every query here goes through InCompany.
public static class MemberRoutes
{
    public static void MapMembers(this WebApplication app)
    {
        var members = app.MapGroup("/api/members").RequireAuthorization(Policies.Admin);

        members.MapGet("", List);
        members.MapPost("", Add);
        members.MapPost("/{id:guid}/role", SetRole);
        members.MapPost("/{id:guid}/deactivate", Deactivate);
        members.MapPost("/{id:guid}/activate", Activate);
        members.MapPost("/{id:guid}/password", ResetPassword);
    }

    private static IQueryable<Membership> InCompany(MakronDb db, CurrentUser me) =>
        db.Memberships.Where(m => m.CompanyId == me.CompanyId);

    private static async Task<IResult> List(MakronDb db, CurrentUser me) =>
        Results.Ok(
            await InCompany(db, me)
                .Join(db.Users, m => m.UserId, u => u.Id, (m, u) => new { m, u })
                .OrderBy(x => x.u.Name)
                .ThenBy(x => x.u.Email)
                .Select(x => new MemberDto(
                    x.m.Id,
                    x.u.Email,
                    x.u.Name,
                    x.m.Role,
                    x.m.DeactivatedAt
                ))
                .ToListAsync()
        );

    private static async Task<IResult> Add(
        NewMember request,
        MakronDb db,
        CurrentUser me,
        PasswordHasher<User> hasher
    )
    {
        var email = Emails.Normalize(request.Email);
        if (!email.Contains('@'))
        {
            return Invalid("email", "An email address is required");
        }
        if (request.Role is not { } role)
        {
            return Invalid("role", "The role is admin or employee");
        }

        var user = await db.Users.SingleOrDefaultAsync(u => u.Email == email);
        if (user == null)
        {
            if (string.IsNullOrWhiteSpace(request.Name))
            {
                return Invalid("name", "The name cannot be empty");
            }
            if (!Passwords.LongEnough(request.Password))
            {
                return Passwords.TooShort("password");
            }
            user = new User
            {
                Email = email,
                Name = request.Name.Trim(),
                PasswordHash = "",
            };
            user.PasswordHash = hasher.HashPassword(user, request.Password!);
            db.Add(user);
        }

        var member = new Membership
        {
            UserId = user.Id,
            CompanyId = me.CompanyId!.Value,
            Role = role,
        };
        db.Add(member);
        try
        {
            // One save is one transaction: no login is left behind without its membership.
            await db.SaveChangesAsync();
        }
        catch (DbUpdateException ex)
            when (ex.InnerException
                    is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation }
            )
        {
            return Results.Conflict();
        }
        return Results.Created(
            $"/api/members/{member.Id}",
            new MemberDto(member.Id, user.Email, user.Name, member.Role, null)
        );
    }

    private static Task<IResult> SetRole(
        Guid id,
        ChangeRole request,
        MakronDb db,
        CurrentUser me
    ) =>
        request.Role is { } role
            ? ChangeMember(id, db, me, member => member.Role = role)
            : Task.FromResult(Invalid("role", "The role is admin or employee"));

    private static Task<IResult> Deactivate(Guid id, MakronDb db, CurrentUser me) =>
        ChangeMember(id, db, me, member => member.DeactivatedAt ??= DateTimeOffset.UtcNow);

    // The assignments that a deactivation ended stay ended. An admin assigns the person again.
    private static Task<IResult> Activate(Guid id, MakronDb db, CurrentUser me) =>
        ChangeMember(id, db, me, member => member.DeactivatedAt = null);

    // A company must keep one active admin, or nobody can manage it. Two admins who demote each
    // other at the same moment would each still see the other one. The lock on the company row
    // makes the second change wait for the first, and then count again.
    private static async Task<IResult> ChangeMember(
        Guid id,
        MakronDb db,
        CurrentUser me,
        Action<Membership> change
    )
    {
        await using var transaction = await db.Database.BeginTransactionAsync();
        await db.Database.ExecuteSqlAsync(
            $"SELECT 1 FROM companies WHERE id = {me.CompanyId} FOR UPDATE"
        );

        var member = await InCompany(db, me).SingleOrDefaultAsync(m => m.Id == id);
        if (member == null)
        {
            return Results.NotFound();
        }
        change(member);
        await db.SaveChangesAsync();

        bool hasAdmin = await InCompany(db, me)
            .AnyAsync(m => m.Role == Role.Admin && m.DeactivatedAt == null);
        if (!hasAdmin)
        {
            // Leaving without a commit rolls the change back.
            return Conflict("The company needs at least one active admin");
        }

        if (member.DeactivatedAt != null)
        {
            // A deactivated person has no active assignments (DD-037).
            await db
                .Assignments.Where(a => a.MembershipId == id && a.EndedAt == null)
                .ExecuteUpdateAsync(s => s.SetProperty(a => a.EndedAt, member.DeactivatedAt));
        }
        await transaction.CommitAsync();
        return Results.NoContent();
    }

    private static async Task<IResult> ResetPassword(
        Guid id,
        SetPassword request,
        MakronDb db,
        CurrentUser me,
        PasswordHasher<User> hasher
    )
    {
        if (!Passwords.LongEnough(request.Password))
        {
            return Passwords.TooShort("password");
        }
        var member = await InCompany(db, me).SingleOrDefaultAsync(m => m.Id == id);
        if (member == null)
        {
            return Results.NotFound();
        }
        if (member.UserId == me.UserId)
        {
            // The own password needs the current one, so a stolen session cannot replace it.
            return Conflict("Change your own password with /api/me/password");
        }
        // One login serves every company. An admin who could set this password could log in to
        // the person's other companies too.
        if (
            await db.Memberships.AnyAsync(m =>
                m.UserId == member.UserId && m.CompanyId != me.CompanyId
            )
        )
        {
            return Conflict("This person also belongs to another company");
        }

        var user = await db.Users.SingleAsync(u => u.Id == member.UserId);
        user.PasswordHash = hasher.HashPassword(user, request.Password!);
        // A new stamp ends the person's open logins.
        user.SecurityStamp = Guid.NewGuid();
        await db.SaveChangesAsync();
        return Results.NoContent();
    }

    private static IResult Conflict(string detail) =>
        Results.Problem(detail, statusCode: StatusCodes.Status409Conflict);

    private static IResult Invalid(string field, string message) =>
        Results.ValidationProblem(new Dictionary<string, string[]> { [field] = [message] });
}
