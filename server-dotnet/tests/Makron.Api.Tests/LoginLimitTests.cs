using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Makron.Api.Data;

namespace Makron.Api.Tests;

// Each test starts its own server, because the counts live in the server's memory.
public class LoginLimitTests(MakronFactory factory) : IClassFixture<MakronFactory>
{
    private const string Ada = "ada@turtle.test";
    private const string Bob = "bob@other.test";
    private const string Wrong = "not the password";

    private readonly CountingHasher _hasher = new();

    private WebApplicationFactory<Program> Server(
        int perAccount = 100,
        int perAddress = 100,
        int proxies = 0
    ) =>
        factory.WithWebHostBuilder(b =>
        {
            b.UseSetting("LoginLimits:PerAccount", perAccount.ToString());
            b.UseSetting("LoginLimits:PerAddress", perAddress.ToString());
            b.UseSetting("Proxies", proxies.ToString());
            b.ConfigureTestServices(s => s.AddSingleton<PasswordHasher<User>>(_hasher));
        });

    private static Task<HttpResponseMessage> Login(
        HttpClient http,
        string? email,
        string? password,
        string? from = null
    )
    {
        var request = new HttpRequestMessage(HttpMethod.Post, "/api/login")
        {
            Content = JsonContent.Create(new { email, password }),
        };
        if (from != null)
        {
            request.Headers.Add("X-Forwarded-For", from);
        }
        return http.SendAsync(request);
    }

    private static async Task<HttpStatusCode> Status(Task<HttpResponseMessage> response) =>
        (await response).StatusCode;

    [Fact]
    public async Task Too_many_guesses_block_the_right_password_too()
    {
        using var server = Server(perAccount: 3);
        var http = server.CreateClient();
        for (int i = 0; i < 3; i++)
        {
            Assert.Equal(HttpStatusCode.Unauthorized, await Status(Login(http, Ada, Wrong)));
        }

        var blocked = await Login(http, Ada, MakronFactory.Password);
        Assert.Equal(HttpStatusCode.TooManyRequests, blocked.StatusCode);
        Assert.InRange(blocked.Headers.RetryAfter!.Delta!.Value.TotalSeconds, 1, 15 * 60);
        // Refused before the slow password check, and one spelling does not escape the count.
        Assert.Equal(3, _hasher.Checks);
        Assert.Equal(
            HttpStatusCode.TooManyRequests,
            await Status(Login(http, " ADA@turtle.test ", MakronFactory.Password))
        );
        // Another person can still log in.
        Assert.Equal(HttpStatusCode.OK, await Status(Login(http, Bob, MakronFactory.Password)));
    }

    [Fact]
    public async Task Parallel_guesses_cannot_pass_the_limit()
    {
        using var server = Server(perAccount: 3);
        var http = server.CreateClient();
        var answers = await Task.WhenAll(
            Enumerable.Range(0, 20).Select(_ => Status(Login(http, Ada, Wrong)))
        );
        Assert.Equal(3, answers.Count(s => s == HttpStatusCode.Unauthorized));
        Assert.Equal(17, answers.Count(s => s == HttpStatusCode.TooManyRequests));
    }

    [Fact]
    public async Task An_unknown_email_gets_the_same_answers_and_the_same_work()
    {
        using var server = Server(perAccount: 1);
        var http = server.CreateClient();
        Assert.Equal(
            HttpStatusCode.Unauthorized,
            await Status(Login(http, "nobody@turtle.test", Wrong))
        );
        Assert.Equal(1, _hasher.Checks);
        Assert.Equal(
            HttpStatusCode.TooManyRequests,
            await Status(Login(http, "nobody@turtle.test", Wrong))
        );
    }

    [Fact]
    public async Task One_address_cannot_try_one_password_on_many_people()
    {
        using var server = Server(perAccount: 1, perAddress: 2, proxies: 1);
        var http = server.CreateClient();
        await Login(http, "one@turtle.test", Wrong, "203.0.113.7");
        await Login(http, "two@turtle.test", Wrong, "203.0.113.7");

        Assert.Equal(
            HttpStatusCode.TooManyRequests,
            await Status(Login(http, Ada, MakronFactory.Password, "203.0.113.7"))
        );
        // The blocked address did not use Ada's one attempt, and her own address is free.
        Assert.Equal(
            HttpStatusCode.OK,
            await Status(Login(http, Ada, MakronFactory.Password, "203.0.113.8"))
        );
    }

