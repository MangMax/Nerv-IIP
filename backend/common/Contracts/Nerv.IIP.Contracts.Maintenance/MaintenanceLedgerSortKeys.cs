namespace Nerv.IIP.Contracts.Maintenance;

public static class MaintenanceLedgerSortKeys
{
    public static IReadOnlyList<string> WorkOrder { get; } = ["workOrderNo", "priority", "openedAtUtc", "expectedRestoreAtUtc", "status"];
    public static IReadOnlyList<string> Inspection { get; } = ["inspectedAt", "inspector", "result"];
    public static IReadOnlyList<string> SparePart { get; } = ["skuCode", "quantity", "locationCode", "workOrderId"];
}
