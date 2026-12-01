using System.Security.Cryptography;
using Nerv.IIP.Caching;

namespace Nerv.IIP.Caching.Tests;

public sealed class CacheKeyTests
{
    [Fact]
    public void Gateway_list_key_preserves_the_v1_web_json_fingerprint()
    {
        var query = new { OrganizationId = "租户", PageSize = 10, Filter = (string?)null };
        var expectedHash = Convert.ToHexStringLower(SHA256.HashData(
            """{"organizationId":"\u79DF\u6237","pageSize":10,"filter":null}"""u8));

        var key = NervIipCacheKeys.GatewayInstanceList("org", "prod", NervIipCacheKeys.HashQuery(query));

        Assert.Equal($"gateway:instance-list:org:prod:query:{expectedHash}:v1", key);
    }
}
