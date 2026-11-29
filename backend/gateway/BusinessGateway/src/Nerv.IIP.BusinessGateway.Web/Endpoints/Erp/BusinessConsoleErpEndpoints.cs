using Nerv.IIP.Contracts.Erp;
using Nerv.IIP.Web;
using FastEndpoints;
using FluentValidation;
using Nerv.IIP.BusinessGateway.Web.Application.Auth;
using Nerv.IIP.BusinessGateway.Web.Application.BusinessServices;
using Nerv.IIP.BusinessGateway.Web.Application.OpenApi;
using Nerv.IIP.ServiceAuth;

namespace Nerv.IIP.BusinessGateway.Web.Endpoints.Erp;

[Tags("Business Console ERP")]
[HttpGet("/api/business-console/v1/erp/procurement/purchase-orders")]
[BusinessGatewayOperationId("listBusinessConsoleErpPurchaseOrders")]
public sealed class ListBusinessConsoleErpPurchaseOrdersEndpoint(
    IBusinessGatewayAuthorizationClient auth,
    IBusinessErpClient erp,
    IInternalServiceTokenProvider tokenProvider)
    : AuthorizedBusinessProxyEndpoint<BusinessConsoleErpPurchaseOrderListRequest, BusinessConsoleErpPurchaseOrderListResponse>(
        auth,
        BusinessGatewayPermissions.ErpProcurementRead)
{
    protected override string OrganizationId(BusinessConsoleErpPurchaseOrderListRequest request) => request.OrganizationId;

    protected override string EnvironmentId(BusinessConsoleErpPurchaseOrderListRequest request) => request.EnvironmentId;

    protected override Task<BusinessConsoleErpPurchaseOrderListResponse> ForwardAsync(
        BusinessConsoleErpPurchaseOrderListRequest request,
        string bearerToken,
        CancellationToken cancellationToken) =>
        erp.ListPurchaseOrdersAsync(tokenProvider.BearerToken, request, cancellationToken);
}

public sealed class BusinessConsoleErpContextRequestValidator : Validator<BusinessConsoleErpContextRequest>
{
    public BusinessConsoleErpContextRequestValidator()
    {
        RuleFor(x => x.OrganizationId).NotEmpty().MaximumLength(100);
        RuleFor(x => x.EnvironmentId).NotEmpty().MaximumLength(100);
    }
}

public sealed class BusinessConsoleErpListRequestValidator : Validator<BusinessConsoleErpListRequest>
{
    public BusinessConsoleErpListRequestValidator()
    {
        RuleFor(x => x.OrganizationId).NotEmpty().MaximumLength(100);
        RuleFor(x => x.EnvironmentId).NotEmpty().MaximumLength(100);
        RuleFor(x => x.Status).MaximumLength(100);
        RuleFor(x => x.Keyword).MaximumLength(200);
        RuleFor(x => x.Skip).GreaterThanOrEqualTo(0);
        RuleFor(x => x.Take).GreaterThanOrEqualTo(0).LessThanOrEqualTo(500);
    }
}

public sealed class BusinessConsoleErpPurchaseOrderListRequestValidator : Validator<BusinessConsoleErpPurchaseOrderListRequest>
{
    public BusinessConsoleErpPurchaseOrderListRequestValidator()
    {
        Include(new BusinessConsoleErpListRequestValidator());
        RuleFor(x => x.SortBy).Must((request, keys) => ListSort.TryParse(keys, request.SortOrder, PurchaseOrderSort.Fields, out _));
    }
}

public sealed class BusinessConsoleErpSortedListRequestValidator : Validator<BusinessConsoleErpSortedListRequest>
{
    public BusinessConsoleErpSortedListRequestValidator() => Include(new BusinessConsoleErpListRequestValidator());
}
