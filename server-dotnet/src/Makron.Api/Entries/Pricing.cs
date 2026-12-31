using Microsoft.EntityFrameworkCore;
using Makron.Api.Data;

namespace Makron.Api.Entries;

public class PricedEntry
{
    public required Entry Entry { get; init; }
    public bool Billable { get; init; }

    // Null when the entry is not billable, or when it is and nobody has set a rate.
    public decimal? Rate { get; init; }
    public decimal Amount { get; init; }
}

public static class Pricing
{
    // The one place that prices hours. An approved entry keeps the rate and amount it was approved
    // with (DD-029). Any other entry follows the assignment's newest rate on its date (DD-031), and
    // is billable when there is one, unless an admin said otherwise (DD-034).
    //
    // An approved entry without a frozen rate was not billable. It must not fall back to today's
    // rates, or a rate entered later would bill approved hours.
    public static IQueryable<PricedEntry> Priced(this MakronDb db, IQueryable<Entry> entries) =>
        entries
            .Select(e => new
            {
                Entry = e,
                Live = db
                    .AssignmentRates.Where(r =>
                        r.AssignmentId == e.AssignmentId && r.ValidFrom <= e.EntryDate
                    )
                    .OrderByDescending(r => r.ValidFrom)
                    .Select(r => (decimal?)r.Rate)
                    .FirstOrDefault(),
            })
            .Select(x => new PricedEntry
            {
                Entry = x.Entry,
                Billable =
                    x.Entry.FrozenAmount != null
                        ? x.Entry.FrozenRate != null
                        : x.Entry.Billable ?? (x.Live != null),
                Rate =
                    x.Entry.FrozenAmount != null ? x.Entry.FrozenRate
                    : x.Entry.Billable == false ? null
                    : x.Live,
                // Postgres does this arithmetic in numeric and rounds a half øre up.
                Amount =
                    x.Entry.FrozenAmount
                    ?? (
                        x.Entry.Billable == false
                            ? 0
                            : Math.Round(x.Entry.Minutes * (x.Live ?? 0) / 60, 2)
                    ),
            });
}
