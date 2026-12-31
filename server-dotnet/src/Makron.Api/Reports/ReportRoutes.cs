using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Makron.Api.Auth;
using Makron.Api.Data;
using Makron.Api.Entries;

namespace Makron.Api.Reports;

// Sums of hours. Ended assignments, archived projects and clients, and deactivated people all
// count, because the work was done.
public static class ReportRoutes
{
    public static void MapReports(this WebApplication app)
    {
        app.MapGet("/api/reports/own", Own)
            .RequireAuthorization(p => p.RequireClaim("company"))
            .Produces<List<ReportRow>>();
        app.MapGet("/api/reports/team", Team)
            .RequireAuthorization(Policies.Admin)
            .Produces<List<ReportRow>>();
        app.MapGet("/api/clients/{id:guid}/invoice-basis", Invoice)
            .RequireAuthorization(Policies.Admin)
            .Produces<InvoiceBasis>();
    }

    private static async Task<IResult> Own(
        DateOnly? from,
        DateOnly? to,
        MakronDb db,
        CurrentUser me
    )
    {
        var own = await db.OwnMembershipId(me);
        return await Report(db.Entries.Where(e => e.MembershipId == own), from, to, db, me);
    }

    private static Task<IResult> Team(
        DateOnly? from,
        DateOnly? to,
        MakronDb db,
        CurrentUser me
    ) => Report(db.Entries, from, to, db, me);

    // A bound that is left out is open. The answer is sums, so a long range stays small.
    private static async Task<IResult> Report(
        IQueryable<Entry> entries,
        DateOnly? from,
        DateOnly? to,
        MakronDb db,
        CurrentUser me
    )
    {
        if (to < from)
        {
            return Answers.Invalid("to", "The range ends before it starts");
        }
        if (from != null)
        {
            entries = entries.Where(e => e.EntryDate >= from);
        }
        if (to != null)
        {
            entries = entries.Where(e => e.EntryDate <= to);
        }

        // Grouped by project, not by assignment: a person who left a project and came back has two
        // assignments on it, and one row here.
        var hours =
            from priced in db.Priced(entries)
            join a in db.Assignments on priced.Entry.AssignmentId equals a.Id
            select new
            {
                a.MembershipId,
                a.ProjectId,
                priced.Entry.Minutes,
                BillableMinutes = priced.Billable ? priced.Entry.Minutes : 0,
                priced.Amount,
            };
        var sums = hours
            .GroupBy(h => new { h.MembershipId, h.ProjectId })
            .Select(g => new
            {
                g.Key.MembershipId,
                g.Key.ProjectId,
                Entries = g.Count(),
                Minutes = g.Sum(h => h.Minutes),
                BillableMinutes = g.Sum(h => h.BillableMinutes),
                Amount = g.Sum(h => h.Amount),
            });
        var rows = await (
            from s in sums
            join m in db.Memberships on s.MembershipId equals m.Id
            join u in db.Users on m.UserId equals u.Id
            join p in db.Projects on s.ProjectId equals p.Id
            join c in db.Clients on p.ClientId equals (Guid?)c.Id into clients
            from c in clients.DefaultIfEmpty()
            orderby u.Name, m.Id, p.Code, p.Id
            select new
            {
                MemberId = m.Id,
                MemberName = u.Name,
                Project = p,
                ClientName = c == null ? null : c.Name,
                s.Entries,
                s.Minutes,
                s.BillableMinutes,
                s.Amount,
            }
        ).ToListAsync();

        bool admin = me.Role == Role.Admin;
        return Results.Ok(
            rows.Select(r => new ReportRow(
                r.MemberId,
                r.MemberName,
                r.Project.Id,
                r.Project.Code,
                r.Project.Name,
                r.Project.ClientId,
                r.ClientName,
                r.Entries,
                r.Minutes,
                admin ? r.BillableMinutes : null,
                admin ? r.Amount : null
            ))
        );
    }

    // The month is yyyy-MM. A segment never crosses a month end, so approved weeks fill a month
    // exactly.
    private static async Task<IResult> Invoice(Guid id, string month, MakronDb db)
    {
        if (
            !DateOnly.TryParseExact(
                month,
                "yyyy-MM",
                CultureInfo.InvariantCulture,
                DateTimeStyles.None,
                out var first
            )
        )
        {
            return Answers.Invalid("month", "Write the month as 2026-03");
        }
        var last = new DateOnly(
            first.Year,
            first.Month,
            DateTime.DaysInMonth(first.Year, first.Month)
        );
        var client = await db.Clients.SingleOrDefaultAsync(c => c.Id == id);
        if (client == null)
        {
            return Results.NotFound();
        }

        // One query for both halves, so an approval meanwhile cannot put hours in both or neither.
        var inMonth = db.Entries.Where(e => e.EntryDate >= first && e.EntryDate <= last);
        var hours = await (
            from priced in db.Priced(inMonth)
            where priced.Billable
            let e = priced.Entry
            join a in db.Assignments on e.AssignmentId equals a.Id
            join p in db.Projects on a.ProjectId equals p.Id
            where p.ClientId == id
            join m in db.Memberships on e.MembershipId equals m.Id
            join u in db.Users on m.UserId equals u.Id
            orderby e.EntryDate, u.Name, m.Id, e.StartTime, e.Id
            select new
            {
                Entry = e,
                Project = p,
                MemberName = u.Name,
            }
        ).ToListAsync();

        var lines = hours
            .Where(h => h.Entry.FrozenAmount != null)
            .Select(h => new InvoiceLine(
                h.Entry.Id,
                h.Entry.EntryDate,
                h.Entry.MembershipId,
                h.MemberName,
                h.Project.Id,
                h.Project.Code,
                h.Project.Name,
                h.Entry.Label,
                h.Entry.Note,
                h.Entry.Minutes,
                h.Entry.FrozenRate!.Value,
                h.Entry.FrozenAmount!.Value
            ))
            .ToList();
        var notApproved = hours
            .Where(h => h.Entry.FrozenAmount == null)
            .GroupBy(h => (h.Entry.MembershipId, h.MemberName))
            .Select(g => new NotApproved(
                g.Key.MembershipId,
                g.Key.MemberName,
                g.Sum(h => h.Entry.Minutes)
            ))
            .OrderBy(n => n.MemberName);
        return Results.Ok(
            new InvoiceBasis(
                client.Id,
                client.Name,
                first,
                last,
                lines.Sum(l => l.Minutes),
                lines.Sum(l => l.Amount),
                lines,
                notApproved
            )
        );
    }
}
