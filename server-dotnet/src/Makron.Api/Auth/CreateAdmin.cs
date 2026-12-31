using System.Text;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Makron.Api.Data;

namespace Makron.Api.Auth;

// The first login of a new company. Every other person is added by an admin, and this makes the
// first one. It is a command and not a route, so no open setup page exists for a stranger to
// find first. Whoever can run it can already read the database password.
public static class CreateAdmin
{
    public const string Name = "create-admin";

    private const string Usage =
        "Usage: create-admin --company <name> --email <address> --name <name>\n"
        + "It asks for the password, or reads it as one line from stdin.";

    // Returns the exit code. The password is not an option, because a command line stays in the
    // shell history and every user of the machine can list it.
    public static async Task<int> Run(
        string[] options,
        MakronDb db,
        PasswordHasher<User> hasher,
        Func<string?> readPassword,
        TextWriter output
    )
    {
        var given = new Dictionary<string, string>();
        for (int i = 0; i < options.Length; i += 2)
        {
            if (
                options[i] is not ("--company" or "--email" or "--name")
                || i + 1 == options.Length
                || string.IsNullOrWhiteSpace(options[i + 1])
                || !given.TryAdd(options[i], options[i + 1].Trim())
            )
            {
                return Refuse(output, Usage);
            }
        }
        if (given.Count != 3)
        {
            return Refuse(output, Usage);
        }

        var email = Emails.Normalize(given["--email"]);
        if (!email.Contains('@'))
        {
            return Refuse(output, "The email needs an @");
        }
        var taken = $"{email} already has a login";
        if (await db.Users.AnyAsync(u => u.Email == email))
        {
            return Refuse(output, taken);
        }

        var password = readPassword();
        if (password == null)
        {
            return Refuse(output, "No password, or the two were not the same");
        }
        if (!Passwords.LongEnough(password))
        {
            return Refuse(output, $"The password needs at least {Passwords.MinLength} characters");
        }

        var company = new Company { Name = given["--company"] };
        var user = new User
        {
            Email = email,
            Name = given["--name"],
            PasswordHash = "",
        };
        user.PasswordHash = hasher.HashPassword(user, password);
        db.AddRange(company, user);
        db.Add(
            new Membership
            {
                UserId = user.Id,
                CompanyId = company.Id,
                Role = Role.Admin,
            }
        );
        try
        {
            // One save is one transaction: a failure leaves no company without an admin.
            await db.SaveChangesAsync();
        }
        catch (DbUpdateException ex) when (ex.IsUniqueViolation())
        {
            return Refuse(output, taken);
        }
        output.WriteLine($"Made {company.Name}, with {email} as its admin");
        return 0;
    }

    // At a terminal it asks twice and shows nothing, because a typing mistake would lock out the
    // only admin. Null when there is no password.
    public static string? ReadPassword()
    {
        if (Console.IsInputRedirected)
        {
            return Console.ReadLine();
        }
        var first = Ask("Password: ");
        return Ask("The same password again: ") == first ? first : null;
    }

    private static string Ask(string prompt)
    {
        Console.Error.Write(prompt);
        var typed = new StringBuilder();
        while (Console.ReadKey(intercept: true) is { Key: not ConsoleKey.Enter } key)
        {
            if (key.Key == ConsoleKey.Backspace)
            {
                typed.Length = Math.Max(0, typed.Length - 1);
            }
            else if (!char.IsControl(key.KeyChar))
            {
                typed.Append(key.KeyChar);
            }
        }
        Console.Error.WriteLine();
        return typed.ToString();
    }

    private static int Refuse(TextWriter output, string message)
    {
        output.WriteLine(message);
        return 1;
    }
}
