namespace Nerv.IIP.Contracts.IndustrialTelemetry;

public static class TelemetryConfigurationSortKeys
{
    public static IReadOnlyList<string> Tags { get; } = ["displayName", "tagKey", "valueType", "unitCode", "samplingPolicy"];
    public static IReadOnlyList<string> Rules { get; } = ["ruleCode", "tagKey", "severity", "isEnabled", "updatedAtUtc"];
    public static IReadOnlyList<string> Bindings { get; } = ["connectorHostId", "instanceKey", "isActive", "updatedAtUtc"];
}
