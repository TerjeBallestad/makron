namespace Makron.Api.Segments;

// Open: neither time is set. Submitted: the first. Approved: the second.
public record SegmentDto(
    DateOnly Start,
    DateOnly End,
    int Minutes,
    DateTimeOffset? SubmittedAt,
    DateTimeOffset? ApprovedAt
);

public record WaitingSegment(
    Guid MemberId,
    string MemberName,
    DateOnly Start,
    DateOnly End,
    DateTimeOffset SubmittedAt
);
