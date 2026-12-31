using Microsoft.EntityFrameworkCore;
using Makron.Api.Auth;
using Makron.Api.Data;

namespace Makron.Api.Entries;

// The query filter keeps entries and assignments to the chosen company. Inside it, an employee
// reaches only their own rows, through Reachable and ReachableAssignments. Anything else is not
// found, so an answer never tells that another person's row exists.
public static class EntryRoutes
{
    private const int MaxDays = 366;

    public static void MapEntries(this WebApplication app)
    {
        var entries = app.MapGroup("/api/entries")
            .RequireAuthorization(p => p.RequireClaim("company"));
        entries.MapGet("", List);
        entries.MapPost("", Create);
        entries.MapPatch("/{id:guid}", Edit);
        entries.MapDelete("/{id:guid}", Delete);
    }

    // The caller's own entries, or with memberId another person's, for an admin.
    private static async Task<IResult> List(
        DateOnly from,
        DateOnly to,
        Guid? memberId,
        MakronDb db,
        CurrentUser me
    )
    {
        if (to < from || to.DayNumber - from.DayNumber >= MaxDays)
        {
            return Answers.Invalid("to", $"The range is 1 to {MaxDays} days");
        }
        var own = await db.OwnMembershipId(me);
        var wanted = memberId ?? own;
        if (wanted != own && me.Role != Role.Admin)
        {
            return Results.Forbid();
        }
        return Results.Ok(
            await Dtos(
                    db.Entries.Where(e =>
                        e.MembershipId == wanted && e.EntryDate >= from && e.EntryDate <= to
                    ),
                    db,
                    me
                )
                .ToListAsync()
        );
    }

    private static async Task<IResult> Create(NewEntry request, MakronDb db, CurrentUser me)
    {
        if (request.Billable != null && me.Role != Role.Admin)
        {
            return Results.Forbid();
        }
        if (request.Date is not { } date)
        {
            return Answers.Invalid("date", "The date is required");
        }
        if (WorkedTime.From(request.Minutes, request.Start, request.End) is not { } time)
        {
            return BadTime();
        }
        var own = await db.OwnMembershipId(me);
        var assignment = await ReachableAssignments(db, me, own)
            .SingleOrDefaultAsync(a => a.Id == request.AssignmentId);
        if (assignment == null)
        {
            return Results.NotFound();
        }
        if (!await db.TakesHours(assignment.Id))
        {
            return Closed();
        }

        var entry = new Entry
        {
            AssignmentId = assignment.Id,
            MembershipId = assignment.MembershipId,
            EntryDate = date,
            Minutes = time.Minutes,
            StartTime = time.Start,
            EndTime = time.End,
            Label = request.Label?.Trim() ?? "",
            Note = request.Note?.Trim() ?? "",
            Billable = request.Billable,
            EditedByAdmin = assignment.MembershipId != own,
        };
        db.Add(entry);
        await db.SaveChangesAsync();
        return Results.Created($"/api/entries/{entry.Id}", await One(entry.Id, db, me));
    }

    private static async Task<IResult> Edit(
        Guid id,
        EditEntry request,
        MakronDb db,
        CurrentUser me
    )
    {
        if (request.Billable != null && me.Role != Role.Admin)
        {
            return Results.Forbid();
        }
        var own = await db.OwnMembershipId(me);
        var entry = await Reachable(db, me, own).SingleOrDefaultAsync(e => e.Id == id);
        if (entry == null)
        {
            return Results.NotFound();
        }

        if (request.Minutes != null || request.Start != null || request.End != null)
        {
            if (WorkedTime.From(request.Minutes, request.Start, request.End) is not { } time)
            {
                return BadTime();
            }
            (entry.Minutes, entry.StartTime, entry.EndTime) = time;
        }
        if (request.AssignmentId is { } target && target != entry.AssignmentId)
        {
            // Hours move between one person's assignments, never to another person.
            if (
                !await db.Assignments.AnyAsync(a =>
                    a.Id == target && a.MembershipId == entry.MembershipId
                )
            )
            {
                return Results.NotFound();
            }
            if (!await db.TakesHours(target))
            {
                return Closed();
            }
            entry.AssignmentId = target;
            // The admin's exception was about the work it was on before.
            entry.Billable = null;
        }
        entry.EntryDate = request.Date ?? entry.EntryDate;
        entry.Label = request.Label?.Trim() ?? entry.Label;
        entry.Note = request.Note?.Trim() ?? entry.Note;
        entry.Billable = request.Billable ?? entry.Billable;
        entry.EditedByAdmin |= entry.MembershipId != own;
        await db.SaveChangesAsync();
        return Results.Ok(await One(id, db, me));
    }

    private static async Task<IResult> Delete(Guid id, MakronDb db, CurrentUser me)
    {
        var own = await db.OwnMembershipId(me);
        var deleted = await Reachable(db, me, own).Where(e => e.Id == id).ExecuteDeleteAsync();
        return deleted == 0 ? Results.NotFound() : Results.NoContent();
    }

    private static IQueryable<Entry> Reachable(MakronDb db, CurrentUser me, Guid own) =>
        me.Role == Role.Admin ? db.Entries : db.Entries.Where(e => e.MembershipId == own);

    private static IQueryable<Assignment> ReachableAssignments(
        MakronDb db,
        CurrentUser me,
        Guid own
    ) =>
        me.Role == Role.Admin
            ? db.Assignments
            : db.Assignments.Where(a => a.MembershipId == own);

    private static Task<EntryDto> One(Guid id, MakronDb db, CurrentUser me) =>
        Dtos(db.Entries.Where(e => e.Id == id), db, me).SingleAsync();

    private static IQueryable<EntryDto> Dtos(IQueryable<Entry> entries, MakronDb db, CurrentUser me)
    {
        bool admin = me.Role == Role.Admin;
        return from e in entries
            join a in db.Assignments on e.AssignmentId equals a.Id
            join p in db.Projects on a.ProjectId equals p.Id
            orderby e.EntryDate, e.StartTime, e.Id
            select new EntryDto(
                e.Id,
                e.MembershipId,
                e.AssignmentId,
                p.Id,
                p.Code,
                p.Name,
                e.EntryDate,
                e.Minutes,
                e.StartTime,
                e.EndTime,
                e.Label,
                e.Note,
                e.EditedByAdmin,
                admin
                    ? e.Billable
                        ?? db.AssignmentRates.Any(r =>
                            r.AssignmentId == e.AssignmentId && r.ValidFrom <= e.EntryDate
                        )
                    : null
            );
    }

    private static IResult BadTime() =>
        Answers.Invalid(
            "minutes",
            "Give 1 to 1440 minutes, or a start and an end that differ, in whole minutes"
        );

    private static IResult Closed() =>
        Answers.Conflict("This assignment has ended or its project is archived");
}
