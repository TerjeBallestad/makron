using System.Text.Json.Serialization;

namespace Makron.Api.Entries;

// The project's code and name come along, because the project list hides ended and archived work.
// Billable, rate and amount are for admins: an employee's answer does not have the fields at all
// (DD-034). An admin's answer leaves the rate out when there is none.
public record EntryDto(
    Guid Id,
    Guid MemberId,
    Guid AssignmentId,
    Guid ProjectId,
    string ProjectCode,
    string ProjectName,
    DateOnly Date,
    int Minutes,
    TimeOnly? Start,
    TimeOnly? End,
    string Label,
    string Note,
    bool EditedByAdmin,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] bool? Billable,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] decimal? Rate,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] decimal? Amount
);

// The time is minutes, or start and end. The assignment says who the hours belong to.
public record NewEntry(
    Guid AssignmentId,
    DateOnly? Date,
    int? Minutes,
    TimeOnly? Start,
    TimeOnly? End,
    string? Label,
    string? Note,
    bool? Billable
);

// A field that is left out stays as it is. Minutes, start and end are one value: sending any of
// them replaces all three.
public record EditEntry(
    Guid? AssignmentId,
    DateOnly? Date,
    int? Minutes,
    TimeOnly? Start,
    TimeOnly? End,
    string? Label,
    string? Note,
    bool? Billable
);
