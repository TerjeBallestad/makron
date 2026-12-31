using Microsoft.EntityFrameworkCore;
using Makron.Api.Auth;
using Makron.Api.Data;

namespace Makron.Api.Clients;

public static class ClientRoutes
{
    public static void MapClients(this WebApplication app)
    {
        app.MapGet("/api/clients", List)
            .RequireAuthorization(p => p.RequireClaim("company"))
            .Produces<List<ClientDto>>();
        app.MapPost("/api/clients", Create)
            .RequireAuthorization(Policies.Admin)
            .Produces<ClientDto>(StatusCodes.Status201Created);
        app.MapPatch("/api/clients/{id:guid}", Edit)
            .RequireAuthorization(Policies.Admin)
            .Produces<ClientDto>();
    }

    // An admin also gets the archived clients, to bring one back.
    private static async Task<IResult> List(MakronDb db, CurrentUser me)
    {
        bool admin = me.Role == Role.Admin;
        return Results.Ok(
            await db
                .Clients.Where(c => admin || !c.Archived)
                .OrderBy(c => c.Name)
                .Select(c => new ClientDto(c.Id, c.Name, c.Archived))
                .ToListAsync()
        );
    }

    private static async Task<IResult> Create(NewClient request, MakronDb db, CurrentUser me)
    {
        if (string.IsNullOrWhiteSpace(request.Name))
        {
            return Answers.Invalid("name", "The name cannot be empty");
        }
        var client = new Client { Name = request.Name.Trim(), CompanyId = me.CompanyId!.Value };
        db.Add(client);
        return await Save(db, client, created: true);
    }

    private static async Task<IResult> Edit(Guid id, EditClient request, MakronDb db)
    {
        if (request.Name != null && string.IsNullOrWhiteSpace(request.Name))
        {
            return Answers.Invalid("name", "The name cannot be empty");
        }
        var client = await db.Clients.SingleOrDefaultAsync(c => c.Id == id);
        if (client == null)
        {
            return Results.NotFound();
        }
        client.Name = request.Name?.Trim() ?? client.Name;
        client.Archived = request.Archived ?? client.Archived;
        return await Save(db, client, created: false);
    }

    private static async Task<IResult> Save(MakronDb db, Client client, bool created)
    {
        try
        {
            await db.SaveChangesAsync();
        }
        catch (DbUpdateException ex) when (ex.IsUniqueViolation())
        {
            return Answers.Conflict("An active client already has this name");
        }
        var dto = new ClientDto(client.Id, client.Name, client.Archived);
        return created ? Results.Created($"/api/clients/{client.Id}", dto) : Results.Ok(dto);
    }
}
