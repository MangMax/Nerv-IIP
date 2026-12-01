# Script-Governance:
#   Category: library
#   SideEffects:
#     - Parses and formats PostgreSQL test connection settings
#   Writes:
#     - None
#   Cleanup:
#     - None
#   Requires:
#     - PowerShell 7

Set-StrictMode -Version Latest

function ConvertTo-NervPostgresEnvironment {
    param([Parameter(Mandatory)] [string] $ConnectionString)

    try {
        $builder = [Data.Common.DbConnectionStringBuilder]::new()
        $builder.set_ConnectionString($ConnectionString)
    }
    catch {
        throw 'NERV_IIP_TEST_POSTGRES is not a valid connection string; credentials redacted.'
    }

    $aliases = [ordered]@{
        PGHOST = @('Host', 'Server')
        PGPORT = @('Port')
        PGDATABASE = @('Database', 'Initial Catalog')
        PGUSER = @('Username', 'User ID', 'UserId')
        PGPASSWORD = @('Password', 'Pwd')
    }
    $environment = @{}
    foreach ($target in $aliases.Keys) {
        $value = $null
        foreach ($key in $builder.Keys) {
            foreach ($alias in $aliases[$target]) {
                if ([string]::Equals([string] $key, $alias, [StringComparison]::OrdinalIgnoreCase)) {
                    $value = [string] $builder[[string] $key]
                }
            }
        }
        if ([string]::IsNullOrWhiteSpace($value)) {
            throw "NERV_IIP_TEST_POSTGRES is missing '$target'; credentials redacted."
        }
        $environment[$target] = $value
    }
    return $environment
}

function New-NervPostgresMemberConnectionString {
    param([hashtable] $Environment, [string] $DatabaseName)

    $builder = [Data.Common.DbConnectionStringBuilder]::new()
    $builder['Host'] = $Environment.PGHOST
    $builder['Port'] = $Environment.PGPORT
    $builder['Database'] = $DatabaseName
    $builder['Username'] = $Environment.PGUSER
    $builder['Password'] = $Environment.PGPASSWORD
    return $builder.get_ConnectionString()
}
