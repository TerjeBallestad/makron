namespace Makron.Api.Projects;

// AssignmentId is the caller's own active assignment: what they log hours on. It is null when an
// admin sees a project they are not assigned to. There is no rate here (DD-031, DD-034).
public record ProjectDto(
    Guid Id,
    string Code,
    string Name,
    Guid? ClientId,
    string? ClientName,
    bool Archived,
    Guid? AssignmentId
);

// ClientId is null for internal work.
public record NewProject(string? Code, string? Name, Guid? ClientId);

// A field that is left out stays as it is.
public record EditProject(string? Code, string? Name, bool? Archived);

// Its own route, because null means internal work here and not "leave it".
public record SetClient(Guid? ClientId);
