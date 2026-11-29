namespace Nerv.IIP.Contracts.Quality;

public static class QualityLedgerSortKeys
{
    public static IReadOnlyList<string> InspectionPlan { get; } = ["code", "status"];
    public static IReadOnlyList<string> ControlChart { get; } = ["skuCode", "characteristicCode", "workCenterId", "subgroupSize", "locked", "limitsCalculatedAtUtc"];
    public static IReadOnlyList<string> CalibrationRecord { get; } = ["calibrationNo", "deviceCode", "deviceType", "calibratedAtUtc", "calibrationProvider"];
    public static IReadOnlyList<string> Reason { get; } = ["reasonCode", "reasonName", "groupName", "severity", "defaultDisposition", "status"];
    public static IReadOnlyList<string> MeasuringDevice { get; } = ["deviceCode", "deviceType", "status", "calibrationIntervalDays", "calibrationDueAtUtc"];
    public static IReadOnlyList<string> InspectionRecord { get; } = ["sourceDocumentId", "skuCode", "status"];
    public static IReadOnlyList<string> InspectionTask { get; } = ["sourceType", "skuCode", "createdAtUtc", "dueAtUtc"];
    public static IReadOnlyList<string> Ncr { get; } = ["code", "status"];
    public static IReadOnlyList<string> Capa { get; } = ["capaCode", "dueAtUtc", "status"];
}
