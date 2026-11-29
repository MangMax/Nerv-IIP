using Nerv.IIP.Web;
using Microsoft.EntityFrameworkCore;
using Nerv.IIP.Business.ProductEngineering.Domain.AggregatesModel.ProductionVersionAggregate;
using Nerv.IIP.Contracts.ProductEngineering;

namespace Nerv.IIP.Business.ProductEngineering.Web.Application.Queries.ProductionVersions;

public sealed record ListProductionVersionsQuery(
    string OrganizationId,
    string EnvironmentId,
    string? SkuCode,
    string? Status,
    int Skip = 0,
    int Take = 100,
    string? SortBy = null,
    string? SortOrder = null) : IQuery<ListProductionVersionsResponse>;

public sealed class ListProductionVersionsQueryHandler(ApplicationDbContext dbContext)
    : IQueryHandler<ListProductionVersionsQuery, ListProductionVersionsResponse>
{
    private static readonly ListSortColumns<ProductionVersion> SortColumns = new ListSortColumns<ProductionVersion>()
        .Add("skuCode", x => x.SkuCode)
        .Add("valid", x => x.ValidFrom)
        .Add("priority", x => x.Priority)
        .Add("isDefault", x => x.IsDefault)
        .Add("status", x => x.Status);

    public async Task<ListProductionVersionsResponse> Handle(ListProductionVersionsQuery request, CancellationToken cancellationToken)
    {
        var query = dbContext.ProductionVersions
            .AsNoTracking()
            .Where(x => x.OrganizationId == request.OrganizationId && x.EnvironmentId == request.EnvironmentId);

        if (!string.IsNullOrWhiteSpace(request.SkuCode))
        {
            query = query.Where(x => x.SkuCode == request.SkuCode);
        }

        if (!string.IsNullOrWhiteSpace(request.Status))
        {
            query = query.Where(x => x.Status == request.Status);
        }

        var total = await query.CountAsync(cancellationToken);
        if (!SortColumns.TryApply(query, request.SortBy, request.SortOrder, out var explicitOrder))
            throw new KnownException("排序字段、方向或数量无效。");
        var ordered = explicitOrder is null
            ? query.OrderBy(x => x.SkuCode)
            .ThenByDescending(x => x.IsDefault)
            .ThenBy(x => x.Priority)
            .ThenBy(x => x.ValidFrom)
            .ThenBy(x => x.Id)
            : explicitOrder.ThenBy(x => x.SkuCode).ThenBy(x => x.Id);
        var versions = await ordered
            .Skip(Math.Max(0, request.Skip))
            .Take(Math.Clamp(request.Take, 1, 500))
            .Select(x => new
            {
                Id = x.Id.Id,
                x.OrganizationId,
                x.EnvironmentId,
                x.SkuCode,
                x.MbomVersionId,
                x.RoutingVersionId,
                x.ValidFrom,
                x.ValidTo,
                x.LotSizeMin,
                x.LotSizeMax,
                x.Priority,
                x.IsDefault,
                x.Status,
            })
            .ToArrayAsync(cancellationToken);

        var items = versions
            .Select(x => new ProductionVersionListItem(
                x.Id.ToString("D"),
                x.OrganizationId,
                x.EnvironmentId,
                x.SkuCode,
                x.MbomVersionId,
                x.RoutingVersionId,
                x.ValidFrom,
                x.ValidTo,
                x.LotSizeMin,
                x.LotSizeMax,
                x.Priority,
                x.IsDefault,
                x.Status))
            .ToArray();

        return new ListProductionVersionsResponse(items, total);
    }
}
