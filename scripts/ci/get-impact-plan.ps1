# Script-Governance:
#   Category: check
#   SideEffects:
#     - Reads a caller-provided Git diff when explicit changed paths are not supplied
#     - Writes the impact-plan JSON artifact and optional GitHub output/summary files
#   Writes:
#     - .ryugi/artifacts/ci-impact-plan/**
#     - Caller-provided GitHub output and step-summary files
#   Cleanup:
#     - None required; outputs are bounded files owned by the current CI run
#   Requires:
#     - PowerShell 7
#     - Git

[CmdletBinding(DefaultParameterSetName = 'Paths')]
param(
    [Parameter(Mandatory, ParameterSetName = 'Paths')] [AllowEmptyCollection()] [string[]] $ChangedPaths,
    [Parameter(Mandatory, ParameterSetName = 'Diff')] [ValidatePattern('^[0-9a-fA-F]{40}$')] [string] $BaseSha,
    [Parameter(Mandatory, ParameterSetName = 'Diff')] [ValidatePattern('^[0-9a-fA-F]{40}$')] [string] $HeadSha,
    [Parameter(ParameterSetName = 'Diff')] [ValidateSet('MergeBase', 'Range')] [string] $DiffMode = 'MergeBase',
    [string] $OutputPath = '.ryugi/artifacts/ci-impact-plan/impact-plan.json',
    [string] $GitHubOutputPath = $env:GITHUB_OUTPUT,
    [string] $StepSummaryPath = $env:GITHUB_STEP_SUMMARY
)

$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
. (Join-Path $repoRoot 'scripts/lib/ScriptAutomation.ps1')
. (Join-Path $repoRoot 'scripts/lib/CiImpactPlan.ps1')
. (Join-Path $repoRoot 'scripts/lib/BackendShardModulePlan.ps1')

if ([string]::Equals($PSCmdlet.ParameterSetName, 'Diff', [StringComparison]::Ordinal)) {
    $range = if ([string]::Equals($DiffMode, 'MergeBase', [StringComparison]::Ordinal)) { "$BaseSha...$HeadSha" } else { "$BaseSha..$HeadSha" }
    $diff = Invoke-NativeCommandOutput `
        -Command 'git' `
        -Arguments @('diff', '--name-only', '--no-renames', '--diff-filter=ACMRD', $range, '--') `
        -WorkingDirectory $repoRoot `
        -Name 'resolve-ci-impact-changed-paths'
    $ChangedPaths = @($diff.Stdout -split "`r?`n" | Where-Object { -not [string]::IsNullOrWhiteSpace($_) })
}

