namespace Makron.Api.Segments;

// One ISO week inside one calendar month: what a person submits and an admin approves. A week that
// crosses a month end gives two segments. Its first date names it, because segments never overlap.
public readonly record struct Segment(DateOnly Start, DateOnly End)
{
    public static Segment Of(DateOnly date)
    {
        var sinceMonday = ((int)date.DayOfWeek + 6) % 7;
        var daysInMonth = DateTime.DaysInMonth(date.Year, date.Month);
        return new Segment(
            date.AddDays(-Math.Min(sinceMonday, date.Day - 1)),
            date.AddDays(Math.Min(6 - sinceMonday, daysInMonth - date.Day))
        );
    }

    // Null when no segment starts on this date.
    public static Segment? StartingOn(DateOnly date) =>
        Of(date) is var segment && segment.Start == date ? segment : null;
}
