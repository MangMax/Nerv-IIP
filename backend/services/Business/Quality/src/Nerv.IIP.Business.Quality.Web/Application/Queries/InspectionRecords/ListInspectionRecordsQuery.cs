using Nerv.IIP.Web;
using Nerv.IIP.Contracts.Quality;
using Microsoft.EntityFrameworkCore;
using Nerv.IIP.Business.Quality.Domain.AggregatesModel.CorrectiveActionAggregate;
using Nerv.IIP.Business.Quality.Domain.AggregatesModel.InspectionRecordAggregate;
using Nerv.IIP.Business.Quality.Web.Application.Queries;

namespace Nerv.IIP.Business.Quality.Web.Application.Queries.InspectionRecords;

public sealed record InspectionRecordResponse(
    InspectionRecordId InspectionRecordId,
    string OrganizationId,
    string EnvironmentId,
    string SourceType,
    string SourceService,
    string SourceDocumentId,
    string SkuCode,
    decimal InspectedQuantity,
    string? BatchNo,
    string? SerialNo,
    string? UomCode,
    string? SiteCode,
    string? LocationCode,
    string? SourceQualityStatus,
    string? OwnerType,
    string? OwnerId,
    string Result,
    string? DispositionReason,
    IReadOnlyCollection<string> DispositionAttachmentFileIds,
    IReadOnlyCollection<InspectionResultLineResponse> ResultLines,
    DateTime CreatedAtUtc,
    // 详情读补充：回链的 NCR id（记录 → NCR 双向互查）；列表投影不需要，保持 null。
    string? NonconformanceReportId = null,
    int AttemptNumber = 1,
    InspectionRecordId? ReinspectionOfInspectionRecordId = null);

public sealed record InspectionResultLineResponse(
    string CharacteristicCode,
    string ObservedValue,
    decimal? MeasuredValue,
    string? UnitCode,
    string Result,
    string? DefectReason,
    decimal? DefectQuantity,
    IReadOnlyCollection<string> AttachmentFileIds);

public sealed record ListInspectionRecordsResponse(IReadOnlyCollection<InspectionRecordResponse> Items, int Total);

public sealed record ListInspectionRecordsQuery(
    string OrganizationId,
    string EnvironmentId,
    string? SourceService,
    string? SourceDocumentId,
    string? SourceType,
    string? SkuCode,
    string? Result,
    int Skip = 0,
    int Take = OffsetPage.DefaultTake,
    Guid? CapaId = null,
    Guid? NcrId = null,
    string? SortBy = null,
    string? SortOrder = null) : IQuery<ListInspectionRecordsResponse>;

public sealed class ListInspectionRecordsQueryValidator : AbstractValidator<ListInspectionRecordsQuery>
{
    public ListInspectionRecordsQueryValidator()
    {
        RuleFor(x => x.SortBy).Must((request, keys) => ListSort.TryParse(keys, request.SortOrder, QualityLedgerSortKeys.InspectionRecord, out _));
        this.AddTenantRules(x => x.OrganizationId, x => x.EnvironmentId);
        this.AddOffsetPageRules(x => x.Skip, x => x.Take);
    }
}

public sealed class ListInspectionRecordsQueryHandler(ApplicationDbContext dbContext)
    : IQueryHandler<ListInspectionRecordsQuery, ListInspectionRecordsResponse>
{
    private static readonly ListSortColumns<InspectionRecord> SortColumns = new ListSortColumns<InspectionRecord>()
        .Add("sourceDocumentId", x => x.SourceDocumentId)
        .Add("skuCode", x => x.SkuCode)
        .Add("status", x => x.Result);

    public async Task<ListInspectionRecordsResponse> Handle(ListInspectionRecordsQuery request, CancellationToken cancellationToken)
    {
        var tenant = TenantScope.From(request.OrganizationId, request.EnvironmentId);
        var page = OffsetPage.From(request.Skip, request.Take);
        var query = dbContext.InspectionRecords
            .AsNoTracking()
            .Include(x => x.ResultLines)
            .Where(x => x.OrganizationId == tenant.OrganizationId && x.EnvironmentId == tenant.EnvironmentId);

        if (!string.IsNullOrWhiteSpace(request.SourceService))
        {
            query = query.Where(x => x.SourceService == request.SourceService);
        }

        if (!string.IsNullOrWhiteSpace(request.SourceDocumentId))
        {
            query = query.Where(x => x.SourceDocumentId == request.SourceDocumentId);
        }

        if (!string.IsNullOrWhiteSpace(request.SourceType))
        {
            query = query.Where(x => x.SourceType == request.SourceType);
        }

        if (!string.IsNullOrWhiteSpace(request.SkuCode))
        {
            query = query.Where(x => x.SkuCode == request.SkuCode);
        }

        if (!string.IsNullOrWhiteSpace(request.Result))
        {
            query = query.Where(x => x.Result == request.Result);
        }

        if (request.CapaId is { } capaId)
        {
            var id = new CorrectiveActionId(capaId);
            var sourceNcrId = await dbContext.CorrectiveActions.AsNoTracking()
                .Where(x => x.Id == id && x.OrganizationId == tenant.OrganizationId && x.EnvironmentId == tenant.EnvironmentId)
                .Select(x => new { x.SourceNcrId })
                .SingleOrDefaultAsync(cancellationToken);
            if (sourceNcrId is null)
            {
                return new ListInspectionRecordsResponse([], 0);
            }

            var capaReference = id.ToString();
            var ncrReference = sourceNcrId.SourceNcrId;
            var reinspections = await CapaReinspectionEvidence.FindPassedAsync(dbContext, tenant.OrganizationId, tenant.EnvironmentId, ncrReference, cancellationToken);
            query = reinspections.Count == 0
                ? query.Where(x => x.SourceDocumentId == capaReference || x.SourceDocumentId == ncrReference)
                : query.Where(x => x.SourceDocumentId == capaReference || x.SourceDocumentId == ncrReference || reinspections.Contains(x.Id));
        }

        if (request.NcrId is { } ncrId)
        {
            var reference = ncrId.ToString();
            query = query.Where(x => x.SourceDocumentId == reference);
        }

        var total = await query.CountAsync(cancellationToken);
        var ordered = SortColumns.Apply(query, request.SortBy, request.SortOrder) ?? query.OrderByDescending(x => x.CreatedAtUtc);
        var items = await ordered.ThenBy(x => x.Id)
            .Skip(page.Skip)
            .Take(page.Take)
            .Select(x => new InspectionRecordResponse(
                x.Id,
                x.OrganizationId,
                x.EnvironmentId,
                x.SourceType,
                x.SourceService,
                x.SourceDocumentId,
                x.SkuCode,
                x.InspectedQuantity,
                x.BatchNo,
                x.SerialNo,
                x.UomCode,
                x.SiteCode,
                x.LocationCode,
                x.SourceQualityStatus,
                x.OwnerType,
                x.OwnerId,
                x.Result,
                x.DispositionReason,
                x.DispositionAttachmentFileIds,
                x.ResultLines.Select(line => new InspectionResultLineResponse(
                    line.CharacteristicCode,
                    line.ObservedValue,
                    line.MeasuredValue,
                    line.UnitCode,
                    line.Result,
                    line.DefectReason,
                    line.DefectQuantity,
                    line.AttachmentFileIds)).ToArray(),
                x.CreatedAtUtc,
                null,
                x.AttemptNumber,
                x.ReinspectionOfInspectionRecordId))
            .ToListAsync(cancellationToken);

        return new ListInspectionRecordsResponse(items, total);
    }
}