$plan = Get-NervCiImpactPlan -ChangedPaths $ChangedPaths
# Only backend-triggering paths constrain the backend plan. Frontend/doc changes may coexist.
$backendReasons = @(if ($plan.backend) { $plan.reasons.backend })
$canNarrow = $backendReasons.Count -gt 0 -and -not $plan.redis_cap
$productionChange = $false
$changedProjects = [Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
foreach ($reason in $backendReasons) {
    if ($reason -cnotmatch '^changed:(backend/services/Business/[^/]+/(src|tests)/([^/]+))/[^:]+\.cs$') {
        $canNarrow = $false
        break
    }
    $project = "$($Matches[1])/$($Matches[3]).csproj"
    if (-not (Test-Path -LiteralPath (Join-Path $repoRoot $project) -PathType Leaf)) {
        $canNarrow = $false
        break
    }
    $productionChange = $productionChange -or [string]::Equals($Matches[2], 'src', [StringComparison]::Ordinal)
    [void]$changedProjects.Add($project)
}
$manifest = Get-Content -LiteralPath (Join-Path $repoRoot 'scripts/config/backend-test-shards.json') -Raw | ConvertFrom-Json
$selected = [ordered]@{}
foreach ($shard in $manifest.fastShards) {
    $selected[$shard.evidenceLane.Replace('-', '_')] = $plan.backend
}
if ($canNarrow) {
    $moduleShards = @(Get-NervBackendShardModulePlan -RepositoryRoot $repoRoot -BusinessServices @($plan.business_services) -ChangedProjects @($changedProjects))
    # A project outside the tracked graph (e.g. a new assembly) forces all shards.
    $covered = [Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
    foreach ($shard in $moduleShards) {
        foreach ($match in $shard.matching_projects) { $covered.UnionWith([string[]]$match.affected_projects) }
    }
    if ($covered.SetEquals($changedProjects)) {
        foreach ($shard in $moduleShards) {
            # Gateway integration, acceptance and performance suites include runtime-only calls.
            $runtimeConsumer = $productionChange -and ($shard.owns_module -or [Array]::IndexOf([string[]]@('business-gateway', 'business-core-a'), [string]$shard.shard) -ge 0)
            $selected[$shard.output] = $runtimeConsumer -or $shard.unresolved_projects.Count -gt 0 -or @($shard.matching_projects | Where-Object { $_.affected_projects.Count -gt 0 }).Count -gt 0
        }
    }
    $plan | Add-Member -NotePropertyName backend_module_shards -NotePropertyValue $moduleShards
}
$plan | Add-Member -NotePropertyName backend_fast_shards -NotePropertyValue $selected
$resolvedOutputPath = if ([IO.Path]::IsPathRooted($OutputPath)) { $OutputPath } else { Join-Path $repoRoot $OutputPath }
$outputDirectory = Split-Path -Parent $resolvedOutputPath
[IO.Directory]::CreateDirectory($outputDirectory) | Out-Null
$json = $plan | ConvertTo-Json -Depth 20
[IO.File]::WriteAllText($resolvedOutputPath, "$json`n", [Text.UTF8Encoding]::new($false))

if (-not [string]::IsNullOrWhiteSpace($GitHubOutputPath)) {
    $outputLines = [Collections.Generic.List[string]]::new()
    foreach ($property in @($plan.PSObject.Properties | Where-Object { $_.Value -is [bool] })) {
        $outputLines.Add("$($property.Name)=$(([string]$property.Value).ToLowerInvariant())")
    }
    foreach ($entry in $selected.GetEnumerator()) {
        $outputLines.Add("$($entry.Key)=$(([string]$entry.Value).ToLowerInvariant())")
    }
    $outputLines.Add("business_services=$(ConvertTo-Json -InputObject @($plan.business_services) -Compress)")
    $outputLines.Add("plan_path=$OutputPath")
    [IO.File]::AppendAllLines($GitHubOutputPath, $outputLines, [Text.UTF8Encoding]::new($false))
}

if (-not [string]::IsNullOrWhiteSpace($StepSummaryPath)) {
    $summary = [Text.StringBuilder]::new()
    [void]$summary.AppendLine('## CI impact plan')
    [void]$summary.AppendLine()
    [void]$summary.AppendLine('NERV-668 routes Backend Tests, Connector Host Tests, Script Governance, and OpenAPI/api-client Drift; NERV-688 routes PostgreSQL Provider Tests and Redis/CAP Transport Tests; NERV-685 derives governed frontend workspace shards.')
    [void]$summary.AppendLine()
    [void]$summary.AppendLine('| Signal | Selected | Reason |')
    [void]$summary.AppendLine('| --- | --- | --- |')
    foreach ($property in @($plan.PSObject.Properties | Where-Object { $_.Value -is [bool] })) {
        $reason = if ($property.Value) { @($plan.reasons.PSObject.Properties[$property.Name].Value) -join '<br>' } else { 'no matching changed path' }
        [void]$summary.AppendLine("| ``$($property.Name)`` | ``$(([string]$property.Value).ToLowerInvariant())`` | $reason |")
    }
    [void]$summary.AppendLine()
    [void]$summary.AppendLine("Business services: ``$(@($plan.business_services) -join ', ')``")
    foreach ($shard in $manifest.fastShards) {
        $selectedForPr = $selected[$shard.evidenceLane.Replace('-', '_')]
        [void]$summary.AppendLine("- $($shard.jobName): PR selected = $selectedForPr")
    }
    if ($plan.PSObject.Properties['backend_module_shards']) {
        [void]$summary.AppendLine()
        [void]$summary.AppendLine('Fast shard project references:')
        foreach ($shard in $plan.backend_module_shards) {
            $projects = @($shard.matching_projects | ForEach-Object {
                "$([IO.Path]::GetFileNameWithoutExtension($_.project)) [$($_.modules -join ', ')]"
            }) -join ', '
            $unresolved = @($shard.unresolved_projects | ForEach-Object { [IO.Path]::GetFileNameWithoutExtension($_) }) -join ', '
            [void]$summary.AppendLine("- $($shard.shard): $projects; unresolved references: $unresolved")
        }
    }
    [IO.File]::AppendAllText($StepSummaryPath, $summary.ToString(), [Text.UTF8Encoding]::new($false))
}

Write-Output "CI impact plan written to $resolvedOutputPath"
