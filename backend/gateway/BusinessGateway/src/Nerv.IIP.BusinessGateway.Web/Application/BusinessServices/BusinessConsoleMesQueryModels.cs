namespace Nerv.IIP.BusinessGateway.Web.Application.BusinessServices;

public record BusinessConsoleMesListRequest(
    string OrganizationId,
    string EnvironmentId,
    string? Status = null,
    string? Keyword = null,
    string? WorkCenterId = null,
    string? ShiftId = null,
    string? DeviceAssetId = null,
    string? WorkOrderId = null,
    int Skip = 0,
    int Take = 100);

public sealed record BusinessConsoleMesSortedListRequest(
    string OrganizationId,
    string EnvironmentId,
    string? Status = null,
    string? Keyword = null,
    string? WorkCenterId = null,
    string? ShiftId = null,
    string? DeviceAssetId = null,
    string? WorkOrderId = null,
    int Skip = 0,
    int Take = 100,
    string? SortBy = null,
    string? SortOrder = null)
    : BusinessConsoleMesListRequest(OrganizationId, EnvironmentId, Status, Keyword, WorkCenterId, ShiftId, DeviceAssetId, WorkOrderId, Skip, Take);

public sealed record BusinessConsoleMesListWithoutStatusRequest(
    string OrganizationId,
    string EnvironmentId,
    string? Keyword = null,
    string? WorkCenterId = null,
    string? ShiftId = null,
    string? DeviceAssetId = null,
    int Skip = 0,
    int Take = 100,
    string? SortBy = null,
    string? SortOrder = null,
    string? Source = null);

public sealed record BusinessConsoleMesReceiptListRequest(
    string OrganizationId,
    string EnvironmentId,
    string? Status = null,
    string? Keyword = null,
    string? WorkCenterId = null,
    string? ShiftId = null,
    string? DeviceAssetId = null,
    string? WorkOrderId = null,
    int Skip = 0,
    int Take = 100,
    string? SortBy = null,
    string? SortOrder = null);
