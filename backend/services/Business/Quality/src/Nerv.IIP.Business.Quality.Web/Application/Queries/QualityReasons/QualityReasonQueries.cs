using Nerv.IIP.Web;
using Microsoft.EntityFrameworkCore;
using Nerv.IIP.Business.Quality.Domain.AggregatesModel.QualityReasonAggregate;
using Nerv.IIP.Contracts.Quality;

namespace Nerv.IIP.Business.Quality.Web.Application.Queries.QualityReasons;

public sealed record QualityReasonItem(
    string ReasonCode,
    string ReasonName,
    string GroupName,
    string Severity,
    string? DefaultDisposition,
    bool Enabled,
    string SnapshotVersion);

public sealed record QualityReasonListResponse(IReadOnlyCollection<QualityReasonItem> Items, int Total);

public sealed record ListQualityReasonsQuery(
    string OrganizationId,
    string EnvironmentId,
    bool? Enabled = null,
    string? Search = null,
    string? GroupName = null,
    int Skip = 0,
    int Take = 100,
    string? DefaultDisposition = null,
    string? SortBy = null,
    string? SortOrder = null) : IQuery<QualityReasonListResponse>;

public sealed record ListScrapQualityReasonCodesQuery(
    string OrganizationId,
    string EnvironmentId,
    string? Search = null,
    int Skip = 0,
    int Take = 100) : IQuery<QualityReasonListResponse>;

public sealed record GetQualityReasonQuery(
    string OrganizationId,
    string EnvironmentId,
    string ReasonCode) : IQuery<QualityReasonItem>;

public sealed class ListQualityReasonsQueryValidator : AbstractValidator<ListQualityReasonsQuery>
{
    public ListQualityReasonsQueryValidator()
    {
        RuleFor(x => x.SortBy).Must((request, keys) => Nerv.IIP.Web.ListSort.TryParse(keys, request.SortOrder, Nerv.IIP.Contracts.Quality.QualityLedgerSortKeys.Reason, out _));
        RuleFor(x => x.OrganizationId).NotEmpty().MaximumLength(100);
        RuleFor(x => x.EnvironmentId).NotEmpty().MaximumLength(100);
        RuleFor(x => x.Search).MaximumLength(200);
        RuleFor(x => x.GroupName).MaximumLength(100);
        RuleFor(x => x.DefaultDisposition).MaximumLength(100);
        RuleFor(x => x.Skip).GreaterThanOrEqualTo(0);
        RuleFor(x => x.Take).InclusiveBetween(1, 500);
    }
}

public sealed class ListScrapQualityReasonCodesQueryValidator : AbstractValidator<ListScrapQualityReasonCodesQuery>
{
    public ListScrapQualityReasonCodesQueryValidator()
    {
        RuleFor(x => x.OrganizationId).NotEmpty().MaximumLength(100);
        RuleFor(x => x.EnvironmentId).NotEmpty().MaximumLength(100);
        RuleFor(x => x.Search).MaximumLength(200);
        RuleFor(x => x.Skip).GreaterThanOrEqualTo(0);
        RuleFor(x => x.Take).InclusiveBetween(1, 500);
    }
}

public sealed class GetQualityReasonQueryValidator : AbstractValidator<GetQualityReasonQuery>
{
    public GetQualityReasonQueryValidator()
    {
        RuleFor(x => x.OrganizationId).NotEmpty().MaximumLength(100);
        RuleFor(x => x.EnvironmentId).NotEmpty().MaximumLength(100);
        RuleFor(x => x.ReasonCode).NotEmpty().MaximumLength(100);
    }
}

public sealed class ListQualityReasonsQueryHandler(ApplicationDbContext dbContext)
    : IQueryHandler<ListQualityReasonsQuery, QualityReasonListResponse>
{
    public async Task<QualityReasonListResponse> Handle(ListQualityReasonsQuery request, CancellationToken cancellationToken)
    {
        return await QualityReasonCatalogQuery.ListAsync(
            dbContext,
            request.OrganizationId,
            request.EnvironmentId,
            request.Enabled,
            request.Search,
            request.GroupName,
            request.DefaultDisposition,
            request.Skip,
            request.Take,
            cancellationToken, request.SortBy, request.SortOrder);
    }
}

