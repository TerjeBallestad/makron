using Makron.Api.Data;

namespace Makron.Api.Members;

// Id is the membership's id, not the user's: the person's job in this company.
public record MemberDto(
    Guid Id,
    string Email,
    string Name,
    Role Role,
    DateTimeOffset? DeactivatedAt
);

// Name and Password are for a new login. A person who has one already keeps their own.
public record NewMember(string? Email, string? Name, string? Password, Role? Role);

public record ChangeRole(Role? Role);

public record SetPassword(string? Password);
