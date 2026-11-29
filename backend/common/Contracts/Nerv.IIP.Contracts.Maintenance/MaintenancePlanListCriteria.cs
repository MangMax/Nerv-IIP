namespace Nerv.IIP.Contracts.Maintenance;

public static class MaintenancePlanListCriteria
{
    public static IReadOnlyList<string> SortFields { get; } = ["planCode", "triggerMode", "startsOn"];

    public static bool IsTriggerMode(string? value) => value is null or "calendar" or "runtime" or "both";
}