public sealed class ListScrapQualityReasonCodesQueryHandler(ApplicationDbContext dbContext)
    : IQueryHandler<ListScrapQualityReasonCodesQuery, QualityReasonListResponse>
{
    public async Task<QualityReasonListResponse> Handle(
        ListScrapQualityReasonCodesQuery request,
        CancellationToken cancellationToken)
    {
        return await QualityReasonCatalogQuery.ListAsync(
            dbContext,
            request.OrganizationId,
            request.EnvironmentId,
            enabled: true,
            search: request.Search,
            groupName: null,
            defaultDisposition: QualityNcrDispositionTypes.Scrap,
            skip: request.Skip,
            take: request.Take,
            cancellationToken: cancellationToken);
    }
}

internal static class QualityReasonCatalogQuery
{
    private static readonly ListSortColumns<QualityReason> SortColumns = new ListSortColumns<QualityReason>()
        .Add("reasonCode", x => x.ReasonCode)
        .Add("reasonName", x => x.ReasonName)
        .Add("groupName", x => x.GroupName)
        .Add("severity", x => x.Severity == "critical" ? 3 : x.Severity == "major" ? 2 : x.Severity == "minor" ? 1 : 0)
        .Add("defaultDisposition", x => x.DefaultDisposition)
        .Add("status", x => x.Enabled);

    public static async Task<QualityReasonListResponse> ListAsync(
        ApplicationDbContext dbContext,
        string organizationId,
        string environmentId,
        bool? enabled,
        string? search,
        string? groupName,
        string? defaultDisposition,
        int skip,
        int take,
        CancellationToken cancellationToken, string? sortBy = null, string? sortOrder = null)
    {
        var keyword = NormalizeKeyword(search);
        var query = dbContext.QualityReasons
            .AsNoTracking()
            .Where(x => x.OrganizationId == organizationId && x.EnvironmentId == environmentId)
            .Where(x => !enabled.HasValue || x.Enabled == enabled.Value)
            .Where(x => string.IsNullOrWhiteSpace(groupName) || x.GroupName == groupName)
            .Where(x => string.IsNullOrWhiteSpace(defaultDisposition) || x.DefaultDisposition == defaultDisposition)
            .Where(x => keyword == null || x.ReasonCode.ToLower().Contains(keyword) || x.ReasonName.ToLower().Contains(keyword));
        var total = await query.CountAsync(cancellationToken);
        var ordered = SortColumns.Apply(query, sortBy, sortOrder) ?? query.OrderBy(x => x.GroupName);
        var items = await ordered
            .ThenBy(x => x.ReasonCode)
            .Skip(Math.Max(0, skip))
            .Take(Math.Clamp(take, 1, 500))
            .ToListAsync(cancellationToken);

        return new QualityReasonListResponse(items.Select(QualityReasonMapper.ToItem).ToArray(), total);
    }

    private static string? NormalizeKeyword(string? keyword) =>
        string.IsNullOrWhiteSpace(keyword) ? null : keyword.Trim().ToLowerInvariant();
}

public sealed class GetQualityReasonQueryHandler(ApplicationDbContext dbContext)
    : IQueryHandler<GetQualityReasonQuery, QualityReasonItem>
{
    public async Task<QualityReasonItem> Handle(GetQualityReasonQuery request, CancellationToken cancellationToken)
    {
        var reason = await dbContext.QualityReasons.AsNoTracking().SingleOrDefaultAsync(x =>
            x.OrganizationId == request.OrganizationId &&
            x.EnvironmentId == request.EnvironmentId &&
            x.ReasonCode == request.ReasonCode,
            cancellationToken)
            ?? throw new KnownException($"找不到质量原因 {request.ReasonCode}，请在质量原因页面刷新列表并确认编码后重试。");
        return QualityReasonMapper.ToItem(reason);
    }
}

internal static class QualityReasonMapper
{
    public static QualityReasonItem ToItem(QualityReason reason)
    {
        return new QualityReasonItem(
            reason.ReasonCode,
            reason.ReasonName,
            reason.GroupName,
            reason.Severity,
            reason.DefaultDisposition,
            reason.Enabled,
            reason.UpdatedAtUtc.ToString("O"));
    }
}
