using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Makron.Api.Auth;

namespace Makron.Api.Data;

public class Company
{
    public Guid Id { get; set; }
    public required string Name { get; set; }

    // An IANA name. Only "today" and the timer use it, never an entry's date (DD-036).
    public string TimeZone { get; set; } = "Europe/Oslo";
}

public class User
{
    public Guid Id { get; set; }
    public required string Email { get; set; }
    public required string Name { get; set; }
    public required string PasswordHash { get; set; }
    public Guid SecurityStamp { get; set; } = Guid.NewGuid();
}

public enum Role
{
    Employee,
    Admin,
}

// One person's job in one company. Deactivated, never deleted (DD-037).
public class Membership
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public Guid CompanyId { get; set; }
    public Role Role { get; set; }
    public DateTimeOffset? DeactivatedAt { get; set; }
}

public class Client
{
    public Guid Id { get; set; }
    public Guid CompanyId { get; set; }
    public required string Name { get; set; }
    public bool Archived { get; set; }
}

public class Project
{
    public Guid Id { get; set; }
    public Guid CompanyId { get; set; }
    public Guid? ClientId { get; set; }
    public required string Code { get; set; }
    public required string Name { get; set; }
    public bool Archived { get; set; }
}

// One person on one project. It has no dates: ending it sets EndedAt and never deletes it (DD-032).
public class Assignment
{
    public Guid Id { get; set; }
    public Guid CompanyId { get; set; }
    public Guid MembershipId { get; set; }
    public Guid ProjectId { get; set; }
    public DateTimeOffset? EndedAt { get; set; }
}

// The only rate (DD-031). A new rate is a new row from a date.
public class AssignmentRate
{
    public Guid Id { get; set; }
    public Guid AssignmentId { get; set; }
    public DateOnly ValidFrom { get; set; }
    public decimal Rate { get; set; }
}

// Hours on one local date (DD-036). Minutes is the fact. Start and end are only there when the
// person logged that way, and an end before the start is the next morning.
public class Entry
{
    public Guid Id { get; set; }
    public Guid AssignmentId { get; set; }
    public Guid MembershipId { get; set; }
    public DateOnly EntryDate { get; set; }
    public int Minutes { get; set; }
    public TimeOnly? StartTime { get; set; }
    public TimeOnly? EndTime { get; set; }
    public string Label { get; set; } = "";
    public string Note { get; set; } = "";

    // Only an admin's exception is stored (DD-034). Null means the default: billable when the
    // assignment has a rate on the date. So a rate that is entered late still counts.
    public bool? Billable { get; set; }
    public bool EditedByAdmin { get; set; }

    // Set by the approval and emptied by a release (DD-029). The amount is set on every approved
    // entry, and it is zero when the entry is not billable. The rate is then null.
    public decimal? FrozenRate { get; set; }
    public decimal? FrozenAmount { get; set; }
}

// "My hours in this segment are complete." A withdraw deletes the row.
public class SegmentSubmit
{
    public Guid MembershipId { get; set; }
    public DateOnly SegmentStart { get; set; }
    public DateTimeOffset SubmittedAt { get; set; }
}

// The lock on a segment (DD-030). A release deletes the row.
public class SegmentApproval
{
    public Guid MembershipId { get; set; }
    public DateOnly SegmentStart { get; set; }
    public Guid ApprovedBy { get; set; }
    public DateTimeOffset ApprovedAt { get; set; }
}

// The one place that stores an exact instant. One for each person, across companies (DD-051).
public class RunningTimer
{
    public Guid UserId { get; set; }
    public Guid AssignmentId { get; set; }
    public string Label { get; set; } = "";
    public string Note { get; set; } = "";
    public DateTimeOffset StartedAt { get; set; }
}

// A person's own shortcut for logging. An entry copies its label and never points back to it.
public class TaskTemplate
{
    public Guid Id { get; set; }
    public Guid MembershipId { get; set; }
    public Guid? AssignmentId { get; set; }
    public required string Label { get; set; }
}

