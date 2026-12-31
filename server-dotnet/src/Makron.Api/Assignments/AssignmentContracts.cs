namespace Makron.Api.Assignments;

// For admins only: this is the one place that shows a rate (DD-031).
public record AssignmentDto(
    Guid Id,
    Guid MemberId,
    Guid ProjectId,
    DateTimeOffset? EndedAt,
    List<RateDto> Rates
);

public record RateDto(DateOnly ValidFrom, decimal Rate);

public record NewAssignment(Guid MemberId, Guid ProjectId);

public record SetRate(decimal? Rate);
