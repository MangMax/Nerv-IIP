namespace Nerv.IIP.Contracts.Mes;

public static class AndonCallSort
{
    public static IReadOnlyCollection<string> Fields { get; } = ["category", "workOrderId", "workCenterId", "status", "raisedAtUtc", "responderId"];
}
