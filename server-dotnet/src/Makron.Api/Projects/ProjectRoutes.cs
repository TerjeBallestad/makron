using Microsoft.EntityFrameworkCore;
using Makron.Api.Auth;
using Makron.Api.Data;

namespace Makron.Api.Projects;

// The query filter keeps every query here to the chosen company, so a project or a client of
// another company is not found.
public static class ProjectRoutes
{
    public static void MapProjects(this WebApplication app)
    {
        app.MapGet("/api/projects", List)
            .RequireAuthorization(p => p.RequireClaim("company"))
            .Produces<List<ProjectDto>>();

        var admin = app.MapGroup("/api/projects").RequireAuthorization(Policies.Admin);
        admin.MapPost("", Create).Produces<ProjectDto>(StatusCodes.Status201Created);
        admin.MapPatch("/{id:guid}", Edit).Produces<ProjectDto>();
        admin.MapPost("/{id:guid}/client", SetClientOf).Produces<ProjectDto>();
    }

    // An employee gets the active projects they are assigned to (DD-032). An admin gets every
    // project, archived ones too.
    private static async Task<IResult> List(MakronDb db, CurrentUser me)
    {
        var own = OwnActive(db, me);
        return Results.Ok(
            await Dtos(
                    me.Role == Role.Admin
                        ? db.Projects
                        : db.Projects.Where(p =>
                            !p.Archived && own.Any(a => a.ProjectId == p.Id)
                        ),
                    db,
                    me
                )
                .ToListAsync()
        );
    }

    private static async Task<IResult> Create(NewProject request, MakronDb db, CurrentUser me)
    {
        if (string.IsNullOrWhiteSpace(request.Code))
        {
            return Answers.Invalid("code", "The code cannot be empty");
        }
        if (string.IsNullOrWhiteSpace(request.Name))
        {
            return Answers.Invalid("name", "The name cannot be empty");
        }
        if (!await ClientExists(db, request.ClientId))
        {
            return Results.NotFound();
        }
        var project = new Project
        {
            CompanyId = me.CompanyId!.Value,
            ClientId = request.ClientId,
            Code = Normalize(request.Code),
            Name = request.Name.Trim(),
        };
        db.Add(project);
        try
        {
            await db.SaveChangesAsync();
        }
        catch (DbUpdateException ex) when (ex.IsUniqueViolation())
        {
            return CodeTaken();
        }
        return Results.Created(
            $"/api/projects/{project.Id}",
            await One(project.Id, db, me)
        );
    }

    private static async Task<IResult> Edit(
        Guid id,
        EditProject request,
        MakronDb db,
        CurrentUser me
    )
    {
        if (request.Code != null && string.IsNullOrWhiteSpace(request.Code))
        {
            return Answers.Invalid("code", "The code cannot be empty");
        }
        if (request.Name != null && string.IsNullOrWhiteSpace(request.Name))
        {
            return Answers.Invalid("name", "The name cannot be empty");
        }
        var project = await db.Projects.SingleOrDefaultAsync(p => p.Id == id);
        if (project == null)
        {
            return Results.NotFound();
        }

        bool unarchive = project.Archived && request.Archived == false;
        project.Code = request.Code == null ? project.Code : Normalize(request.Code);
        project.Name = request.Name?.Trim() ?? project.Name;
        project.Archived = request.Archived ?? project.Archived;

        // A project that comes back must not fail because its old code is taken: it gets the first
        // free number. A code the admin typed is never changed for them.
        bool pickCode = unarchive && request.Code == null;
        var code = project.Code;
        for (var attempt = 1; ; attempt++)
        {
            if (pickCode)
            {
                project.Code = await FirstFreeCode(db, code);
            }
            try
            {
                await db.SaveChangesAsync();
                break;
            }
            catch (DbUpdateException ex) when (ex.IsUniqueViolation())
            {
                // Another request took the picked code between the read and the save. Pick again.
                if (!pickCode || attempt == 5)
                {
                    return CodeTaken();
                }
            }
        }
        return Results.Ok(await One(id, db, me));
    }

    private static async Task<IResult> SetClientOf(
        Guid id,
        SetClient request,
        MakronDb db,
        CurrentUser me
    )
    {
        var project = await db.Projects.SingleOrDefaultAsync(p => p.Id == id);
        if (project == null || !await ClientExists(db, request.ClientId))
        {
            return Results.NotFound();
        }
        project.ClientId = request.ClientId;
        await db.SaveChangesAsync();
        return Results.Ok(await One(id, db, me));
    }

    // The caller's own assignments that have not ended.
    private static IQueryable<Assignment> OwnActive(MakronDb db, CurrentUser me) =>
        db.Assignments.Where(a =>
            a.EndedAt == null
            && db.Memberships.Any(m => m.Id == a.MembershipId && m.UserId == me.UserId)
        );

    private static Task<ProjectDto> One(Guid id, MakronDb db, CurrentUser me) =>
        Dtos(db.Projects.Where(p => p.Id == id), db, me).SingleAsync();

    // Filter the projects before this: EF cannot translate a filter on a finished ProjectDto.
    private static IQueryable<ProjectDto> Dtos(
        IQueryable<Project> projects,
        MakronDb db,
        CurrentUser me
    )
    {
        var own = OwnActive(db, me);
        return projects
            .OrderBy(p => p.Code)
            .Select(p => new ProjectDto(
                p.Id,
                p.Code,
                p.Name,
                p.ClientId,
                db.Clients.Where(c => c.Id == p.ClientId).Select(c => c.Name).FirstOrDefault(),
                p.Archived,
                own.Where(a => a.ProjectId == p.Id).Select(a => (Guid?)a.Id).FirstOrDefault()
            ));
    }

    // ACME, then ACME-2, ACME-3 and so on. Only active projects hold a code.
    private static async Task<string> FirstFreeCode(MakronDb db, string code)
    {
        var taken = await db
            .Projects.Where(p => !p.Archived && p.Code.StartsWith(code))
            .Select(p => p.Code)
            .ToListAsync();
        var free = code;
        for (var n = 2; taken.Contains(free); n++)
        {
            free = $"{code}-{n}";
        }
        return free;
    }

    private static async Task<bool> ClientExists(MakronDb db, Guid? id) =>
        id == null || await db.Clients.AnyAsync(c => c.Id == id);

    private static string Normalize(string code) => code.Trim().ToUpperInvariant();

    private static IResult CodeTaken() =>
        Answers.Conflict("An active project already has this code");
}
