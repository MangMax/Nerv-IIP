namespace Nerv.IIP.Contracts.Mes;

public static class WorkOrderSort
{
    public static IReadOnlyCollection<string> Fields { get; } = ["workOrderId", "status", "quantity", "completedQuantity", "dueUtc", "operationCount"];
}
