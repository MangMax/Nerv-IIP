using Nerv.IIP.Web;
using Microsoft.EntityFrameworkCore;
using Nerv.IIP.Business.BarcodeLabel.Domain.AggregatesModel.LabelTemplateAggregate;
using Nerv.IIP.Business.BarcodeLabel.Web.Application.Queries;

namespace Nerv.IIP.Business.BarcodeLabel.Web.Application.Queries.LabelTemplates;

public sealed record ListLabelTemplatesQuery(
    string OrganizationId,
    string EnvironmentId,
    string? Status,
    int Skip = 0,
    int Take = OffsetPage.DefaultTake,
    string? SortBy = null,
    string? SortOrder = null) : IQuery<LabelTemplateListResult>;

public sealed record LabelTemplateListResult(IReadOnlyCollection<LabelTemplateSummary> Items, int Total);

public sealed record LabelTemplateSummary(
    LabelTemplateId TemplateId,
    string TemplateCode,
    string TemplateName,
    string TemplateFileId,
    string VariableSchemaJson,
    string Status);

public sealed class ListLabelTemplatesQueryValidator : AbstractValidator<ListLabelTemplatesQuery>
{
    public ListLabelTemplatesQueryValidator()
    {
        RuleFor(x => x.SortBy).Must((request, keys) => ListSort.TryParse(keys, request.SortOrder, ListLabelTemplatesQueryHandler.SortColumns.Fields, out _));
        this.AddTenantRules(x => x.OrganizationId, x => x.EnvironmentId);
        RuleFor(x => x.OrganizationId).MaximumLength(100);
        RuleFor(x => x.EnvironmentId).MaximumLength(100);
        RuleFor(x => x.Status).MaximumLength(30);
        RuleFor(x => x.Skip).GreaterThanOrEqualTo(0);
        RuleFor(x => x.Take).InclusiveBetween(1, OffsetPage.MaxTake);
    }
}

public sealed class ListLabelTemplatesQueryHandler(ApplicationDbContext dbContext)
    : IQueryHandler<ListLabelTemplatesQuery, LabelTemplateListResult>
{
    internal static readonly ListSortColumns<LabelTemplate> SortColumns = new ListSortColumns<LabelTemplate>()
        .Add("templateCode", x => x.TemplateCode)
        .Add("templateName", x => x.TemplateName)
        .Add("status", x => x.Status);

    public async Task<LabelTemplateListResult> Handle(ListLabelTemplatesQuery request, CancellationToken cancellationToken)
    {
        var tenant = TenantScope.From(request.OrganizationId, request.EnvironmentId);
        var page = OffsetPage.From(request.Skip, request.Take);
        var status = string.IsNullOrWhiteSpace(request.Status) ? "active" : request.Status.Trim().ToLowerInvariant();
        var query = dbContext.LabelTemplates
            .Where(x => x.OrganizationId == tenant.OrganizationId && x.EnvironmentId == tenant.EnvironmentId);
        if (status != "all") query = query.Where(x => x.Status == status);
        var total = await query.CountAsync(cancellationToken);
        var ordered = SortColumns.Apply(query, request.SortBy, request.SortOrder);
        var items = await (ordered is null ? query.OrderBy(x => x.TemplateCode) : ordered.ThenBy(x => x.TemplateCode))
            .Skip(page.Skip)
            .Take(page.Take)
            .Select(x => new LabelTemplateSummary(x.Id, x.TemplateCode, x.TemplateName, x.TemplateFileId, x.VariableSchemaJson, x.Status))
            .ToArrayAsync(cancellationToken);
        return new LabelTemplateListResult(items, total);
    }
}
