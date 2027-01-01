# Run using Windows PowerShell 5.1. All Minecraft and GitHub calls are mocked.
$ErrorActionPreference = 'Stop'
$source = [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'Morn-Coins.cmd'))
$code = $source.Split([string[]]@('# POWERSHELL' + ' START'), 2, [StringSplitOptions]::None)[1]
. ([scriptblock]::Create($code.Substring(0, $code.IndexOf('try { Start-MornSender }'))))
$script:raw = [IO.File]::ReadAllText((Join-Path $PSScriptRoot '../live/coins.json'))
$initial = @((ConvertFrom-Json $script:raw).gifts).Count
$script:puts = 0
$script:answer = 'SEND'
$script:lost = $false
function Read-Host { return $script:answer }
function Invoke-RestMethod {
    param($Uri,$TimeoutSec,$MaximumRedirection)
    if ($Uri -notlike 'https://api.minecraftservices.com/minecraft/profile/lookup/name/Demo_123') { throw 'Unknown player' }
    return @{name='Demo_123';id='00112233445546778899AABBCCDDEEFF'}
}
$script:signedIn = $true
function Start-Process { param($FilePath) $script:opened = $FilePath }
function gh {
    if ($args -contains 'auth') {
        if ($args -contains 'login') { throw 'Unexpected sign-in' }
        $global:LASTEXITCODE = [int](!$script:signedIn)
        return
    }
    $global:LASTEXITCODE = 0
    if ($args -contains 'PUT') {
        if (!($args -contains 'repos/sp0x3l3-dev/Morn/contents/live/coins.json')) { throw 'Wrong write path' }
        $request = ($input | Out-String) | ConvertFrom-Json
        if ($request.branch -ne 'main' -or $request.sha -ne 'oldhash') { throw 'Missing concurrency guard' }
        $script:puts++
        $script:raw = $utf8.GetString([Convert]::FromBase64String($request.content))
        if ($script:lost) { $global:LASTEXITCODE = 1 }
        return
    }
    if (!($args -contains 'repos/sp0x3l3-dev/Morn/contents/live/coins.json?ref=main')) { throw 'Wrong read path' }
    return @{encoding='base64';sha='oldhash';content=[Convert]::ToBase64String($utf8.GetBytes($script:raw))} | ConvertTo-Json -Compress
}

foreach ($bad in @('0','-4','1.5','1;echo','2e3','2147483648','')) {
    $failed = $false
    try { Send-MornGift 'Demo_123' $bad } catch { $failed = $true }
    if (!$failed) { throw 'Invalid amount accepted' }
}
foreach ($badName in @('UnknownName','a&b','', 'abcdefghijklmnopq')) {
    $failed = $false
    try { Send-MornGift $badName '2' } catch { $failed = $true }
    if (!$failed) { throw 'Invalid name accepted' }
}
$script:answer = 'no'
Send-MornGift 'demo_123' '45'
if ($script:puts -ne 0) { throw 'Unconfirmed write' }
$script:answer = 'SEND'
Send-MornGift 'Demo_123' '45'
$script:lost = $true
Send-MornGift 'Demo_123' '46'
$final = (ConvertFrom-Json $script:raw).gifts
if ($script:puts -ne 2 -or $final.Count -ne ($initial + 2)) { throw 'A gift was lost or repeated' }
if ($final[-1].id -eq $final[-2].id -or $final[-1].coins -ne 46 -or $final[-2].coins -ne 45) { throw 'Incorrect gifts' }
if ($final[-1].target -cne '4c5ca893a6193fde3c2bebbd16ad272794790078277b96b50e3ef735e88dbe45') { throw 'Incorrect recipient' }
if ($script:raw -match 'Demo_123|00112233445546778899aabbccddeeff') { throw 'Unexpected profile identifier' }
$script:signedIn = $false
Send-MornGift 'Demo_123' '72'
if ($script:puts -ne 2 -or !($script:opened -cmatch '^https://github[.]com/sp0x3l3-dev/Morn/new/main/live/inbox[?]filename=([a-f0-9]{32})[.]json&value=(.+)$')) { throw 'Incorrect browser handoff' }
$pending = [Uri]::UnescapeDataString($Matches[2]) | ConvertFrom-Json
if ($pending.id -ne $Matches[1] -or $pending.target -ne $final[-1].target -or $pending.coins -ne 72) { throw 'Wrong prefilled receipt' }
Write-Host 'Sender tests passed'

# Execute the real cmd header (including a space in its path) and only substitute
# the interactive body with a check that the entry point loaded successfully.
$temp = Join-Path ([IO.Path]::GetTempPath()) ('Morn smoke ' + [guid]::NewGuid().ToString('N') + '.cmd')
try {
    $test = $source.Substring(0, $source.IndexOf('try { Start-MornSender }')) +
        'if ((Get-MornTarget "00112233445546778899aabbccddeeff") -ne "4c5ca893a6193fde3c2bebbd16ad272794790078277b96b50e3ef735e88dbe45") { exit 8 }; Write-Output "Sender loaded"'
    [IO.File]::WriteAllText($temp, $test, [Text.Encoding]::ASCII)
    $output = ' ' | & $temp
    if ($LASTEXITCODE -ne 0 -or ($output -join ' ') -notmatch 'Sender loaded') { throw 'Batch header failed' }
} finally { Remove-Item $temp -ErrorAction SilentlyContinue }
