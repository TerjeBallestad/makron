using Microsoft.EntityFrameworkCore;
using Makron.Api.Auth;
using Makron.Api.Data;
using Makron.Api.Entries;

namespace Makron.Api.Segments;

// A person submits and withdraws their own segments. An admin approves and releases anyone's in
// the company. Each step can be repeated without harm: the second one changes nothing.
public static class SegmentRoutes
{
    public static void MapSegments(this WebApplication app)
    {
        var own = app.MapGroup("/api/segments")
            .RequireAuthorization(p => p.RequireClaim("company"));
        own.MapGet("", List).Produces<List<SegmentDto>>();
        own.MapPost("/{start}/submit", Submit).Produces(StatusCodes.Status204NoContent);
        own.MapPost("/{start}/withdraw", Withdraw).Produces(StatusCodes.Status204NoContent);
        own.MapGet("/waiting", Waiting)
            .RequireAuthorization(Policies.Admin)
            .Produces<List<WaitingSegment>>();

        var admin = app.MapGroup("/api/members/{memberId:guid}/segments/{start}")
            .RequireAuthorization(Policies.Admin);
        admin.MapPost("/approve", Approve).Produces(StatusCodes.Status204NoContent);
        admin.MapPost("/release", Release).Produces(StatusCodes.Status204NoContent);
    }

    // Every segment that touches the range, also those without hours.
    private static async Task<IResult> List(
        DateOnly from,
        DateOnly to,
        Guid? memberId,
        MakronDb db,
        CurrentUser me
    )
    {
        if (EntryRoutes.BadRange(from, to) is { } refusal)
        {
            return refusal;
        }
        var own = await db.OwnMembershipId(me);
        var wanted = memberId ?? own;
        if (wanted != own && me.Role != Role.Admin)
        {
            return Results.Forbid();
        }

        var segments = new List<Segment>();
        var last = Segment.Of(to);
        for (var s = Segment.Of(from); s != last; s = Segment.Of(s.End.AddDays(1)))
        {
            segments.Add(s);
        }
        segments.Add(last);

        var first = segments[0].Start;
        var minutes = await db
            .Entries.Where(e =>
                e.MembershipId == wanted && e.EntryDate >= first && e.EntryDate <= last.End
            )
            .GroupBy(e => e.EntryDate)
            .Select(day => new { Date = day.Key, Minutes = day.Sum(e => e.Minutes) })
            .ToListAsync();
        var submitted = await db
            .SegmentSubmits.Where(s => s.MembershipId == wanted && s.SegmentStart >= first)
            .ToDictionaryAsync(s => s.SegmentStart, s => s.SubmittedAt);
        var approved = await db
            .SegmentApprovals.Where(a => a.MembershipId == wanted && a.SegmentStart >= first)
            .ToDictionaryAsync(a => a.SegmentStart, a => a.ApprovedAt);
        return Results.Ok(
            segments.Select(s => new SegmentDto(
                s.Start,
                s.End,
                minutes.Where(d => d.Date >= s.Start && d.Date <= s.End).Sum(d => d.Minutes),
                submitted.TryGetValue(s.Start, out var at) ? at : null,
                approved.TryGetValue(s.Start, out var done) ? done : null
            ))
        );
    }

    // What the admins have left to approve, the longest waiting first.
    private static async Task<IResult> Waiting(MakronDb db)
    {
        var rows = await (
            from s in db.SegmentSubmits
            where
                !db.SegmentApprovals.Any(a =>
                    a.MembershipId == s.MembershipId && a.SegmentStart == s.SegmentStart
                )
            join m in db.Memberships on s.MembershipId equals m.Id
            join u in db.Users on m.UserId equals u.Id
            orderby s.SubmittedAt
            select new { s.MembershipId, u.Name, s.SegmentStart, s.SubmittedAt }
        ).ToListAsync();
        return Results.Ok(
            rows.Select(r => new WaitingSegment(
                r.MembershipId,
                r.Name,
                r.SegmentStart,
                Segment.Of(r.SegmentStart).End,
                r.SubmittedAt
            ))
        );
    }

    private static async Task<IResult> Submit(DateOnly start, MakronDb db, CurrentUser me)
    {
        if (Segment.StartingOn(start) is not { } segment)
        {
            return NoSegment();
        }
        await using var transaction = await db.Database.BeginTransactionAsync();
        var own = await db.OwnMembershipId(me);
        await db.LockMember(own);

        if (await db.SegmentSubmits.AnyAsync(s => s.MembershipId == own && s.SegmentStart == start))
        {
            return Results.NoContent();
        }
        // "My hours are complete" is not true yet, and the timer could not be stopped afterwards.
        if (await TimerRunsIn(segment, own, db, me))
        {
            return Answers.Conflict("A timer is running in this week. Stop it first");
        }
        db.Add(
            new SegmentSubmit
            {
                MembershipId = own,
                SegmentStart = start,
                SubmittedAt = DateTimeOffset.UtcNow,
            }
        );
        await db.SaveChangesAsync();
        await transaction.CommitAsync();
        return Results.NoContent();
    }

