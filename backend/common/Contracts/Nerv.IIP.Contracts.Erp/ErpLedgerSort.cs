namespace Nerv.IIP.Contracts.Erp;

public static class ErpLedgerSort
{
    public static IReadOnlyCollection<string> CostCandidates { get; } = ["candidateNo", "sourceType", "sourceDocumentNo", "currencyCode", "amount", "status", "voucherNo"];
    public static IReadOnlyCollection<string> Quotations { get; } = ["quotationNo", "customerCode", "status", "expiresOn", "totalAmount"];
    public static IReadOnlyCollection<string> SalesOrders { get; } = ["salesOrderNo", "customerCode", "status", "totalAmount"];
    public static IReadOnlyCollection<string> JournalVouchers { get; } = ["voucherNo", "postingDate", "totalDebitAmount", "totalCreditAmount"];
    public static IReadOnlyCollection<string> Payables { get; } = ["payableNo", "sourceDocumentNo", "supplierCode", "currencyCode", "amount", "openAmount", "status"];
    public static IReadOnlyCollection<string> Receivables { get; } = ["receivableNo", "sourceDocumentNo", "customerCode", "currencyCode", "amount", "openAmount", "status"];
}
