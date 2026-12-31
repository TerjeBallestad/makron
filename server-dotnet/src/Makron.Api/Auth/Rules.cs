namespace Makron.Api.Auth;

public static class Policies
{
    // An admin of the chosen company. The role is read from the database on each request.
    public const string Admin = "admin";
}

public static class Emails
{
    // One spelling for each address, so Ada@x.no and ada@x.no are the same login.
    public static string Normalize(string? email) => (email ?? "").Trim().ToLowerInvariant();
}

public static class Passwords
{
    public const int MinLength = 8;

    public static bool LongEnough(string? password) => password?.Length >= MinLength;

    public static IResult TooShort(string field) =>
        Results.ValidationProblem(
            new Dictionary<string, string[]>
            {
                [field] = [$"The password needs at least {MinLength} characters"],
            }
        );
}
