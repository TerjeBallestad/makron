using System.Net;
using System.Runtime.CompilerServices;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http.Metadata;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;

namespace Makron.Api.Tests;

// The client's types are generated from openapi.json (DD-043). AnswerCheck covers the other half:
// that each route really answers what it publishes.
public class ContractTests(MakronFactory factory) : IClassFixture<MakronFactory>
{
    [Fact]
    public async Task The_committed_contract_is_what_the_server_publishes()
    {
        var published = await factory.CreateClient().GetStringAsync("/openapi/v1.json");
        published = published.ReplaceLineEndings("\n").TrimEnd() + "\n";
        var path = Path.GetFullPath(Path.Combine(Here(), "../../openapi.json"));
        if (Environment.GetEnvironmentVariable("UPDATE_CONTRACT") == "1")
        {
            await File.WriteAllTextAsync(path, published);
        }
        Assert.True(
            await File.ReadAllTextAsync(path) == published,
            "openapi.json is out of date. Run UPDATE_CONTRACT=1 dotnet test in server-dotnet, then npm run api-types"
        );
    }

    [Fact]
    public void Every_route_says_what_it_answers()
    {
        var silent = factory
            .Services.GetRequiredService<EndpointDataSource>()
            .Endpoints.OfType<RouteEndpoint>()
            .Where(e => e.RoutePattern.RawText!.TrimStart('/').StartsWith("api/"))
            .Where(e =>
                !e.Metadata.OfType<IProducesResponseTypeMetadata>().Any(p => p.StatusCode < 300)
            )
            .Select(e => e.DisplayName);
        Assert.Empty(silent);
    }

    [Fact]
    public async Task A_production_server_does_not_publish_the_contract()
    {
        using var production = factory.WithWebHostBuilder(b => b.UseEnvironment("Production"));
        var res = await production.CreateClient().GetAsync("/openapi/v1.json");
        Assert.Equal(HttpStatusCode.NotFound, res.StatusCode);
    }

    // Otherwise the published type of every number is "number or text".
    [Fact]
    public async Task A_number_is_only_a_number()
    {
        var minutes = (await Schema("EntryDto")).GetProperty("properties").GetProperty("minutes");
        Assert.Equal("integer", minutes.GetProperty("type").GetString());
    }

    [Fact]
    public async Task A_field_that_a_request_may_leave_out_is_optional()
    {
        Assert.Empty(Required(await Schema("EditEntry")));
        Assert.Equal(["assignmentId"], Required(await Schema("NewEntry")));
    }

    // An employee's answer does not have the money fields at all (DD-034).
    [Fact]
    public async Task A_field_that_an_answer_may_leave_out_is_optional()
    {
        var required = Required(await Schema("EntryDto"));
        Assert.DoesNotContain("billable", required);
        Assert.DoesNotContain("rate", required);
        Assert.DoesNotContain("amount", required);
        // Always there, but null for hours logged as a duration.
        Assert.Contains("start", required);
    }

    [Fact]
    public async Task A_role_is_never_null_by_itself()
    {
        var roles = (await Schema("Role")).GetProperty("enum").EnumerateArray();
        Assert.Equal(["employee", "admin"], roles.Select(r => r.GetString()));
    }

    private async Task<JsonElement> Schema(string name)
    {
        var json = await factory.CreateClient().GetStringAsync("/openapi/v1.json");
        return JsonDocument
            .Parse(json)
            .RootElement.GetProperty("components")
            .GetProperty("schemas")
            .GetProperty(name);
    }

    private static IEnumerable<string?> Required(JsonElement schema) =>
        schema.TryGetProperty("required", out var names)
            ? names.EnumerateArray().Select(n => n.GetString())
            : [];

    private static string Here([CallerFilePath] string file = "") => Path.GetDirectoryName(file)!;
}
