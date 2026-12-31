using Microsoft.EntityFrameworkCore;
using Makron.Api.Auth;
using Makron.Api.Data;

namespace Makron.Api.Templates;

// A person's own task templates. Nobody else sees them, admins neither.
public static class TemplateRoutes
{
    public static void MapTemplates(this WebApplication app)
    {
        var templates = app.MapGroup("/api/templates")
            .RequireAuthorization(p => p.RequireClaim("company"));
        templates.MapGet("", List).Produces<List<TemplateDto>>();
        templates.MapPost("", Create).Produces<TemplateDto>(StatusCodes.Status201Created);
        templates.MapPut("/{id:guid}", Replace).Produces<TemplateDto>();
        templates.MapDelete("/{id:guid}", Delete).Produces(StatusCodes.Status204NoContent);
    }

    private static async Task<IResult> List(MakronDb db, CurrentUser me)
    {
        var own = await db.OwnMembershipId(me);
        return Results.Ok(
            await db
                .TaskTemplates.Where(t => t.MembershipId == own)
                .OrderBy(t => t.Id)
                .Select(t => new TemplateDto(t.Id, t.Label, t.AssignmentId))
                .ToListAsync()
        );
    }

    private static async Task<IResult> Create(SaveTemplate request, MakronDb db, CurrentUser me)
    {
        var own = await db.OwnMembershipId(me);
        if (await Refusal(request, db, own) is { } refusal)
        {
            return refusal;
        }
        var template = new TaskTemplate
        {
            MembershipId = own,
            Label = request.Label!.Trim(),
            AssignmentId = request.AssignmentId,
        };
        db.Add(template);
        await db.SaveChangesAsync();
        return Results.Created(
            $"/api/templates/{template.Id}",
            new TemplateDto(template.Id, template.Label, template.AssignmentId)
        );
    }

    private static async Task<IResult> Replace(
        Guid id,
        SaveTemplate request,
        MakronDb db,
        CurrentUser me
    )
    {
        var own = await db.OwnMembershipId(me);
        var template = await db.TaskTemplates.SingleOrDefaultAsync(t =>
            t.Id == id && t.MembershipId == own
        );
        if (template == null)
        {
            return Results.NotFound();
        }
        if (await Refusal(request, db, own) is { } refusal)
        {
            return refusal;
        }
        template.Label = request.Label!.Trim();
        template.AssignmentId = request.AssignmentId;
        await db.SaveChangesAsync();
        return Results.Ok(new TemplateDto(template.Id, template.Label, template.AssignmentId));
    }

    private static async Task<IResult> Delete(Guid id, MakronDb db, CurrentUser me)
    {
        var own = await db.OwnMembershipId(me);
        var deleted = await db
            .TaskTemplates.Where(t => t.Id == id && t.MembershipId == own)
            .ExecuteDeleteAsync();
        return deleted == 0 ? Results.NotFound() : Results.NoContent();
    }

    private static async Task<IResult?> Refusal(SaveTemplate request, MakronDb db, Guid own)
    {
        if (string.IsNullOrWhiteSpace(request.Label))
        {
            return Answers.Invalid("label", "The label cannot be empty");
        }
        bool found =
            request.AssignmentId == null
            || await db.Assignments.AnyAsync(a =>
                a.Id == request.AssignmentId && a.MembershipId == own
            );
        return found ? null : Results.NotFound();
    }
}
