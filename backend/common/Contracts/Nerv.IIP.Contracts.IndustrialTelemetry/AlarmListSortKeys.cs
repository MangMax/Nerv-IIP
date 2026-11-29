namespace Nerv.IIP.Contracts.IndustrialTelemetry;

public static class AlarmListSortKeys
{
    public static IReadOnlyList<string> Event { get; } = ["alarmCode", "severity", "status", "raisedAtUtc"];
}