    [Theory]
    // The same customer: the second half of an IPv6 address is theirs to change.
    [InlineData("2001:db8:1:2::1", "2001:db8:1:2:ffff::9", HttpStatusCode.TooManyRequests)]
    [InlineData("2001:db8:1:2::1", "2001:db8:1:3::1", HttpStatusCode.Unauthorized)]
    // One IPv4 address in both of its spellings, and two different ones.
    [InlineData("203.0.113.7", "::ffff:203.0.113.7", HttpStatusCode.TooManyRequests)]
    [InlineData("::ffff:203.0.113.7", "::ffff:203.0.113.8", HttpStatusCode.Unauthorized)]
    // A caller can write the header too. Only the last address, from the proxy, counts.
    [InlineData("1.1.1.1, 203.0.113.7", "2.2.2.2, 203.0.113.7", HttpStatusCode.TooManyRequests)]
    public async Task What_counts_as_one_address(string first, string second, HttpStatusCode answer)
    {
        using var server = Server(perAddress: 1, proxies: 1);
        var http = server.CreateClient();
        await Login(http, "one@turtle.test", Wrong, first);
        Assert.Equal(answer, await Status(Login(http, "two@turtle.test", Wrong, second)));
    }

    [Theory]
    // The visitor, then the first proxy as the second one saw it.
    [InlineData("203.0.113.7, 10.0.0.1", "203.0.113.8, 10.0.0.1", HttpStatusCode.Unauthorized)]
    [InlineData("203.0.113.7, 10.0.0.1", "203.0.113.7, 10.0.0.2", HttpStatusCode.TooManyRequests)]
    [InlineData(
        "1.1.1.1, 203.0.113.7, 10.0.0.1",
        "2.2.2.2, 203.0.113.7, 10.0.0.1",
        HttpStatusCode.TooManyRequests
    )]
    public async Task Behind_two_proxies(string first, string second, HttpStatusCode answer)
    {
        using var server = Server(perAddress: 1, proxies: 2);
        var http = server.CreateClient();
        await Login(http, "one@turtle.test", Wrong, first);
        Assert.Equal(answer, await Status(Login(http, "two@turtle.test", Wrong, second)));
    }

    [Theory]
    [InlineData(1, true)]
    // Without a proxy, anybody can write the header.
    [InlineData(0, false)]
    public async Task The_cookie_is_for_https_only_when_the_proxy_got_https(int proxies, bool secure)
    {
        using var server = Server(proxies: proxies);
        var request = new HttpRequestMessage(HttpMethod.Post, "/api/login")
        {
            Content = JsonContent.Create(new { email = Ada, password = MakronFactory.Password }),
            Headers = { { "X-Forwarded-Proto", "https" } },
        };
        var res = await server.CreateClient().SendAsync(request);
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        Assert.Equal(secure, res.Headers.GetValues("Set-Cookie").Single().Contains("; secure"));
    }

    [Fact]
    public async Task Without_a_proxy_the_header_does_not_choose_the_address()
    {
        using var server = Server(perAddress: 1);
        var http = server.CreateClient();
        await Login(http, "one@turtle.test", Wrong, "203.0.113.7");
        Assert.Equal(
            HttpStatusCode.TooManyRequests,
            await Status(Login(http, "two@turtle.test", Wrong, "203.0.113.8"))
        );
    }

    [Fact]
    public async Task The_current_password_cannot_be_guessed_from_an_open_session()
    {
        using var server = Server(perAccount: 2);
        var bob = server.CreateClient();
        Assert.Equal(HttpStatusCode.OK, await Status(Login(bob, Bob, MakronFactory.Password)));
        // Somebody else uses up Bob's logins. His password change has its own count.
        await Login(server.CreateClient(), Bob, Wrong);
        Assert.Equal(HttpStatusCode.TooManyRequests, await Status(Login(bob, Bob, Wrong)));

        Task<HttpResponseMessage> Change(string current, string next) =>
            bob.PostAsJsonAsync(
                "/api/me/password",
                new { currentPassword = current, newPassword = next }
            );
        // A new password that is too short is no guess and does not count.
        Assert.Equal(HttpStatusCode.BadRequest, await Status(Change(Wrong, "short")));
        Assert.Equal(HttpStatusCode.Forbidden, await Status(Change(Wrong, "a new password")));
        Assert.Equal(HttpStatusCode.Forbidden, await Status(Change(Wrong, "a new password")));
        Assert.Equal(
            HttpStatusCode.TooManyRequests,
            await Status(Change(MakronFactory.Password, "a new password"))
        );
    }

    [Fact]
    public async Task A_login_without_email_or_password_is_refused()
    {
        using var server = Server();
        var http = server.CreateClient();
        Assert.Equal(HttpStatusCode.Unauthorized, await Status(Login(http, Ada, null)));
        Assert.Equal(HttpStatusCode.Unauthorized, await Status(Login(http, null, null)));
    }

    private class CountingHasher : PasswordHasher<User>
    {
        private int _checks;
        public int Checks => _checks;

        public override PasswordVerificationResult VerifyHashedPassword(
            User user,
            string hashedPassword,
            string providedPassword
        )
        {
            Interlocked.Increment(ref _checks);
            return base.VerifyHashedPassword(user, hashedPassword, providedPassword);
        }
    }
}
