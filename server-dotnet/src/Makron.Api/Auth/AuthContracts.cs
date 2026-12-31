using Makron.Api.Data;

namespace Makron.Api.Auth;

public record LoginRequest(string? Email, string? Password);

public record ChooseCompany(Guid CompanyId);

// CompanyId and Role are null until the person has chosen one of the companies.
public record MeDto(
    Guid Id,
    string Email,
    string Name,
    Guid? CompanyId,
    Role? Role,
    List<CompanyDto> Companies
);

public record CompanyDto(Guid Id, string Name);

public record ChangePassword(string? CurrentPassword, string? NewPassword);
