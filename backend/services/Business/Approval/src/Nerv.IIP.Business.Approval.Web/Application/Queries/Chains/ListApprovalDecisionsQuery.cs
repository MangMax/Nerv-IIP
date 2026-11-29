using Nerv.IIP.Web;
using Microsoft.EntityFrameworkCore;
using Nerv.IIP.Business.Approval.Domain.AggregatesModel.ApprovalChainAggregate;
using Nerv.IIP.Business.Approval.Web.Application.Validation;

namespace Nerv.IIP.Business.Approval.Web.Application.Queries.Chains;

public sealed record ListApprovalDecisionsQuery(
    string OrganizationId,
    string EnvironmentId,
    string? ChainId,
    string? ActorType,
    string? ActorRef,
    string? Decision,
    string? DocumentType,
    string? DocumentId,
    int Skip,
    int Take,
    string? SortBy = null,
    string? SortOrder = null) : IQuery<ApprovalDecisionListResponse>;

public sealed record ApprovalDecisionListResponse(
    IReadOnlyCollection<ApprovalDecisionListItem> Items,
    int Total);

public sealed record ApprovalDecisionListItem(
    string DecisionId,
    string ChainId,
    int StepNo,
    string ActorType,
    string ActorRef,
    string Decision,
    string? Comment,
    DateTimeOffset DecidedAtUtc,
    string SourceService,
    string DocumentType,
    string DocumentId,
    string? DocumentLineId);

internal sealed class ApprovalDecisionRow
{
    public required ApprovalChain Chain { get; init; }
    public required ApprovalDecision Decision { get; init; }
}

internal static class ApprovalDecisionOrdering
{
    public static readonly ListSortColumns<ApprovalDecisionRow> Columns = new ListSortColumns<ApprovalDecisionRow>()
        .Add("documentId", x => x.Chain.DocumentReference.DocumentId)
        .Add("decision", x => x.Decision.Decision)
        .Add("actorRef", x => x.Decision.ActorRef)
        .Add("decidedAtUtc", x => x.Decision.DecidedAtUtc);
}

public sealed class ListApprovalDecisionsQueryValidator : AbstractValidator<ListApprovalDecisionsQuery>
{
    public ListApprovalDecisionsQueryValidator()
    {
        RuleFor(x => x.SortBy).Must((request, keys) =>
            ListSort.TryParse(keys, request.SortOrder, ApprovalDecisionOrdering.Columns.Fields, out _));
        RuleFor(x => x.OrganizationId).RequiredApprovalCode(100);
        RuleFor(x => x.EnvironmentId).RequiredApprovalCode(100);
        RuleFor(x => x.ChainId)
            .MaximumLength(150)
            .Must(value => string.IsNullOrWhiteSpace(value) || Guid.TryParse(value, out _))
            .WithMessage("审批链 ID 必须是合法的 GUID。");
        RuleFor(x => x.ActorType).MaximumLength(50);
        RuleFor(x => x.ActorRef).MaximumLength(150);
        RuleFor(x => x.Decision).MaximumLength(50);
        RuleFor(x => x.DocumentType).MaximumLength(100);
        RuleFor(x => x.DocumentId).MaximumLength(150);
        RuleFor(x => x.Skip).GreaterThanOrEqualTo(0);
        RuleFor(x => x.Take).InclusiveBetween(1, 500);
    }
}

public sealed class ListApprovalDecisionsQueryHandler(ApplicationDbContext dbContext)
    : IQueryHandler<ListApprovalDecisionsQuery, ApprovalDecisionListResponse>
{
    public async Task<ApprovalDecisionListResponse> Handle(ListApprovalDecisionsQuery request, CancellationToken cancellationToken)
    {
        var query = dbContext.ApprovalChains
            .AsNoTracking()
            .Where(x => x.OrganizationId == request.OrganizationId && x.EnvironmentId == request.EnvironmentId);

        if (!string.IsNullOrWhiteSpace(request.ChainId))
        {
            var chainId = new ApprovalChainId(Guid.Parse(request.ChainId));
            query = query.Where(x => x.Id == chainId);
        }

        if (!string.IsNullOrWhiteSpace(request.DocumentType))
        {
            query = query.Where(x => x.DocumentReference.DocumentType == request.DocumentType);
        }

        if (!string.IsNullOrWhiteSpace(request.DocumentId))
        {
            query = query.Where(x => x.DocumentReference.DocumentId == request.DocumentId);
        }

        var decisions = query.SelectMany(
            chain => chain.Decisions,
            (chain, decision) => new ApprovalDecisionRow
            {
                Chain = chain,
                Decision = decision,
            });

        if (!string.IsNullOrWhiteSpace(request.ActorType))
        {
            decisions = decisions.Where(x => x.Decision.ActorType == request.ActorType);
        }

        if (!string.IsNullOrWhiteSpace(request.ActorRef))
        {
            decisions = decisions.Where(x => x.Decision.ActorRef == request.ActorRef);
        }

        if (!string.IsNullOrWhiteSpace(request.Decision))
        {
            decisions = decisions.Where(x => x.Decision.Decision == request.Decision);
        }

        var total = await decisions.CountAsync(cancellationToken);
        var ordered = ApprovalDecisionOrdering.Columns.Apply(decisions, request.SortBy, request.SortOrder)
            ?? decisions.OrderByDescending(x => x.Decision.DecidedAtUtc);
        var items = await ordered
            .ThenByDescending(x => x.Decision.Id)
            .Skip(request.Skip)
            .Take(request.Take)
            .Select(x => new ApprovalDecisionListItem(
                x.Decision.Id.ToString(),
                x.Chain.Id.ToString(),
                x.Decision.StepNo,
                x.Decision.ActorType,
                x.Decision.ActorRef,
                x.Decision.Decision,
                x.Decision.Comment,
                x.Decision.DecidedAtUtc,
                x.Chain.DocumentReference.SourceService,
                x.Chain.DocumentReference.DocumentType,
                x.Chain.DocumentReference.DocumentId,
                x.Chain.DocumentReference.DocumentLineId))
            .ToArrayAsync(cancellationToken);

        return new ApprovalDecisionListResponse(items, total);
    }
}
