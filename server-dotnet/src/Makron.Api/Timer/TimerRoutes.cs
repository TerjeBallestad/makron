using Microsoft.EntityFrameworkCore;
using Makron.Api.Auth;
using Makron.Api.Data;
using Makron.Api.Segments;

namespace Makron.Api.Timer;

// The caller's own timer (DD-051). Reading, stopping and discarding work in any chosen company,
// because the timer belongs to the person. Starting needs an assignment in the chosen one.
public static class TimerRoutes
{
    // A closed range spans at most a day, so a timer cannot run longer (DD-027).
    private static readonly TimeSpan MaxRun = TimeSpan.FromHours(24);

    // A browser clock may be a little ahead of the server's.
    private static readonly TimeSpan ClockSkew = TimeSpan.FromMinutes(1);

    public static void MapTimer(this WebApplication app)
    {
        var timer = app.MapGroup("/api/timer").RequireAuthorization();
        timer.MapGet("", Get).Produces<CurrentTimer>();
        timer.MapPost("", Start)
            .RequireAuthorization(p => p.RequireClaim("company"))
            .Produces<TimerDto>(StatusCodes.Status201Created);
        timer.MapPatch("", Edit)
            .RequireAuthorization(p => p.RequireClaim("company"))
            .Produces<TimerDto>();
        timer.MapPost("/stop", Stop).Produces<StoppedTimer>();
        timer.MapDelete("", Discard).Produces(StatusCodes.Status204NoContent);
    }

    private static async Task<IResult> Get(MakronDb db, CurrentUser me) =>
        Results.Ok(new CurrentTimer(await Dto(db, me)));

    private static async Task<IResult> Start(StartTimer request, MakronDb db, CurrentUser me)
    {
        var now = DateTimeOffset.UtcNow;
        if (StartOf(request.StartedAt ?? now, now) is not { } startedAt)
        {
            return BadStart();
        }
        await using var transaction = await db.Database.BeginTransactionAsync();
        if (
            (
                await AssignmentRefusal(request.AssignmentId, db, me)
                ?? await Closed(await PlaceOf(request.AssignmentId, db), startedAt, db)
            ) is
            { } refusal
        )
        {
            return refusal;
        }
        db.Add(
            new RunningTimer
            {
                UserId = me.UserId!.Value,
                AssignmentId = request.AssignmentId,
                Label = request.Label?.Trim() ?? "",
                Note = request.Note?.Trim() ?? "",
                StartedAt = startedAt,
            }
        );
        try
        {
            await db.SaveChangesAsync();
        }
        catch (DbUpdateException ex) when (ex.IsUniqueViolation())
        {
            return Answers.Conflict("A timer is already running");
        }
        await transaction.CommitAsync();
        return Results.Created("/api/timer", await Dto(db, me));
    }

    private static async Task<IResult> Edit(EditTimer request, MakronDb db, CurrentUser me)
    {
        await using var transaction = await db.Database.BeginTransactionAsync();
        if (await Locked(db, me) is not { } timer)
        {
            return Results.NotFound();
        }
        if (request.StartedAt is { } wanted)
        {
            if (StartOf(wanted, DateTimeOffset.UtcNow) is not { } startedAt)
            {
                return BadStart();
            }
            timer.StartedAt = startedAt;
        }
        if (request.AssignmentId is { } target && target != timer.AssignmentId)
        {
            if (await AssignmentRefusal(target, db, me) is { } refusal)
            {
                return refusal;
            }
            timer.AssignmentId = target;
        }
        if (
            (request.StartedAt != null || request.AssignmentId != null)
            && await Closed(await PlaceOf(timer.AssignmentId, db), timer.StartedAt, db) is
            { } closed
        )
        {
            return closed;
        }
        timer.Label = request.Label?.Trim() ?? timer.Label;
        timer.Note = request.Note?.Trim() ?? timer.Note;
        await db.SaveChangesAsync();
        await transaction.CommitAsync();
        return Results.Ok(await Dto(db, me));
    }

