namespace Nerv.IIP.Contracts.Erp;

public static class PurchaseOrderSort
{
    public static IReadOnlyCollection<string> Fields { get; } = ["supplierCode", "purchaseOrderNo", "status"];
}
