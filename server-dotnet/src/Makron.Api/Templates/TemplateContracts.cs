namespace Makron.Api.Templates;

public record TemplateDto(Guid Id, string Label, Guid? AssignmentId);

// AssignmentId is null for a template with no project yet.
public record SaveTemplate(string? Label, Guid? AssignmentId);
