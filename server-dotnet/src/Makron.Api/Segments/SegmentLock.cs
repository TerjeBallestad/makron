using Microsoft.EntityFrameworkCore;
using Makron.Api.Data;

namespace Makron.Api.Segments;

// Which hours may still change.
public static class SegmentLock
{
    // Everything that changes a person's hours or a segment's state takes this lock first, inside a
    // transaction. Without it, an edit could check that a segment is open, wait while an approval
    // freezes the segment, and then still save: approved hours with a wrong amount.
    //
    // NO KEY, because an approval also points at the admin's own membership. Two admins who approve
    // each other at the same moment would block each other for ever on a plain FOR UPDATE.
    public static Task LockMember(this MakronDb db, Guid membershipId) =>
        db.Database.ExecuteSqlAsync(
            $"SELECT 1 FROM memberships WHERE id = {membershipId} FOR NO KEY UPDATE"
        );

    // Why hours on this date cannot change, or null when they can. An approval closes the segment
    // for everybody. A submit closes it for its owner only, so an admin can still correct it.
    //
    // It ignores the query filters, because a timer may stop while another company is chosen. The
    // caller has already checked that this membership is one they may touch.
    public static async Task<IResult?> Closed(
        this MakronDb db,
        Guid membershipId,
        DateOnly date,
        bool owner
    )
    {
        var start = Segment.Of(date).Start;
        if (
            await db
                .SegmentApprovals.IgnoreQueryFilters()
                .AnyAsync(a => a.MembershipId == membershipId && a.SegmentStart == start)
        )
        {
            return Answers.Conflict("These hours are approved. An admin must release them first");
        }
        return
            owner
            && await db
                .SegmentSubmits.IgnoreQueryFilters()
                .AnyAsync(s => s.MembershipId == membershipId && s.SegmentStart == start)
            ? Answers.Conflict("These hours are submitted. Withdraw them first")
            : null;
    }
}
