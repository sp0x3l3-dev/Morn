param([Parameter(Mandatory)][string]$Folder)
$ErrorActionPreference = "Stop"
. "$PSScriptRoot/defender-result.ps1"
$files = @(Get-ChildItem -LiteralPath $Folder -File)
if (($files | Where-Object Extension -eq '.exe').Count -ne 1 -or
    ($files | Where-Object Extension -eq '.msi').Count -ne 1) { throw "Missing Windows packages" }
$status = Get-MpComputerStatus
if (!$status.AntivirusEnabled -or !$status.AMServiceEnabled) { throw "Defender is unavailable" }
$status | Format-List AMEngineVersion,AntivirusSignatureVersion,AntivirusSignatureLastUpdated,AntivirusEnabled
if ($status.AntivirusSignatureAge -ge 1) {
    try { Update-MpSignature -UpdateSource MMPC -ErrorAction Stop }
    catch { Write-Warning "Definition update interrupted. Checking service and definitions again." }
    # The platform updater may restart its service during the installation.
    for ($i=0; $i -lt 8; $i++) {
        Start-Sleep -Seconds 6
        $status = Get-MpComputerStatus -ErrorAction SilentlyContinue
        if ($status.AntivirusEnabled -and $status.AMServiceEnabled -and $status.AntivirusSignatureAge -lt 1) { break }
    }
}
$status = Get-MpComputerStatus
if (!$status.AntivirusEnabled -or !$status.AMServiceEnabled) { throw "Defender is unavailable" }
$status | Format-List AMEngineVersion,AntivirusSignatureVersion,AntivirusSignatureLastUpdated,AntivirusEnabled
if (!$status.AntivirusSignatureVersion -or $status.AntivirusSignatureAge -gt 2) { throw "Outdated definitions" }
$tool = Get-ChildItem "$env:ProgramData\Microsoft\Windows Defender\Platform\*\MpCmdRun.exe" |
    Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (!$tool) { $tool = Get-Item "$env:ProgramFiles\Windows Defender\MpCmdRun.exe" }
$start = (Get-Date).AddSeconds(-5)
$unpacked = Join-Path $env:RUNNER_TEMP "morn-scan"
$setup = $files | Where-Object Extension -eq '.exe' | Select-Object -First 1
& 7z x -y "-o$unpacked" $setup.FullName
if ($LASTEXITCODE -ne 0) { throw "Cannot inspect installer contents" }
$files += Get-ChildItem -LiteralPath $unpacked -File -Recurse
if (!(Test-Path -LiteralPath (Join-Path $unpacked "morn.exe") -PathType Leaf)) { throw "Missing launcher payload" }
foreach ($file in $files) {
    $path = $file.FullName
    $hash = (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash
    $publisher = (Get-AuthenticodeSignature -LiteralPath $path).Status
    Write-Host "$($file.Name) $hash Authenticode=$publisher"
    # Microsoft's report-only custom scan includes archives and ignores
    # exclusions on hosted build directories. It changes no protection settings.
    $report = & $tool.FullName -Scan -ScanType 3 -File $path -DisableRemediation 2>&1
    $code = $LASTEXITCODE
    $report | Write-Host
    if (!(Test-CompletedScan -Report $report -Code $code -Path $path)) {
        throw "Defender scan failed or detected a threat in $($file.Name)"
    }
    if ((Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash -ne $hash) { throw "File changed during scan" }
}
# A zero exit code can also indicate successful remediation.
$alerts = @(Get-MpThreatDetection -ErrorAction Stop | Where-Object { $_.InitialDetectionTime -ge $start })
if ($alerts.Count) {
    $alerts | Format-List ThreatID,InitialDetectionTime,ActionSuccess
    throw "Defender recorded a detection"
}
