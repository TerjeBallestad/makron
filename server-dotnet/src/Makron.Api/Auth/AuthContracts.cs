using Makron.Api.Data;

namespace Makron.Api.Auth;

public record LoginRequest(string? Email, string? Password);

public record ChooseCompany(Guid CompanyId);

public record MeDto(Guid Id, string Email, string Name, Guid? CompanyId, Role? Role);

public record ChangePassword(string? CurrentPassword, string? NewPassword);