    // Stop replaces the timer with an entry, in one transaction, so hours are never lost or
    // doubled. Two machines may stop at the same moment: the second waits for the lock, finds no
    // timer and gets 404.
    //
    // The assignment is not checked again. The timer was allowed when it started, and refusing it
    // here would throw away hours already worked.
    private static async Task<IResult> Stop(StopTimer? request, MakronDb db, CurrentUser me)
    {
        await using var transaction = await db.Database.BeginTransactionAsync();
        if (await Locked(db, me) is not { } timer)
        {
            return Results.NotFound();
        }

        var now = DateTimeOffset.UtcNow;
        var stoppedAt = request?.StoppedAt ?? now;
        if (stoppedAt < timer.StartedAt || stoppedAt > now + ClockSkew)
        {
            return Answers.Invalid("stoppedAt", "The stop is after the start and not in the future");
        }
        if (stoppedAt - timer.StartedAt > MaxRun)
        {
            return Answers.Conflict(
                "The timer has run for more than 24 hours. Give the time it should have stopped"
            );
        }

        var place = await PlaceOf(timer.AssignmentId, db);
        var start = WholeMinute(timer.StartedAt);
        var end = WholeMinute(stoppedAt);
        // Real elapsed time, so a clock change in the night does not add or remove an hour.
        var minutes = (int)(end - start).TotalMinutes;
        var localStart = LocalTime.In(start, place.TimeZone);
        // The entry belongs to the day it started, also when it ends the next morning.
        var date = DateOnly.FromDateTime(localStart);

        Entry? entry = null;
        if (minutes > 0)
        {
            // The timer keeps running, so the hours are not lost.
            if (await Closed(place, start, db) is { } closed)
            {
                return closed;
            }
            entry = new Entry
            {
                AssignmentId = timer.AssignmentId,
                MembershipId = place.MembershipId,
                EntryDate = date,
                Minutes = minutes,
                StartTime = TimeOnly.FromDateTime(localStart),
                EndTime = TimeOnly.FromDateTime(LocalTime.In(end, place.TimeZone)),
                Label = timer.Label,
                Note = timer.Note,
            };
            db.Add(entry);
        }
        db.Remove(timer);
        await db.SaveChangesAsync();
        await transaction.CommitAsync();
        return Results.Ok(new StoppedTimer(entry?.Id, date, minutes));
    }

    private static async Task<IResult> Discard(MakronDb db, CurrentUser me)
    {
        var deleted = await db.RunningTimers.Where(t => t.UserId == me.UserId).ExecuteDeleteAsync();
        return deleted == 0 ? Results.NotFound() : Results.NoContent();
    }

    // The caller's timer, held until the transaction ends.
    private static Task<RunningTimer?> Locked(MakronDb db, CurrentUser me) =>
        db
            .RunningTimers.FromSql(
                $"SELECT * FROM running_timers WHERE user_id = {me.UserId} FOR UPDATE"
            )
            .SingleOrDefaultAsync();

    // Where the timer's hours go. The query filter is off, because that may be another company than
    // the chosen one.
    private static Task<Place> PlaceOf(Guid assignmentId, MakronDb db) =>
        db
            .Assignments.IgnoreQueryFilters()
            .Where(a => a.Id == assignmentId)
            .Join(
                db.Companies,
                a => a.CompanyId,
                c => c.Id,
                (a, c) => new Place(a.MembershipId, c.TimeZone)
            )
            .SingleAsync();

    // A timer's hours are always the caller's own, so a submit closes them too.
    private static async Task<IResult?> Closed(Place place, DateTimeOffset startedAt, MakronDb db)
    {
        await db.LockMember(place.MembershipId);
        return await db.Closed(
            place.MembershipId,
            LocalTime.DateOf(startedAt, place.TimeZone),
            owner: true
        );
    }

    private static async Task<IResult?> AssignmentRefusal(Guid id, MakronDb db, CurrentUser me)
    {
        var own = await db.OwnMembershipId(me);
        if (!await db.Assignments.AnyAsync(a => a.Id == id && a.MembershipId == own))
        {
            return Results.NotFound();
        }
        return await db.TakesHours(id)
            ? null
            : Answers.Conflict("This assignment has ended or its project is archived");
    }

    private static Task<TimerDto?> Dto(MakronDb db, CurrentUser me) =>
        db
            .RunningTimers.Where(t => t.UserId == me.UserId)
            .Join(
                db.Assignments.IgnoreQueryFilters(),
                t => t.AssignmentId,
                a => a.Id,
                (t, a) => new { t, a }
            )
            .Join(
                db.Projects.IgnoreQueryFilters(),
                x => x.a.ProjectId,
                p => p.Id,
                (x, p) =>
                    new TimerDto(
                        x.t.AssignmentId,
                        x.a.CompanyId,
                        p.Code,
                        p.Name,
                        x.t.Label,
                        x.t.Note,
                        x.t.StartedAt
                    )
            )
            .SingleOrDefaultAsync();

    // Postgres keeps an instant in UTC. A start slightly in the future is a fast clock: now.
    private static DateTimeOffset? StartOf(DateTimeOffset wanted, DateTimeOffset now)
    {
        if (wanted > now + ClockSkew || now - wanted > MaxRun)
        {
            return null;
        }
        return wanted > now ? now : wanted.ToUniversalTime();
    }

    private static DateTimeOffset WholeMinute(DateTimeOffset time) =>
        new(time.UtcTicks - time.UtcTicks % TimeSpan.TicksPerMinute, TimeSpan.Zero);

    private record Place(Guid MembershipId, string TimeZone);

    private static IResult BadStart() =>
        Answers.Invalid("startedAt", "The start is within the last 24 hours");
}
