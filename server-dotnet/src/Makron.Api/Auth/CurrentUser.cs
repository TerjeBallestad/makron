using System.Security.Claims;
using Makron.Api.Data;

namespace Makron.Api.Auth;

public class CurrentUser(IHttpContextAccessor http)
{
    public Guid? UserId { get; } = Read(http, ClaimTypes.NameIdentifier);
    public Guid? CompanyId { get; } = Read(http, "company");
    public Guid? Stamp { get; } = Read(http, "stamp");

    public Role? Role { get; } =
        Enum.TryParse<Role>(http.HttpContext?.User.FindFirstValue(ClaimTypes.Role), out var role)
            ? role
            : null;

    private static Guid? Read(IHttpContextAccessor http, string type) =>
        Guid.TryParse(http.HttpContext?.User.FindFirstValue(type), out var id) ? id : null;
}
