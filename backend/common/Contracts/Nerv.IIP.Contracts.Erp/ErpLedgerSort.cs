namespace Nerv.IIP.Contracts.Erp;

public static class ErpLedgerSort
{
    public static IReadOnlyCollection<string> SalesOrders { get; } = ["salesOrderNo", "customerCode", "status", "totalAmount"];
    public static IReadOnlyCollection<string> JournalVouchers { get; } = ["voucherNo", "postingDate", "totalDebitAmount", "totalCreditAmount"];
}