    private static async Task<IResult> Withdraw(DateOnly start, MakronDb db, CurrentUser me)
    {
        if (Segment.StartingOn(start) == null)
        {
            return NoSegment();
        }
        await using var transaction = await db.Database.BeginTransactionAsync();
        var own = await db.OwnMembershipId(me);
        await db.LockMember(own);

        if (
            await db.SegmentApprovals.AnyAsync(a =>
                a.MembershipId == own && a.SegmentStart == start
            )
        )
        {
            return Answers.Conflict("These hours are approved. An admin must release them first");
        }
        await db
            .SegmentSubmits.Where(s => s.MembershipId == own && s.SegmentStart == start)
            .ExecuteDeleteAsync();
        await transaction.CommitAsync();
        return Results.NoContent();
    }

    // Locks the segment and freezes the rate and amount of each entry, in one transaction (DD-029).
    private static async Task<IResult> Approve(
        Guid memberId,
        DateOnly start,
        MakronDb db,
        CurrentUser me
    )
    {
        if (Segment.StartingOn(start) is not { } segment)
        {
            return NoSegment();
        }
        await using var transaction = await db.Database.BeginTransactionAsync();
        await db.LockMember(memberId);

        // Memberships have no query filter, so the company is checked here.
        var member = await db.Memberships.SingleOrDefaultAsync(m =>
            m.Id == memberId && m.CompanyId == me.CompanyId
        );
        if (member == null)
        {
            return Results.NotFound();
        }
        if (
            await db.SegmentApprovals.AnyAsync(a =>
                a.MembershipId == memberId && a.SegmentStart == start
            )
        )
        {
            return Results.NoContent();
        }
        // A deactivated person cannot log in to submit their last weeks.
        if (
            member.DeactivatedAt == null
            && !await db.SegmentSubmits.AnyAsync(s =>
                s.MembershipId == memberId && s.SegmentStart == start
            )
        )
        {
            return Answers.Conflict("These hours are not submitted");
        }

        var priced = await db.Priced(InSegment(db, memberId, segment)).ToListAsync();
        // Freezing this would bill hours at zero without anyone noticing.
        if (priced.Any(p => p.Billable && p.Rate == null))
        {
            return Answers.Conflict("Some billable hours have no rate on their date");
        }
        foreach (var p in priced)
        {
            p.Entry.FrozenRate = p.Rate;
            p.Entry.FrozenAmount = p.Amount;
        }
        db.Add(
            new SegmentApproval
            {
                MembershipId = memberId,
                SegmentStart = start,
                ApprovedBy = await db.OwnMembershipId(me),
                ApprovedAt = DateTimeOffset.UtcNow,
            }
        );
        await db.SaveChangesAsync();
        await transaction.CommitAsync();
        return Results.NoContent();
    }

    // The segment is submitted again, not open: the admin can correct it, or the person withdraws.
    private static async Task<IResult> Release(
        Guid memberId,
        DateOnly start,
        MakronDb db,
        CurrentUser me
    )
    {
        if (Segment.StartingOn(start) is not { } segment)
        {
            return NoSegment();
        }
        await using var transaction = await db.Database.BeginTransactionAsync();
        await db.LockMember(memberId);

        if (!await db.Memberships.AnyAsync(m => m.Id == memberId && m.CompanyId == me.CompanyId))
        {
            return Results.NotFound();
        }
        await db
            .SegmentApprovals.Where(a => a.MembershipId == memberId && a.SegmentStart == start)
            .ExecuteDeleteAsync();
        await InSegment(db, memberId, segment)
            .ExecuteUpdateAsync(s =>
                s.SetProperty(e => e.FrozenRate, (decimal?)null)
                    .SetProperty(e => e.FrozenAmount, (decimal?)null)
            );
        await transaction.CommitAsync();
        return Results.NoContent();
    }

    private static IQueryable<Entry> InSegment(MakronDb db, Guid memberId, Segment segment) =>
        db.Entries.Where(e =>
            e.MembershipId == memberId
            && e.EntryDate >= segment.Start
            && e.EntryDate <= segment.End
        );

    private static async Task<bool> TimerRunsIn(
        Segment segment,
        Guid own,
        MakronDb db,
        CurrentUser me
    )
    {
        var startedAt = await db
            .RunningTimers.Where(t =>
                t.UserId == me.UserId
                && db.Assignments.Any(a => a.Id == t.AssignmentId && a.MembershipId == own)
            )
            .Select(t => (DateTimeOffset?)t.StartedAt)
            .SingleOrDefaultAsync();
        if (startedAt == null)
        {
            return false;
        }
        var zone = await db
            .Companies.Where(c => c.Id == me.CompanyId)
            .Select(c => c.TimeZone)
            .SingleAsync();
        return Segment.Of(LocalTime.DateOf(startedAt.Value, zone)) == segment;
    }

    private static IResult NoSegment() =>
        Answers.Invalid("start", "A segment starts on a Monday or on the first of a month");
}
