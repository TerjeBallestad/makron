using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Json;
using Microsoft.AspNetCore.Http.Metadata;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace Makron.Api.Tests;

// Produces<T>() on a route is a claim that the compiler does not check. This reads every good
// answer in every test and fails the request when the route did not publish it.
public class AnswerCheck : IStartupFilter
{
    public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) =>
        app =>
        {
            app.Use(Check);
            next(app);
        };

    private static async Task Check(HttpContext http, RequestDelegate next)
    {
        var real = http.Response.Body;
        using var copy = new MemoryStream();
        http.Response.Body = copy;
        try
        {
            await next(http);
        }
        finally
        {
            http.Response.Body = real;
        }
        if (http.Response.StatusCode < 300 && http.Request.Path.StartsWithSegments("/api"))
        {
            Compare(http, copy.ToArray());
        }
        copy.Position = 0;
        await copy.CopyToAsync(real);
    }

    private static void Compare(HttpContext http, byte[] body)
    {
        var route = $"{http.Request.Method} {http.Request.Path} ({http.Response.StatusCode})";
        var published =
            http.GetEndpoint()
                ?.Metadata.OfType<IProducesResponseTypeMetadata>()
                .LastOrDefault(p => p.StatusCode == http.Response.StatusCode)
            ?? throw new InvalidOperationException($"{route} is not published");
        if (published.Type == null || published.Type == typeof(void))
        {
            if (body.Length > 0)
            {
                throw new InvalidOperationException($"{route} publishes no body but has one");
            }
            return;
        }

        var options = new JsonSerializerOptions(
            http.RequestServices.GetRequiredService<IOptions<JsonOptions>>().Value.SerializerOptions
        )
        {
            UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow,
        };
        try
        {
            // Read as the published type and written again, it must be the same JSON. A field
            // that is missing or extra shows as a difference.
            var again = JsonSerializer.SerializeToElement(
                JsonSerializer.Deserialize(body, published.Type, options),
                published.Type,
                options
            );
            if (JsonElement.DeepEquals(again, JsonDocument.Parse(body).RootElement))
            {
                return;
            }
        }
        catch (JsonException ex)
        {
            throw new InvalidOperationException($"{route} is not a {published.Type}", ex);
        }
        throw new InvalidOperationException($"{route} is not a {published.Type}");
    }
}
