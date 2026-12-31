namespace Makron.Api;

public static class LocalTime
{
    // The clock on the wall in the company's time zone.
    public static DateTime In(DateTimeOffset instant, string timeZone) =>
        TimeZoneInfo
            .ConvertTime(instant, TimeZoneInfo.FindSystemTimeZoneById(timeZone))
            .DateTime;

    public static DateOnly DateOf(DateTimeOffset instant, string timeZone) =>
        DateOnly.FromDateTime(In(instant, timeZone));
}
