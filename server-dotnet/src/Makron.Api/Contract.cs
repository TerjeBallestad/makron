using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.OpenApi;

namespace Makron.Api;

// The published description of the API. The client's types are generated from it (DD-043), so it
// must also be right about what may be left out, which the generator gets wrong by itself.
public static class Contract
{
    public static void AddContract(this IServiceCollection services) =>
        services.AddOpenApi(o =>
        {
            // An answer that leaves a field out when it is null.
            o.AddSchemaTransformer(
                (schema, context, _) =>
                {
                    foreach (var property in context.JsonTypeInfo.Properties)
                    {
                        var ignore = property
                            .AttributeProvider?.GetCustomAttributes(
                                typeof(JsonIgnoreAttribute),
                                false
                            )
                            .OfType<JsonIgnoreAttribute>()
                            .SingleOrDefault();
                        if (ignore?.Condition == JsonIgnoreCondition.WhenWritingNull)
                        {
                            schema.Required?.Remove(property.Name);
                        }
                    }
                    return Task.CompletedTask;
                }
            );
            o.AddDocumentTransformer(
                (document, _, _) =>
                {
                    document.Info.Title = "Makron";
                    // The address is whatever machine wrote the file.
                    document.Servers = [];
                    foreach (var body in RequestBodies(document))
                    {
                        LeaveOutNulls(body);
                    }
                    foreach (var schema in document.Components?.Schemas?.Values ?? [])
                    {
                        // Where null is allowed, the field says so. The enum must not.
                        if (schema is OpenApiSchema { Enum: { } values } named)
                        {
                            named.Enum = values
                                .Where(v => v?.GetValueKind() == JsonValueKind.String)
                                .ToList();
                        }
                    }
                    return Task.CompletedTask;
                }
            );
        });

    private static IEnumerable<IOpenApiSchema> RequestBodies(OpenApiDocument document) =>
        document
            .Paths.Values.SelectMany(p => p.Operations?.Values.AsEnumerable() ?? [])
            .SelectMany(o => o.RequestBody?.Content?.Values.AsEnumerable() ?? [])
            .Select(c => c.Schema)
            .OfType<IOpenApiSchema>()
            // A body that may be missing altogether is "null or the type".
            .SelectMany(s => s.OneOf is { Count: > 0 } either ? either : [s]);

    // In a request, null and left out mean the same.
    private static void LeaveOutNulls(IOpenApiSchema body)
    {
        foreach (var (name, property) in body.Properties?.AsEnumerable() ?? [])
        {
            if (
                property.Type?.HasFlag(JsonSchemaType.Null) == true
                || property.OneOf?.Any(s => s.Type == JsonSchemaType.Null) == true
            )
            {
                body.Required?.Remove(name);
            }
        }
    }
}
