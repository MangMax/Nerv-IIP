using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Nerv.IIP.Business.Erp.Domain.AggregatesModel.AccountPayableAggregate;
using Nerv.IIP.Business.Erp.Domain.AggregatesModel.AccountReceivableAggregate;
using Nerv.IIP.Business.Erp.Domain.AggregatesModel.CostCandidateAggregate;
using Nerv.IIP.Business.Erp.Domain.AggregatesModel.CreditNoteAggregate;
using Nerv.IIP.Business.Erp.Domain.AggregatesModel.GLAccountAggregate;
using Nerv.IIP.Business.Erp.Domain.AggregatesModel.JournalVoucherAggregate;
using Nerv.IIP.Business.Erp.Domain.AggregatesModel.PurchaseOrderAggregate;
using Nerv.IIP.Business.Erp.Domain.AggregatesModel.PurchaseReceiptAggregate;
using Nerv.IIP.Business.Erp.Domain.AggregatesModel.PurchaseReturnAggregate;
using Nerv.IIP.Business.Erp.Domain.AggregatesModel.SalesReturnAuthorizationAggregate;
using Nerv.IIP.Business.Erp.Domain.AggregatesModel.SupplierInvoiceAggregate;
using Nerv.IIP.Business.Erp.Domain.AggregatesModel.WorkOrderCostAggregate;
using Nerv.IIP.Business.Erp.Web.Application.Commands.Finance;
using Nerv.IIP.Business.Erp.Web.Application.IntegrationEventHandlers;

namespace Nerv.IIP.Business.Erp.Web.Tests;

// 工单资本化凭证的来源由 WorkOrderCostEventClosureTests 通过消费事件验证。
public sealed class JournalVoucherSourceValueTests
{
    private const string OrganizationId = "org-src";
    private const string EnvironmentId = "env-src";
    private static readonly DateOnly PostingDate = new(2026, 9, 14);

    [Fact]
    public void Every_command_side_factory_stamps_its_own_driving_document()
    {
        var payable = AccountPayable.Create(OrganizationId, EnvironmentId, "AP-0001", "SRC-DOC-0001", "SUP-001", 100m, "CNY", PostingDate, PostingDate);
        var receivable = AccountReceivable.Create(OrganizationId, EnvironmentId, "AR-0001", "SRC-DOC-0002", "CUST-001", 100m, "CNY", PostingDate, PostingDate);
        var candidate = CostCandidate.Create(OrganizationId, EnvironmentId, "COST-0001", "mes-report", "RPT-0001", 100m, "CNY");
        var purchaseOrder = PurchaseOrder.Create(
            OrganizationId,
            EnvironmentId,
            "PO-0001",
            "SUP-001",
            "SITE-001",
            [new PurchaseOrderLineDraft("L1", "SKU-RM-001", "EA", 10m, 10m, PostingDate)]);
        purchaseOrder.MarkApprovalRequested("chain-0001");
        purchaseOrder.ReleaseAfterApproval("chain-0001");
        var receipt = PurchaseReceipt.Record(purchaseOrder, "RCV-0001", [new PurchaseReceiptLineDraft("L1", 10m, "accepted", "RAW-A-01")]);
        var invoice = SupplierInvoice.Match(
            purchaseOrder,
            receipt,
            "INV-0001",
            PostingDate,
            PostingDate,
            "CNY",
            0m,
            0m,
            [new SupplierInvoiceLineDraft("L1", "L1", 10m, 10m)]);
        var purchaseReturn = PurchaseReturn.Record(
            OrganizationId,
            EnvironmentId,
            "PRTN-0001",
            "RCV-0001",
            "WMS-OUT-0001",
            "SUP-001",
            "CNY",
            1m,
            [new PurchaseReturnLineDraft("L1", "SKU-RM-001", "EA", 2m, 10m, 1m, 1m)]);
        var rma = SalesReturnAuthorization.Authorize(
            OrganizationId,
            EnvironmentId,
            "RMA-0001",
            "SO-0001",
            "AR-0001",
            "CUST-001",
            "SITE-001",
            "CNY",
            1m,
            [new SalesReturnAuthorizationLineDraft("L1", "SKU-FG-001", "EA", 1m, 50m, "receiving", null)]);
        rma.MarkWarehouseReceived("WMS-IN-0001");
        rma.ApplyQualityDisposition("passed");
        rma.MarkCreditIssued("CN-0001");
        var creditNote = CreditNote.Issue(rma, "CN-0001");

        JournalVoucher[] vouchers =
        [
            FinanceVoucherFactory.ForAccountPayable(payable, "JV-20260914-000001"),
            FinanceVoucherFactory.ForSupplierInvoiceGrIrClearing(invoice, payable, 1m, "JV-20260914-000002"),
            FinanceVoucherFactory.ForAccountReceivable(receivable, "JV-20260914-000003"),
            FinanceVoucherFactory.ForCostCandidate(candidate, "JV-20260914-000004"),
            FinanceVoucherFactory.ForPayablePayment([new PayablePaymentVoucherAllocation(payable, 100m)], "JV-PAY-0001", "APPAY-0001", 100m, "CNY", 1m, PostingDate, "1002"),
            FinanceVoucherFactory.ForReceivableCollection(receivable, "JV-COL-0001", "ARCOL-0001", 100m, PostingDate, "1002"),
            FinanceVoucherFactory.ForGoodsReceiptIrAccrual(receipt, 100m, "JV-GRIR-RCV-0001"),
            FinanceVoucherFactory.ForPurchaseReturn(purchaseReturn, "JV-PRTN-PRTN-0001", PostingDate),
            FinanceVoucherFactory.ForCreditNote(creditNote, PostingDate, "JV-20260914-000009"),
        ];

        Assert.Equal(
            new (string?, string?)[]
            {
                ("AP", "AP-0001"),
                ("SUPPINV", "INV-0001"),
                ("AR", "AR-0001"),
                ("COST", "COST-0001"),
                ("APPAY", "APPAY-0001"),
                ("ARCOL", "ARCOL-0001"),
                ("GRIR", "RCV-0001"),
                ("PRTN", "PRTN-0001"),
                ("CN", "CN-0001"),
            },
            vouchers.Select(v => (v.SourceType, v.SourceNo)));

        // 共用凭证号时，应付单和发票仍各自保有独立的来源身份（#3278）。
        const string collidingVoucherNo = "JV-20260914-000099";
        var directPayable = FinanceVoucherFactory.ForAccountPayable(payable, collidingVoucherNo);
        var invoiceClearing = FinanceVoucherFactory.ForSupplierInvoiceGrIrClearing(invoice, payable, 1m, collidingVoucherNo);
        Assert.Equal(collidingVoucherNo, directPayable.VoucherNo);
        Assert.Equal(collidingVoucherNo, invoiceClearing.VoucherNo);
        Assert.NotEqual(
            (directPayable.SourceType, directPayable.SourceNo),
            (invoiceClearing.SourceType, invoiceClearing.SourceNo));
    }

