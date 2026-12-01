using Microsoft.EntityFrameworkCore;
using Nerv.IIP.Business.Quality.Domain.AggregatesModel.InspectionRecordAggregate;
using Nerv.IIP.Business.Quality.Domain.AggregatesModel.NonconformanceReportAggregate;
using Nerv.IIP.Business.Quality.Infrastructure;

namespace Nerv.IIP.Business.Quality.Web.Application.Queries.InspectionRecords;

internal static class CapaReinspectionEvidence
{
    public static async Task<List<InspectionRecordId>> FindPassedAsync(
        ApplicationDbContext db, string organizationId, string environmentId,
        string? sourceNcrId, CancellationToken cancellationToken)
    {
        if (!Guid.TryParse(sourceNcrId, out var ncrGuid))
        {
            return [];
        }

        var ncrId = new NonconformanceReportId(ncrGuid);
        var originalId = await db.NonconformanceReports.AsNoTracking()
            .Where(ncr => ncr.Id == ncrId && ncr.OrganizationId == organizationId && ncr.EnvironmentId == environmentId)
            .Select(ncr => ncr.SourceInspectionRecordId).SingleOrDefaultAsync(cancellationToken);
        if (originalId is null)
        {
            return [];
        }

        var scoped = db.InspectionRecords.AsNoTracking()
            .Where(record => record.OrganizationId == organizationId && record.EnvironmentId == environmentId);
        var origin = await scoped.Where(record => record.Id == originalId && record.Result != InspectionRecordResults.Passed)
            .Select(record => new { record.SkuCode, record.SourceType, record.SourceService, record.SourceDocumentId, record.SourceDocumentLineId })
            .SingleOrDefaultAsync(cancellationToken);
        if (origin is null)
        {
            return [];
        }

        var attempts = await scoped
            .Where(record => record.ReinspectionOfInspectionRecordId != null &&
                record.SkuCode == origin.SkuCode && record.SourceType == origin.SourceType &&
                record.SourceService == origin.SourceService && record.SourceDocumentId == origin.SourceDocumentId &&
                record.SourceDocumentLineId == origin.SourceDocumentLineId)
            .OrderBy(record => record.AttemptNumber)
            .Select(record => new { record.Id, Parent = record.ReinspectionOfInspectionRecordId!, record.Result })
            .ToListAsync(cancellationToken);

        // A reinspection's attempt number is exactly one greater than its parent's.
        var lineage = new HashSet<InspectionRecordId> { originalId };
        var passed = new List<InspectionRecordId>();
        foreach (var attempt in attempts)
        {
            if (lineage.Contains(attempt.Parent))
            {
                lineage.Add(attempt.Id);
                if (attempt.Result == InspectionRecordResults.Passed)
                {
                    passed.Add(attempt.Id);
                }
            }
        }

        return passed;
    }
}
