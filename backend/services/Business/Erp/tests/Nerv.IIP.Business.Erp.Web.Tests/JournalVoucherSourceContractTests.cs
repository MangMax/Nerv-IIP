using System.Reflection;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Metadata;
using Nerv.IIP.Business.Erp.Domain;
using Nerv.IIP.Business.Erp.Domain.AggregatesModel.JournalVoucherAggregate;
using Nerv.IIP.Business.Erp.Infrastructure;

namespace Nerv.IIP.Business.Erp.Web.Tests;

// #3278。这里检查公开工厂与 EF 模型，实际单据来源和数据库索引分别由
// JournalVoucherSourceValueTests 与 ErpCostAccountingPostgresAcceptanceTests 验证。
public sealed class JournalVoucherSourceContractTests
{
    [Fact]
    public void Every_public_factory_of_a_journal_voucher_demands_the_source_document()
    {
        Assert.Empty(typeof(JournalVoucher).GetConstructors(BindingFlags.Public | BindingFlags.Instance));

        var factories = typeof(JournalVoucher)
            .GetMethods(BindingFlags.Public | BindingFlags.Static | BindingFlags.Instance | BindingFlags.DeclaredOnly)
            .Where(x => x.ReturnType == typeof(JournalVoucher))
            .ToList();

        Assert.NotEmpty(factories);
        foreach (var factory in factories)
        {
            var parameters = factory.GetParameters();
            var sourceType = Assert.Single(parameters, x => x.ParameterType == typeof(JournalVoucherSourceType));
            var sourceNo = Assert.Single(parameters, x => x.Name == "sourceNo");

            Assert.False(sourceType.IsOptional, $"{factory.Name} 的 {sourceType.Name} 带了默认值，漏填不再是编译错误。");
            Assert.False(sourceNo.IsOptional, $"{factory.Name} 的 {sourceNo.Name} 带了默认值，漏填不再是编译错误。");
            Assert.Equal(typeof(string), sourceNo.ParameterType);
        }
    }

    [Fact]
    public void Source_columns_are_nullable_and_wide_enough_for_every_production_source_id()
    {
        using var dbContext = CreateModelOnlyDbContext();
        var entity = dbContext.GetService<IDesignTimeModel>().Model.FindEntityType(typeof(JournalVoucher))!;
        var sourceType = entity.FindProperty(nameof(JournalVoucher.SourceType))!;
        var sourceNo = entity.FindProperty(nameof(JournalVoucher.SourceNo))!;

        Assert.Equal("source_type", sourceType.GetColumnName());
        Assert.Equal("source_no", sourceNo.GetColumnName());
        Assert.True(sourceType.IsNullable, "source_type 必须可空，否则迁移在存量库上直接失败。");
        Assert.True(sourceNo.IsNullable, "source_no 必须可空，否则迁移在存量库上直接失败。");

        var longestCode = JournalVoucherSourceType.All.Max(x => x.Code.Length);
        Assert.True(
            sourceType.GetMaxLength() >= longestCode,
            $"source_type 列宽 {sourceType.GetMaxLength()} 装不下最长码值 {longestCode}。");
        Assert.True(
            sourceNo.GetMaxLength() >= ErpVoucherNoLengthContractTests.WidestAdjustmentSourceIdWidth,
            $"source_no 列宽 {sourceNo.GetMaxLength()} 装不下最宽来源标识 {ErpVoucherNoLengthContractTests.WidestAdjustmentSourceIdWidth}。");
        Assert.True(
            sourceNo.GetMaxLength() >= entity.FindProperty(nameof(JournalVoucher.VoucherNo))!.GetMaxLength(),
            "手工凭证把凭证号写进 source_no，故 source_no 不得窄于 voucher_no。");
    }

    [Fact]
    public void The_source_document_index_is_unique_and_excludes_legacy_null_rows()
    {
        using var dbContext = CreateModelOnlyDbContext();
        var entity = dbContext.GetService<IDesignTimeModel>().Model.FindEntityType(typeof(JournalVoucher))!;

        var index = Assert.Single(
            entity.GetIndexes(),
            x => x.Properties.Select(p => p.Name).SequenceEqual(
                [nameof(JournalVoucher.OrganizationId), nameof(JournalVoucher.EnvironmentId), nameof(JournalVoucher.SourceType), nameof(JournalVoucher.SourceNo)]));

        Assert.True(index.IsUnique, "来源两列的索引必须唯一，它承接的是原先由 voucher_no 承担的幂等语义。");
        // 追加按凭证类型豁免的条件也会破坏幂等约束，因此比较完整谓词。
        Assert.Equal("source_type IS NOT NULL AND source_no IS NOT NULL", index.GetFilter(), StringComparer.Ordinal);

        var voucherNoIndex = Assert.Single(
            entity.GetIndexes(),
            x => x.Properties.Select(p => p.Name).SequenceEqual(
                [nameof(JournalVoucher.OrganizationId), nameof(JournalVoucher.EnvironmentId), nameof(JournalVoucher.VoucherNo)]));
        Assert.True(voucherNoIndex.IsUnique);
    }

    [Fact]
    public void Post_rejects_a_blank_source_no()
    {
        foreach (var blank in new[] { string.Empty, "   " })
        {
            Assert.Throws<ArgumentException>(() => JournalVoucher.Post(
                "org-001",
                "env-dev",
                "JV-BLANK-001",
                new DateOnly(2026, 9, 14),
                [
                    new JournalVoucherLineDraft("1401", 10m, 0m, "debit"),
                    new JournalVoucherLineDraft("2202", 0m, 10m, "credit"),
                ],
                JournalVoucherSourceType.Manual,
                blank));
        }

        Assert.Throws<ArgumentNullException>(() => JournalVoucher.Post(
            "org-001",
            "env-dev",
            "JV-BLANK-002",
            new DateOnly(2026, 9, 14),
            [
                new JournalVoucherLineDraft("1401", 10m, 0m, "debit"),
                new JournalVoucherLineDraft("2202", 0m, 10m, "credit"),
            ],
            null!,
            "JV-BLANK-002"));
    }

    [Fact]
    public void All_enumerates_every_declared_source_type_and_codes_stay_distinct()
    {
        var declared = typeof(JournalVoucherSourceType)
            .GetProperties(BindingFlags.Public | BindingFlags.Static)
            .Where(x => x.PropertyType == typeof(JournalVoucherSourceType))
            .Select(x => (JournalVoucherSourceType)x.GetValue(null)!)
            .ToList();

        Assert.Equal(
            declared.Select(x => x.Code).Order(StringComparer.Ordinal),
            JournalVoucherSourceType.All.Select(x => x.Code).Order(StringComparer.Ordinal));
        Assert.Equal(
            JournalVoucherSourceType.All.Count,
            JournalVoucherSourceType.All.Select(x => x.Code).Distinct(StringComparer.Ordinal).Count());
    }

    private static ApplicationDbContext CreateModelOnlyDbContext()
    {
        var options = new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseNpgsql(
                "Host=localhost;Database=nerv_iip_journal_voucher_source_contract;Username=nerv;Password=nerv",
                npgsql => npgsql.MigrationsHistoryTable("__EFMigrationsHistory", ErpFacts.Schema))
            .Options;
        return new ApplicationDbContext(options, new PublishOnlyTestMediator());
    }
}
