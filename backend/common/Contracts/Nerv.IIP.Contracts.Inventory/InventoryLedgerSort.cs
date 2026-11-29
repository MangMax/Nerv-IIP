namespace Nerv.IIP.Contracts.Inventory;

public static class InventoryLedgerSort
{
    public static IReadOnlyCollection<string> Locations { get; } = ["locationCode", "locationType", "siteCode", "parentLocationCode", "status"];
    public static IReadOnlyCollection<string> ExpiryAlerts { get; } = ["skuCode", "expiryDate", "locationCode", "lotNo", "onHandQuantity", "availableQuantity"];
    public static IReadOnlyCollection<string> CountTasks { get; } = ["countTaskCode", "skuCode", "location", "lotNo", "countedQuantity", "varianceQuantity", "status"];
}
