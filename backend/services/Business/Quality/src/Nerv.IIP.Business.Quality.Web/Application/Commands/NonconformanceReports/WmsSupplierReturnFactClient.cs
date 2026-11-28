using System.Net.Http.Headers;
using Nerv.IIP.ServiceAuth;

namespace Nerv.IIP.Business.Quality.Web.Application.Commands.NonconformanceReports;

public interface IWmsSupplierReturnFactClient
{
    Task<bool> HasCompletedReturnAsync(
        string organizationId,
        string environmentId,
        string inspectionRecordId,
        string supplierReturnNo,
        CancellationToken cancellationToken);
}

public sealed class WmsSupplierReturnFactClient(HttpClient httpClient, IInternalServiceTokenProvider tokenProvider)
    : IWmsSupplierReturnFactClient
{
    public async Task<bool> HasCompletedReturnAsync(
        string organizationId,
        string environmentId,
        string inspectionRecordId,
        string supplierReturnNo,
        CancellationToken cancellationToken)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get,
            "/api/business/internal/v1/wms/supplier-returns/completion?"
            + $"organizationId={Uri.EscapeDataString(organizationId)}&environmentId={Uri.EscapeDataString(environmentId)}"
            + $"&inspectionRecordId={Uri.EscapeDataString(inspectionRecordId)}&supplierReturnNo={Uri.EscapeDataString(supplierReturnNo)}");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", tokenProvider.BearerToken);
        using var response = await httpClient.SendAsync(request, cancellationToken);
        response.EnsureSuccessStatusCode();
        var envelope = await response.Content.ReadFromJsonAsync<CompletionResponse>(cancellationToken);
        return envelope is { Success: true, Data: true };
    }

    private sealed record CompletionResponse(bool Success, bool Data);
}
