namespace Makron.Api.Clients;

public record ClientDto(Guid Id, string Name, bool Archived);

public record NewClient(string Name);

// A field that is left out stays as it is.
public record EditClient(string? Name, bool? Archived);
