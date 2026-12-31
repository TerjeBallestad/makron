namespace Makron.Api.Entries;

// How long, and the clock times when the person gave them.
public record WorkedTime(int Minutes, TimeOnly? Start, TimeOnly? End)
{
    public const int DayMinutes = 24 * 60;

    // Null when the input is not a time: it needs minutes, or both a start and an end.
    public static WorkedTime? From(int? minutes, TimeOnly? start, TimeOnly? end)
    {
        if (minutes != null)
        {
            bool alone = start == null && end == null;
            return alone && minutes is >= 1 and <= DayMinutes
                ? new WorkedTime(minutes.Value, null, null)
                : null;
        }
        if (start is not { } from || end is not { } to || !WholeMinute(from) || !WholeMinute(to))
        {
            return null;
        }
        // TimeOnly subtraction goes round the clock: 23:00 to 01:00 is two hours.
        var worked = (int)(to - from).TotalMinutes;
        return worked == 0 ? null : new WorkedTime(worked, from, to);
    }

    private static bool WholeMinute(TimeOnly time) => time.Ticks % TimeSpan.TicksPerMinute == 0;
}