public class MakronDb(DbContextOptions<MakronDb> options, CurrentUser me)
    : DbContext(options),
        IDataProtectionKeyContext
{
    public DbSet<Company> Companies => Set<Company>();
    public DbSet<User> Users => Set<User>();
    public DbSet<Membership> Memberships => Set<Membership>();
    public DbSet<Client> Clients => Set<Client>();
    public DbSet<Project> Projects => Set<Project>();
    public DbSet<Assignment> Assignments => Set<Assignment>();
    public DbSet<AssignmentRate> AssignmentRates => Set<AssignmentRate>();
    public DbSet<Entry> Entries => Set<Entry>();
    public DbSet<SegmentSubmit> SegmentSubmits => Set<SegmentSubmit>();
    public DbSet<SegmentApproval> SegmentApprovals => Set<SegmentApproval>();
    public DbSet<TaskTemplate> TaskTemplates => Set<TaskTemplate>();
    public DbSet<RunningTimer> RunningTimers => Set<RunningTimer>();
    public DbSet<DataProtectionKey> DataProtectionKeys => Set<DataProtectionKey>();

    private readonly Guid? _companyId = me.CompanyId;

    protected override void OnModelCreating(ModelBuilder model)
    {
        model.Entity<User>().HasIndex(u => u.Email).IsUnique();

        model
            .Entity<Membership>()
            .HasOne<User>()
            .WithMany()
            .HasForeignKey(m => m.UserId)
            .OnDelete(DeleteBehavior.Restrict);
        model
            .Entity<Membership>()
            .HasOne<Company>()
            .WithMany()
            .HasForeignKey(m => m.CompanyId)
            .OnDelete(DeleteBehavior.Restrict);
        model.Entity<Membership>().HasIndex(m => new { m.CompanyId, m.UserId }).IsUnique();
        model
            .Entity<Membership>()
            .Property(m => m.Role)
            .HasConversion(r => r.ToString().ToLowerInvariant(), s => Enum.Parse<Role>(s, true));
        model
            .Entity<Membership>()
            .ToTable(t =>
                t.HasCheckConstraint("ck_memberships_role", "role IN ('admin', 'employee')")
            );

        model.Entity<Client>().HasQueryFilter(c => c.CompanyId == _companyId);
        model
            .Entity<Client>()
            .HasOne<Company>()
            .WithMany()
            .HasForeignKey(c => c.CompanyId)
            .OnDelete(DeleteBehavior.Restrict);
        model
            .Entity<Client>()
            .HasIndex(c => new { c.CompanyId, c.Name })
            .IsUnique()
            .HasFilter("NOT archived");

        model.Entity<Project>().HasQueryFilter(p => p.CompanyId == _companyId);
        model
            .Entity<Project>()
            .HasOne<Company>()
            .WithMany()
            .HasForeignKey(p => p.CompanyId)
            .OnDelete(DeleteBehavior.Restrict);
        // A project's client must belong to the project's company. The foreign key covers both
        // columns, so Postgres refuses a client from another company. A null client is not checked.
        model.Entity<Client>().HasAlternateKey(c => new { c.Id, c.CompanyId });
        model
            .Entity<Project>()
            .HasOne<Client>()
            .WithMany()
            .HasForeignKey(p => new { p.ClientId, p.CompanyId })
            .HasPrincipalKey(c => new { c.Id, c.CompanyId })
            .OnDelete(DeleteBehavior.Restrict);
        model
            .Entity<Project>()
            .HasIndex(p => new { p.CompanyId, p.Code })
            .IsUnique()
            .HasFilter("NOT archived");

        // The membership and the project of an assignment are in the assignment's company. Both
        // foreign keys share company_id, so Postgres refuses a membership in one company on a
        // project in another.
        model.Entity<Assignment>().HasQueryFilter(a => a.CompanyId == _companyId);
        model.Entity<Membership>().HasAlternateKey(m => new { m.Id, m.CompanyId });
        model.Entity<Project>().HasAlternateKey(p => new { p.Id, p.CompanyId });
        model
            .Entity<Assignment>()
            .HasOne<Membership>()
            .WithMany()
            .HasForeignKey(a => new { a.MembershipId, a.CompanyId })
            .HasPrincipalKey(m => new { m.Id, m.CompanyId })
            .OnDelete(DeleteBehavior.Restrict);
        model
            .Entity<Assignment>()
            .HasOne<Project>()
            .WithMany()
            .HasForeignKey(a => new { a.ProjectId, a.CompanyId })
            .HasPrincipalKey(p => new { p.Id, p.CompanyId })
            .OnDelete(DeleteBehavior.Restrict);
        // For the entries to come: an entry's membership must match its assignment's, and that
        // composite foreign key needs this key to point at.
        model.Entity<Assignment>().HasAlternateKey(a => new { a.Id, a.MembershipId });
        model
            .Entity<Assignment>()
            .HasIndex(a => new { a.MembershipId, a.ProjectId })
            .IsUnique()
            .HasFilter("ended_at IS NULL");

        model
            .Entity<AssignmentRate>()
            .HasQueryFilter(r => Assignments.Any(a => a.Id == r.AssignmentId));
        model
            .Entity<AssignmentRate>()
            .HasOne<Assignment>()
            .WithMany()
            .HasForeignKey(r => r.AssignmentId)
            .OnDelete(DeleteBehavior.Restrict);
        model
            .Entity<AssignmentRate>()
            .HasIndex(r => new { r.AssignmentId, r.ValidFrom })
            .IsUnique();
        // Whole øre. Postgres rounds a third decimal instead of refusing it, so the route that
        // sets a rate must refuse more than two decimals itself.
        model.Entity<AssignmentRate>().Property(r => r.Rate).HasPrecision(12, 2);

        // Both columns point at the assignment, so Postgres refuses an entry whose person is not
        // the assignment's.
        model.Entity<Entry>().HasQueryFilter(e => Assignments.Any(a => a.Id == e.AssignmentId));
        model
            .Entity<Entry>()
            .HasOne<Assignment>()
            .WithMany()
            .HasForeignKey(e => new { e.AssignmentId, e.MembershipId })
            .HasPrincipalKey(a => new { a.Id, a.MembershipId })
            .OnDelete(DeleteBehavior.Restrict);
        model.Entity<Entry>().HasIndex(e => new { e.MembershipId, e.EntryDate });
        model
            .Entity<Entry>()
            .ToTable(t =>
            {
                t.HasCheckConstraint("ck_entries_minutes", "minutes BETWEEN 1 AND 1440");
                t.HasCheckConstraint(
                    "ck_entries_start_and_end",
                    "(start_time IS NULL) = (end_time IS NULL)"
                );
                t.HasCheckConstraint(
                    "ck_entries_frozen",
                    "frozen_rate IS NULL OR frozen_amount IS NOT NULL"
                );
            });
        model.Entity<Entry>().Property(e => e.FrozenRate).HasPrecision(12, 2);
        // Wider than the rate: the highest rate for a whole day still fits.
        model.Entity<Entry>().Property(e => e.FrozenAmount).HasPrecision(14, 2);

        // One row for each person and segment, so a segment is submitted or approved once.
        const string startsSegment =
            "extract(isodow FROM segment_start) = 1 OR extract(day FROM segment_start) = 1";
        model.Entity<SegmentSubmit>().HasKey(s => new { s.MembershipId, s.SegmentStart });
        model
            .Entity<SegmentSubmit>()
            .HasQueryFilter(s =>
                Memberships.Any(m => m.Id == s.MembershipId && m.CompanyId == _companyId)
            );
        model
            .Entity<SegmentSubmit>()
            .HasOne<Membership>()
            .WithMany()
            .HasForeignKey(s => s.MembershipId)
            .OnDelete(DeleteBehavior.Restrict);
        model
            .Entity<SegmentSubmit>()
            .ToTable(t => t.HasCheckConstraint("ck_segment_submits_start", startsSegment));
        model.Entity<SegmentApproval>().HasKey(a => new { a.MembershipId, a.SegmentStart });
        model
            .Entity<SegmentApproval>()
            .HasQueryFilter(a =>
                Memberships.Any(m => m.Id == a.MembershipId && m.CompanyId == _companyId)
            );
        model
            .Entity<SegmentApproval>()
            .HasOne<Membership>()
            .WithMany()
            .HasForeignKey(a => a.MembershipId)
            .OnDelete(DeleteBehavior.Restrict);
        model
            .Entity<SegmentApproval>()
            .HasOne<Membership>()
            .WithMany()
            .HasForeignKey(a => a.ApprovedBy)
            .OnDelete(DeleteBehavior.Restrict);
        model
            .Entity<SegmentApproval>()
            .ToTable(t => t.HasCheckConstraint("ck_segment_approvals_start", startsSegment));

        // No query filter: a person's timer may run in another company than the chosen one.
        model.Entity<RunningTimer>().HasKey(t => t.UserId);
        model
            .Entity<RunningTimer>()
            .HasOne<User>()
            .WithMany()
            .HasForeignKey(t => t.UserId)
            .OnDelete(DeleteBehavior.Restrict);
        model
            .Entity<RunningTimer>()
            .HasOne<Assignment>()
            .WithMany()
            .HasForeignKey(t => t.AssignmentId)
            .OnDelete(DeleteBehavior.Restrict);

        model
            .Entity<TaskTemplate>()
            .HasQueryFilter(t =>
                Memberships.Any(m => m.Id == t.MembershipId && m.CompanyId == _companyId)
            );
        model
            .Entity<TaskTemplate>()
            .HasOne<Membership>()
            .WithMany()
            .HasForeignKey(t => t.MembershipId)
            .OnDelete(DeleteBehavior.Restrict);
        model
            .Entity<TaskTemplate>()
            .HasOne<Assignment>()
            .WithMany()
            .HasForeignKey(t => new { t.AssignmentId, t.MembershipId })
            .HasPrincipalKey(a => new { a.Id, a.MembershipId })
            .OnDelete(DeleteBehavior.Restrict);
    }
}
