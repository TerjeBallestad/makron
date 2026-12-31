using Microsoft.EntityFrameworkCore;
using Makron.Api.Auth;
using Makron.Api.Data;

namespace Makron.Api.Assignments;

// Who works on what, and at which rate. The query filter keeps assignments, projects and rates to
// the chosen company. Memberships have no filter, so Create checks their company itself.
public static class AssignmentRoutes
{
    // The column is numeric(12,2).
    private const decimal MaxRate = 9_999_999_999.99m;

    public static void MapAssignments(this WebApplication app)
    {
        var admin = app.MapGroup("/api/assignments").RequireAuthorization(Policies.Admin);
        admin.MapGet("", List).Produces<List<AssignmentDto>>();
        admin.MapPost("", Create).Produces<AssignmentDto>(StatusCodes.Status201Created);
        admin.MapPost("/{id:guid}/end", End).Produces(StatusCodes.Status204NoContent);
        admin.MapPut("/{id:guid}/rates/{validFrom}", PutRate)
            .Produces(StatusCodes.Status204NoContent);
        admin.MapDelete("/{id:guid}/rates/{validFrom}", DeleteRate)
            .Produces(StatusCodes.Status204NoContent);
    }

    private static async Task<IResult> List(MakronDb db) =>
        Results.Ok(
            await db
                .Assignments.OrderBy(a => a.Id)
                .Select(a => new AssignmentDto(
                    a.Id,
                    a.MembershipId,
                    a.ProjectId,
                    a.EndedAt,
                    db.AssignmentRates.Where(r => r.AssignmentId == a.Id)
                        .OrderBy(r => r.ValidFrom)
                        .Select(r => new RateDto(r.ValidFrom, r.Rate))
                        .ToList()
                ))
                .ToListAsync()
        );

    private static async Task<IResult> Create(
        NewAssignment request,
        MakronDb db,
        CurrentUser me
    )
    {
        // The same lock as a deactivation, which ends the person's assignments. Without it, an
        // assignment made at that moment could stay active on a deactivated person.
        await using var transaction = await db.Database.BeginTransactionAsync();
        await db.LockCompany(me.CompanyId);

        var member = await db.Memberships.SingleOrDefaultAsync(m =>
            m.Id == request.MemberId && m.CompanyId == me.CompanyId
        );
        var project = await db.Projects.SingleOrDefaultAsync(p => p.Id == request.ProjectId);
        if (member == null || project == null)
        {
            return Results.NotFound();
        }
        if (member.DeactivatedAt != null)
        {
            return Answers.Conflict("This person is deactivated");
        }
        if (project.Archived)
        {
            return Answers.Conflict("This project is archived");
        }

        var assignment = new Assignment
        {
            CompanyId = me.CompanyId!.Value,
            MembershipId = member.Id,
            ProjectId = project.Id,
        };
        db.Add(assignment);
        try
        {
            await db.SaveChangesAsync();
        }
        catch (DbUpdateException ex) when (ex.IsUniqueViolation())
        {
            return Answers.Conflict("This person is already on the project");
        }
        await transaction.CommitAsync();
        return Results.Created(
            $"/api/assignments/{assignment.Id}",
            new AssignmentDto(assignment.Id, member.Id, project.Id, null, [])
        );
    }

    // Ending keeps the row and its rates, which still price the hours not yet approved (DD-032).
    private static async Task<IResult> End(Guid id, MakronDb db)
    {
        var assignment = await db.Assignments.SingleOrDefaultAsync(a => a.Id == id);
        if (assignment == null)
        {
            return Results.NotFound();
        }
        assignment.EndedAt ??= DateTimeOffset.UtcNow;
        await db.SaveChangesAsync();
        return Results.NoContent();
    }

    // Sets the rate from a date, or corrects the one already there.
    private static async Task<IResult> PutRate(
        Guid id,
        DateOnly validFrom,
        SetRate request,
        MakronDb db
    )
    {
        // Postgres would round a third decimal without a word, so it is refused here.
        if (
            request.Rate is not (>= 0 and <= MaxRate)
            || decimal.Round(request.Rate.Value, 2) != request.Rate
        )
        {
            return Answers.Invalid(
                "rate",
                "The rate is zero or more, with at most two decimals"
            );
        }
        if (!await db.Assignments.AnyAsync(a => a.Id == id))
        {
            return Results.NotFound();
        }
        var row = await db.AssignmentRates.SingleOrDefaultAsync(r =>
            r.AssignmentId == id && r.ValidFrom == validFrom
        );
        if (row == null)
        {
            row = new AssignmentRate { AssignmentId = id, ValidFrom = validFrom };
            db.Add(row);
        }
        row.Rate = request.Rate.Value;
        try
        {
            await db.SaveChangesAsync();
        }
        catch (DbUpdateException ex) when (ex.IsUniqueViolation())
        {
            return Answers.Conflict("Someone else set a rate for this date just now");
        }
        return Results.NoContent();
    }

    private static async Task<IResult> DeleteRate(Guid id, DateOnly validFrom, MakronDb db)
    {
        var deleted = await db
            .AssignmentRates.Where(r => r.AssignmentId == id && r.ValidFrom == validFrom)
            .ExecuteDeleteAsync();
        return deleted == 0 ? Results.NotFound() : Results.NoContent();
    }
}