    [Fact]
    public async Task Late_cost_adjustment_stamps_the_triggering_source_id()
    {
        await using var db = CreateInMemoryDbContext();
        var cost = WorkOrderCost.Open(OrganizationId, EnvironmentId, "WO-0001", "FG-0001");
        cost.RecordLabor("RPT-0001", "WC-001", 2m, 50m, "CNY", false, DateTimeOffset.UtcNow);
        db.WorkOrderCosts.Add(cost);
        await db.SaveChangesAsync();

        Assert.True(await CostVariancePosting.PostLateAdjustmentAsync(
            db,
            ErpTestCoding.For(db),
            cost,
            -60m,
            "machine-OPT-0001-r7-void",
            DateTimeOffset.Parse("2026-09-14T00:00:00Z"),
            CancellationToken.None));
        await db.SaveChangesAsync();

        var voucher = await db.JournalVouchers.SingleAsync();
        Assert.Equal(JournalVoucherSourceType.WorkOrderCostAdjustment.Code, voucher.SourceType);
        Assert.Equal("machine-OPT-0001-r7-void", voucher.SourceNo);
    }

    [Fact]
    public async Task Manual_posting_stamps_itself_as_its_own_source()
    {
        await using var provider = ErpTestProvider.CreateInMemoryProvider();
        using var scope = provider.CreateScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<Infrastructure.ApplicationDbContext>();

        await new PostJournalVoucherCommandHandler(dbContext).Handle(
            new PostJournalVoucherCommand(
                OrganizationId,
                EnvironmentId,
                "JV-MANUAL-0001",
                PostingDate,
                [
                    new JournalVoucherCommandLine("1401", 100m, 0m, "inventory"),
                    new JournalVoucherCommandLine("2202", 0m, 100m, "payable"),
                ]),
            CancellationToken.None);
        await dbContext.SaveChangesAsync(CancellationToken.None);

        var voucher = await dbContext.JournalVouchers.SingleAsync();
        Assert.Equal(JournalVoucherSourceType.Manual.Code, voucher.SourceType);
        Assert.Equal(voucher.VoucherNo, voucher.SourceNo);
        Assert.Equal("JV-MANUAL-0001", voucher.SourceNo);
    }

    private static Infrastructure.ApplicationDbContext CreateInMemoryDbContext()
    {
        var options = new DbContextOptionsBuilder<Infrastructure.ApplicationDbContext>()
            .UseInMemoryDatabase($"erp-voucher-source-{Guid.CreateVersion7():N}")
            .Options;
        return new Infrastructure.ApplicationDbContext(options, new PublishOnlyTestMediator());
    }
}
