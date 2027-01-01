param([Parameter(Mandatory)][string]$Folder)
$ErrorActionPreference = "Stop"
$files = @(Get-ChildItem -LiteralPath $Folder -File)
if (($files | Where-Object Extension -eq '.exe').Count -lt 1 -or
    ($files | Where-Object Extension -eq '.msi').Count -lt 1) { throw "Missing Windows packages" }
$status = Get-MpComputerStatus
if (!$status.AntivirusEnabled -or !$status.AMServiceEnabled) { throw "Defender is unavailable" }
if ($status.AntivirusSignatureAge -ge 1) { Update-MpSignature -ErrorAction Stop }
$status = Get-MpComputerStatus
$status | Format-List AMEngineVersion,AntivirusSignatureVersion,AntivirusSignatureLastUpdated,AntivirusEnabled
if (!$status.AntivirusSignatureVersion -or $status.AntivirusSignatureAge -gt 2) { throw "Outdated definitions" }
$tool = Get-ChildItem "$env:ProgramData\Microsoft\Windows Defender\Platform\*\MpCmdRun.exe" |
    Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (!$tool) { $tool = Get-Item "$env:ProgramFiles\Windows Defender\MpCmdRun.exe" }
$start = (Get-Date).AddSeconds(-5)
foreach ($file in $files) {
    $path = $file.FullName
    $hash = (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash
    $publisher = (Get-AuthenticodeSignature -LiteralPath $path).Status
    Write-Host "$($file.Name) $hash Authenticode=$publisher"
    & $tool.FullName -Scan -ScanType 3 -File $path
    if ($LASTEXITCODE -ne 0) { throw "Defender scan failed or detected a threat in $($file.Name)" }
    if ((Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash -ne $hash) { throw "File changed during scan" }
}
# A zero exit code can also indicate successful remediation.
$alerts = @(Get-MpThreatDetection -ErrorAction Stop | Where-Object { $_.InitialDetectionTime -ge $start })
if ($alerts.Count) {
    $alerts | Format-List ThreatID,InitialDetectionTime,ActionSuccess
    throw "Defender recorded a detection"
}
