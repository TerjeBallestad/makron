using System.Text.Json.Serialization;

namespace Makron.Api.Reports;

// One person's hours on one project in the range. Billable minutes and amount are for admins: an
// employee's answer does not have the fields at all (DD-034).
public record ReportRow(
    Guid MemberId,
    string MemberName,
    Guid ProjectId,
    string ProjectCode,
    string ProjectName,
    Guid? ClientId,
    string? ClientName,
    int Entries,
    int Minutes,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? BillableMinutes,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] decimal? Amount
);

// What to invoice a client for one month. The lines and totals are approved hours only, so they
// stay the same until an admin releases a week (DD-038). The month is complete when NotApproved is
// empty.
public record InvoiceBasis(
    Guid ClientId,
    string ClientName,
    DateOnly From,
    DateOnly To,
    int Minutes,
    decimal Amount,
    IEnumerable<InvoiceLine> Lines,
    IEnumerable<NotApproved> NotApproved
);

public record InvoiceLine(
    Guid EntryId,
    DateOnly Date,
    Guid MemberId,
    string MemberName,
    Guid ProjectId,
    string ProjectCode,
    string ProjectName,
    string Label,
    string Note,
    int Minutes,
    decimal Rate,
    decimal Amount
);

// Billable minutes for the client that wait for a submit or an approval.
public record NotApproved(Guid MemberId, string MemberName, int Minutes);
