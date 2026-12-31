using Microsoft.EntityFrameworkCore;
using Makron.Api.Auth;
using Npgsql;

namespace Makron.Api.Data;

public static class Database
{
    // Changes that must not interleave within one company take this lock first, inside a
    // transaction. The second one waits until the first has committed or rolled back.
    public static Task LockCompany(this MakronDb db, Guid? companyId) =>
        db.Database.ExecuteSqlAsync($"SELECT 1 FROM companies WHERE id = {companyId} FOR UPDATE");

    // The caller's job in the chosen company. The session check has already found it.
    public static Task<Guid> OwnMembershipId(this MakronDb db, CurrentUser me) =>
        db.Memberships.Where(m => m.UserId == me.UserId && m.CompanyId == me.CompanyId)
            .Select(m => m.Id)
            .SingleAsync();

    // An ended assignment and an archived project take no new hours.
    public static Task<bool> TakesHours(this MakronDb db, Guid assignmentId) =>
        db.Assignments.AnyAsync(a =>
            a.Id == assignmentId
            && a.EndedAt == null
            && db.Projects.Any(p => p.Id == a.ProjectId && !p.Archived)
        );

    public static bool IsUniqueViolation(this DbUpdateException ex) =>
        ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation };
}
