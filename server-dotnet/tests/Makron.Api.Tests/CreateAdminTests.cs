using System.Diagnostics;
using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Makron.Api.Auth;
using Makron.Api.Data;

namespace Makron.Api.Tests;

public class CreateAdminTests(MakronFactory factory) : IClassFixture<MakronFactory>
{
    private static string[] Options(string email, string company = "New AS") =>
        ["--company", company, "--email", email, "--name", "Dina"];

    private async Task<(int Exit, string Error)> Run(
        string[] options,
        Func<string?>? password = null
    )
    {
        var error = new StringWriter();
        var exit = await factory.WithDb(db =>
            CreateAdmin.Run(
                options,
                db,
                new PasswordHasher<User>(),
                password ?? (() => MakronFactory.Password),
                error
            )
        );
        return (exit, error.ToString());
    }

    private Task<int> Companies() => factory.WithDb(db => db.Companies.CountAsync());

    // The real program, started the way the container starts it.
    [Fact]
    public async Task The_command_makes_an_admin_who_can_log_in_and_add_people()
    {
        var start = new ProcessStartInfo("dotnet")
        {
            RedirectStandardInput = true,
            RedirectStandardError = true,
            RedirectStandardOutput = true,
        };
        start.ArgumentList.Add(Path.Combine(AppContext.BaseDirectory, "Makron.Api.dll"));
        start.ArgumentList.Add("create-admin");
        foreach (var option in Options(" Dina@New.test "))
        {
            start.ArgumentList.Add(option);
        }
        foreach (var (name, value) in factory.ProcessSettings)
        {
            start.Environment[name] = value;
        }
        using var process = Process.Start(start)!;
        var output = process.StandardOutput.ReadToEndAsync();
        var error = process.StandardError.ReadToEndAsync();
        await process.StandardInput.WriteLineAsync(MakronFactory.Password);
        // It must end by itself and not go on as a server.
        using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(60));
        try
        {
            await process.WaitForExitAsync(limit.Token);
        }
        catch (OperationCanceledException)
        {
            process.Kill();
            throw;
        }
        Assert.True(process.ExitCode == 0, await error);
        Assert.Contains("Made New AS, with dina@new.test as its admin", await error);
        Assert.DoesNotContain(MakronFactory.Password, await output + await error);

        var dina = await factory.LoginAs("dina@new.test");
        var added = await dina.PostAsJsonAsync(
            "/api/members",
            new
            {
                email = "emil@new.test",
                name = "Emil",
                password = MakronFactory.Password,
                role = "employee",
            }
        );
        Assert.Equal(HttpStatusCode.Created, added.StatusCode);
        // The company is new, so Dina sees nobody from the others.
        var people = await dina.GetFromJsonAsync<List<Person>>("/api/members");
        Assert.Equal(["Dina", "Emil"], people!.Select(p => p.Name));
    }

    [Fact]
    public async Task An_email_with_a_login_is_refused_and_keeps_its_password()
    {
        var before = await Companies();
        var (exit, error) = await Run(
            Options("Ada@turtle.test"),
            () => throw new InvalidOperationException("It asked for a password")
        );
        Assert.Equal(1, exit);
        Assert.Contains("already has a login", error);
        Assert.Equal(before, await Companies());
        await factory.LoginAs("ada@turtle.test");
    }

    [Fact]
    public async Task Two_commands_at_once_make_one_company()
    {
        var before = await Companies();
        // Both have checked the email before either one saves.
        using var both = new Barrier(2);
        string? Together()
        {
            Assert.True(both.SignalAndWait(TimeSpan.FromSeconds(30)));
            return MakronFactory.Password;
        }
        var results = await Task.WhenAll(
            Task.Run(() => Run(Options("twice@new.test"), Together)),
            Task.Run(() => Run(Options("twice@new.test"), Together))
        );
        Assert.Equal([0, 1], results.Select(r => r.Exit).Order());
        Assert.Contains("already has a login", results.Single(r => r.Exit == 1).Error);
        Assert.Equal(before + 1, await Companies());
    }

    [Theory]
    [InlineData("1234567", "at least 8")]
    [InlineData(null, "No password")]
    public async Task A_bad_password_makes_nothing(string? password, string message)
    {
        var before = await Companies();
        var (exit, error) = await Run(Options("weak@new.test"), () => password);
        Assert.Equal(1, exit);
        Assert.Contains(message, error);
        Assert.Equal(before, await Companies());
    }

    [Theory]
    [InlineData("")]
    [InlineData("--company|New AS|--email|x@new.test")]
    [InlineData("--company|New AS|--email|x@new.test|--name")]
    [InlineData("--company|New AS|--email|x@new.test|--name| ")]
    [InlineData("--company|New AS|--email|x@new.test|--email|y@new.test|--name|X")]
    [InlineData("--company|New AS|--email|x@new.test|--name|X|--password|secret password")]
    [InlineData("--company|New AS|--email|no address|--name|X")]
    public async Task Wrong_options_make_nothing(string options)
    {
        var before = await Companies();
        var (exit, error) = await Run(
            options.Split('|', StringSplitOptions.RemoveEmptyEntries),
            () => throw new InvalidOperationException("It asked for a password")
        );
        Assert.Equal(1, exit);
        Assert.NotEmpty(error);
        Assert.Equal(before, await Companies());
    }

    private record Person(string Name);
}
