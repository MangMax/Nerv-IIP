using Nerv.IIP.BusinessGateway.Web.Application.BusinessServices;
using Nerv.IIP.BusinessGateway.Web.Endpoints.Telemetry;

namespace Nerv.IIP.BusinessGateway.Web.Tests;

public sealed class TelemetryConfigurationDeviceReferenceTests
{
    [Theory]
    [InlineData(true, "org-001", true)]
    [InlineData(false, "org-001", false)]
    [InlineData(true, "another-organization", false)]
    public async Task Device_code_adds_only_the_authorized_verified_alias(bool allowed, string resolvedOrg, bool includesAlias)
    {
        const string id = "019bfa77-2fba-74b4-858e-fb8481931200";
        const string permission = "business.iiot.telemetry.read";
        var masterData = new RecordingMasterDataClient
        {
            ResolveReferencesFactory = _ => new([
                new("device-asset", "DEV-01", true, true, "练习设备", "v1", "", id, "DEV-01", resolvedOrg, "dev")])
        };
        var auth = new FakeBusinessGatewayAuthorizationClient(requirement =>
            allowed && requirement.PermissionCode == permission && requirement.ResourceId == id &&
            requirement.ResourceType == "device-asset" && requirement.OrganizationId == "org-001" &&
            requirement.EnvironmentId == "dev");
        var result = await TelemetryConfigurationDeviceReference.ResolveAliasAsync(
            masterData, "internal", auth, "user", permission, "org-001", "dev", "DEV-01", CancellationToken.None);
        Assert.Equal(includesAlias ? id : null, result);
    }
}
