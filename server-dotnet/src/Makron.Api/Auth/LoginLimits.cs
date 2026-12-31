using System.Globalization;
using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Threading.RateLimiting;

namespace Makron.Api.Auth;

// How often somebody may try a password. Every attempt counts, also a right one: a count of
// failures only would let a hundred parallel guesses pass before the first one has failed.
//
// The counts live in memory. A restart empties them, and two servers would each count alone.
public sealed class LoginLimits : IDisposable
{
    private readonly PartitionedRateLimiter<string> _perAccount;
    private readonly PartitionedRateLimiter<string> _perAddress;

    public LoginLimits(IConfiguration config)
    {
        var window = TimeSpan.FromMinutes(config.GetValue("LoginLimits:WindowMinutes", 15));
        _perAccount = Limiter(config.GetValue("LoginLimits:PerAccount", 10), window);
        // Higher, because a whole office can share one address.
        _perAddress = Limiter(config.GetValue("LoginLimits:PerAddress", 100), window);
    }

    // Null means go on. The address is checked first, so a blocked address cannot use up the
    // attempts of an account. An email without a login is limited too, or a 429 would tell
    // which emails have one.
    public IResult? Login(HttpContext http, string email) =>
        Take(_perAddress, AddressKey(http.Connection.RemoteIpAddress), http)
        ?? Take(_perAccount, EmailKey(email), http);

    // A guess at the current password from an open session. It has its own count, so somebody
    // who attacks the login cannot stop the owner from changing the password.
    public IResult? PasswordChange(HttpContext http, Guid? userId) =>
        Take(_perAccount, $"user {userId}", http);

    private static IResult? Take(
        PartitionedRateLimiter<string> limiter,
        string key,
        HttpContext http
    )
    {
        using var lease = limiter.AttemptAcquire(key);
        if (lease.IsAcquired)
        {
            return null;
        }
        if (lease.TryGetMetadata(MetadataName.RetryAfter, out var wait))
        {
            http.Response.Headers.RetryAfter = Math.Ceiling(wait.TotalSeconds)
                .ToString(CultureInfo.InvariantCulture);
        }
        return Results.Problem(
            "Too many attempts. Wait a while and try again.",
            statusCode: StatusCodes.Status429TooManyRequests
        );
    }

    // The caller chooses the email's length. A hash keeps the stored key short.
    private static string EmailKey(string email) =>
        "email " + Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(email)));

    // One IPv6 customer gets at least a /64, so the first half is the person and the rest is free
    // to change.
    private static string AddressKey(IPAddress? address)
    {
        if (address is { IsIPv4MappedToIPv6: true })
        {
            address = address.MapToIPv4();
        }
        return address?.AddressFamily == AddressFamily.InterNetworkV6
            ? Convert.ToHexString(address.GetAddressBytes().AsSpan(0, 8))
            : address?.ToString() ?? "unknown";
    }

    private static PartitionedRateLimiter<string> Limiter(int attempts, TimeSpan window) =>
        PartitionedRateLimiter.Create<string, string>(key =>
            RateLimitPartition.GetFixedWindowLimiter(
                key,
                _ => new FixedWindowRateLimiterOptions { PermitLimit = attempts, Window = window }
            )
        );

    public void Dispose()
    {
        _perAccount.Dispose();
        _perAddress.Dispose();
    }
}
