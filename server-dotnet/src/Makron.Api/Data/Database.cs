using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Makron.Api.Data;

public static class Database
{
    // Changes that must not interleave within one company take this lock first, inside a
    // transaction. The second one waits until the first has committed or rolled back.
    public static Task LockCompany(this MakronDb db, Guid? companyId) =>
        db.Database.ExecuteSqlAsync($"SELECT 1 FROM companies WHERE id = {companyId} FOR UPDATE");

    public static bool IsUniqueViolation(this DbUpdateException ex) =>
        ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation };
}
