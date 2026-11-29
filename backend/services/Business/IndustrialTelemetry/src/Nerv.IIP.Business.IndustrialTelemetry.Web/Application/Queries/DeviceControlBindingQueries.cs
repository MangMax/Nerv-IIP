using Nerv.IIP.Web;
using Microsoft.EntityFrameworkCore;
using Nerv.IIP.Business.IndustrialTelemetry.Domain.AggregatesModel.DeviceControlChannelBindingAggregate;

namespace Nerv.IIP.Business.IndustrialTelemetry.Web.Application.Queries;

public sealed record ListDeviceControlBindingsQuery(
    string OrganizationId,
    string EnvironmentId,
    string? DeviceAssetId,
    bool? IsActive,
    int Skip = 0,
    int Take = OffsetPage.DefaultTake, string? SortBy = null, string? SortOrder = null, string? DeviceAlias = null) : IQuery<PagedListResponse<DeviceControlBindingListItem>>;

public sealed class ListDeviceControlBindingsQueryValidator : AbstractValidator<ListDeviceControlBindingsQuery>
{
    public ListDeviceControlBindingsQueryValidator()
    {
        RuleFor(x => x.SortBy).Must((request, keys) => Nerv.IIP.Web.ListSort.TryParse(keys, request.SortOrder, Nerv.IIP.Contracts.IndustrialTelemetry.TelemetryConfigurationSortKeys.Bindings, out _));
        this.AddTenantRules(query => query.OrganizationId, query => query.EnvironmentId);
    }
}

public sealed record DeviceControlBindingListItem(
    DeviceControlChannelBindingId DeviceControlChannelBindingId,
    string OrganizationId,
    string EnvironmentId,
    string DeviceAssetId,
    string ConnectorHostId,
    string InstanceKey,
    bool IsActive,
    string? DisabledReason,
    DateTimeOffset UpdatedAtUtc);

public sealed class ListDeviceControlBindingsQueryHandler(ApplicationDbContext dbContext)
    : IQueryHandler<ListDeviceControlBindingsQuery, PagedListResponse<DeviceControlBindingListItem>>
{
    private static readonly ListSortColumns<DeviceControlChannelBinding> SortColumns = new ListSortColumns<DeviceControlChannelBinding>()
        .Add("connectorHostId", x => x.ConnectorHostId)
        .Add("instanceKey", x => x.InstanceKey)
        .Add("isActive", x => x.IsActive)
        .Add("updatedAtUtc", x => x.UpdatedAtUtc);

    public async Task<PagedListResponse<DeviceControlBindingListItem>> Handle(ListDeviceControlBindingsQuery request, CancellationToken cancellationToken)
    {
        var tenant = TenantScope.From(request.OrganizationId, request.EnvironmentId);
        var page = OffsetPage.From(request.Skip, request.Take);
        var query = dbContext.DeviceControlChannelBindings
            .AsNoTracking()
            .Where(x => x.OrganizationId == tenant.OrganizationId && x.EnvironmentId == tenant.EnvironmentId)
            .Where(x => request.DeviceAssetId == null || x.DeviceAssetId == request.DeviceAssetId || x.DeviceAssetId == request.DeviceAlias)
            .Where(x => request.IsActive == null || x.IsActive == request.IsActive);
        var total = await query.CountAsync(cancellationToken);
        var ordered = SortColumns.Apply(query, request.SortBy, request.SortOrder);
        var stable = ordered is null ? query.OrderBy(x => x.DeviceAssetId) : ordered.ThenBy(x => x.DeviceAssetId);
        var items = await stable
            .Select(x => new DeviceControlBindingListItem(
                x.Id,
                x.OrganizationId,
                x.EnvironmentId,
                x.DeviceAssetId,
                x.ConnectorHostId,
                x.InstanceKey,
                x.IsActive,
                x.DisabledReason,
                x.UpdatedAtUtc))
            .Skip(page.Skip)
            .Take(page.Take)
            .ToArrayAsync(cancellationToken);
        return new PagedListResponse<DeviceControlBindingListItem>(items, total);
    }
}
