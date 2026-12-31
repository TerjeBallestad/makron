namespace Makron.Api.Timer;

// Timer is null when none runs.
public record CurrentTimer(TimerDto? Timer);

// CompanyId tells the client when the timer runs in another company than the chosen one.
public record TimerDto(
    Guid AssignmentId,
    Guid CompanyId,
    string ProjectCode,
    string ProjectName,
    string Label,
    string Note,
    DateTimeOffset StartedAt
);

// StartedAt is for a timer that should have started earlier. Left out, it starts now.
public record StartTimer(
    Guid AssignmentId,
    string? Label,
    string? Note,
    DateTimeOffset? StartedAt
);

// A field that is left out stays as it is.
public record EditTimer(
    Guid? AssignmentId,
    string? Label,
    string? Note,
    DateTimeOffset? StartedAt
);

// StoppedAt is for a timer that should have stopped earlier. Left out, it stops now.
public record StopTimer(DateTimeOffset? StoppedAt);

// EntryId is null when the timer ran for less than a minute: then there is no entry.
public record StoppedTimer(Guid? EntryId, DateOnly Date, int Minutes);
