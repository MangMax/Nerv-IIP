using Nerv.IIP.Web;
using Microsoft.EntityFrameworkCore;
using Nerv.IIP.Business.BarcodeLabel.Domain.AggregatesModel.BarcodeRuleAggregate;
using Nerv.IIP.Business.BarcodeLabel.Web.Application.Queries;

namespace Nerv.IIP.Business.BarcodeLabel.Web.Application.Queries.BarcodeRules;

public sealed record ListBarcodeRulesQuery(
    string OrganizationId,
    string EnvironmentId,
    string? Status,
    string? Keyword,
    int Skip = 0,
    int Take = OffsetPage.DefaultTake,
    string? SortBy = null,
    string? SortOrder = null) : IQuery<BarcodeRuleListResult>;

public sealed record BarcodeRuleListResult(IReadOnlyCollection<BarcodeRuleSummary> Items, int Total);

public sealed record BarcodeRuleSummary(
    BarcodeRuleId BarcodeRuleId,
    string RuleCode,
    string BarcodeType,
    string Prefix,
    int Length,
    string ChecksumRule,
    int? Gs1CompanyPrefixLength,
    IReadOnlyCollection<string> AllowedSourceDocumentTypes,
    string Status);

public sealed class ListBarcodeRulesQueryValidator : AbstractValidator<ListBarcodeRulesQuery>
{
    public ListBarcodeRulesQueryValidator()
    {
        RuleFor(x => x.SortBy).Must((request, keys) => ListSort.TryParse(keys, request.SortOrder, ListBarcodeRulesQueryHandler.SortColumns.Fields, out _));
        this.AddTenantRules(x => x.OrganizationId, x => x.EnvironmentId);
        RuleFor(x => x.OrganizationId).MaximumLength(100);
        RuleFor(x => x.EnvironmentId).MaximumLength(100);
        RuleFor(x => x.Status).MaximumLength(30);
        RuleFor(x => x.Keyword).MaximumLength(100);
        RuleFor(x => x.Skip).GreaterThanOrEqualTo(0);
        RuleFor(x => x.Take).InclusiveBetween(1, OffsetPage.MaxTake);
    }
}

public sealed class ListBarcodeRulesQueryHandler(ApplicationDbContext dbContext)
    : IQueryHandler<ListBarcodeRulesQuery, BarcodeRuleListResult>
{
    internal static readonly ListSortColumns<BarcodeRule> SortColumns = new ListSortColumns<BarcodeRule>()
        .Add("ruleCode", x => x.RuleCode)
        .Add("barcodeType", x => x.BarcodeType)
        .Add("prefix", x => x.Prefix)
        .Add("length", x => x.Length)
        .Add("gs1CompanyPrefixLength", x => x.Gs1CompanyPrefixLength)
        .Add("status", x => x.Status);

    public async Task<BarcodeRuleListResult> Handle(ListBarcodeRulesQuery request, CancellationToken cancellationToken)
    {
        var tenant = TenantScope.From(request.OrganizationId, request.EnvironmentId);
        var page = OffsetPage.From(request.Skip, request.Take);
        var keyword = SearchTerm.From(request.Keyword).Value;
        var query = dbContext.BarcodeRules
            .Where(x => x.OrganizationId == tenant.OrganizationId && x.EnvironmentId == tenant.EnvironmentId);
        if (!string.IsNullOrWhiteSpace(request.Status))
        {
            var status = request.Status.Trim().ToLowerInvariant();
            query = query.Where(x => x.Status == status);
        }

        if (keyword is not null)
        {
            query = query.Where(x => x.RuleCode.ToLower().Contains(keyword) || x.Prefix.ToLower().Contains(keyword));
        }

        var total = await query.CountAsync(cancellationToken);
        var ordered = SortColumns.Apply(query, request.SortBy, request.SortOrder);
        var items = await (ordered is null ? query.OrderBy(x => x.RuleCode) : ordered.ThenBy(x => x.RuleCode))
            .Skip(page.Skip)
            .Take(page.Take)
            .Select(x => new BarcodeRuleSummary(
                x.Id,
                x.RuleCode,
                x.BarcodeType,
                x.Prefix,
                x.Length,
                x.ChecksumRule,
                x.Gs1CompanyPrefixLength,
                x.AllowedSourceDocumentTypes,
                x.Status))
            .ToArrayAsync(cancellationToken);
        return new BarcodeRuleListResult(items, total);
    }
}
