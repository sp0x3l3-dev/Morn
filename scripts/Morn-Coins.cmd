@echo off
setlocal DisableDelayedExpansion
title Morn - Send coins
set "MORN_SENDER=%~f0"
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -Command "$code = [IO.File]::ReadAllText($env:MORN_SENDER).Split([string[]]@('# POWERSHELL' + ' START'), 2, [StringSplitOptions]::None)[1]; & ([scriptblock]::Create($code))"
set "result=%errorlevel%"
echo.
pause
exit /b %result%
# POWERSHELL START
$ErrorActionPreference = 'Stop'
$endpoint = 'repos/sp0x3l3-dev/Morn/contents/live/coins.json'
$utf8 = [Text.UTF8Encoding]::new($false)
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

function Get-MornProfile([string]$name) {
    if ($name -cnotmatch '^[A-Za-z0-9_]{1,16}$') { throw 'Enter a Minecraft Java username using letters, numbers or underscores.' }
    foreach ($base in @('https://api.minecraftservices.com/minecraft/profile/lookup/name/', 'https://api.mojang.com/users/profiles/minecraft/')) {
        try {
            $p = Invoke-RestMethod -Uri ($base + $name) -TimeoutSec 12 -MaximumRedirection 0
            if ($p.name -ieq $name -and $p.id -cmatch '^[a-fA-F0-9]{32}$') { return $p }
        } catch { continue }
    }
    throw 'Minecraft could not confirm this Java profile. Check the name and your connection.'
}

function Get-MornTarget([string]$uuid) {
    $sha = [Security.Cryptography.SHA256]::Create()
    try {
        $bytes = $sha.ComputeHash($utf8.GetBytes('morn-coins-v1:' + $uuid.ToLowerInvariant()))
        return [BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
    } finally { $sha.Dispose() }
}

function Read-MornGifts {
    $raw = gh api --hostname github.com ($endpoint + '?ref=main')
    if ($LASTEXITCODE -ne 0) { throw 'Cannot read the gift list from GitHub.' }
    $file = ($raw -join [Environment]::NewLine) | ConvertFrom-Json
    if ($file.encoding -ne 'base64' -or !$file.content -or !$file.sha) { throw 'Cannot read this gift list.' }
    $feed = $utf8.GetString([Convert]::FromBase64String($file.content)) | ConvertFrom-Json
    if ($feed.schema -ne 1 -or $feed.gifts -isnot [array]) { throw 'The gift format has changed. Get the latest Morn coin tool.' }
    return @{ sha = $file.sha; feed = $feed }
}

function Send-MornGift([string]$name, [string]$amount) {
    if ($amount -cnotmatch '^[1-9][0-9]{0,9}$' -or [long]$amount -gt 2147483647) {
        throw 'Enter a positive whole number up to 2147483647.'
    }
    $profile = Get-MornProfile $name
    $target = Get-MornTarget $profile.id
    $id = [Guid]::NewGuid().ToString('N')
    $gift = [ordered]@{ id = $id; target = $target; coins = [int]$amount }
    Write-Host ("  {0} coins  ->  {1}" -f $amount, $profile.name) -ForegroundColor Cyan
    Write-Host ("  Minecraft UUID  {0}" -f $profile.id)
    Write-Host '  This publishes the amount and a hashed profile ID in Morn public history.'
    if ((Read-Host '  Type SEND to confirm') -cne 'SEND') { Write-Host 'Cancelled.'; return }
    $state = Read-MornGifts
    $state.feed.gifts = @($state.feed.gifts) + @($gift)
    $json = ($state.feed | ConvertTo-Json -Depth 6 -Compress) + [char]10
    $bytes = $utf8.GetBytes($json)
    if ($bytes.Length -gt 1048576) { throw 'The gift list is full. No change was made.' }
    $body = @{
        message = "Send Morn coin gift $id"
        branch = 'main'
        sha = $state.sha
        content = [Convert]::ToBase64String($bytes)
    } | ConvertTo-Json -Compress
    Write-Host "  Receipt  $id"
    # Compare against the exact file we read. A concurrent edit cannot be overwritten.
    try {
        $null = $body | gh api --hostname github.com --method PUT $endpoint --input -
        if ($LASTEXITCODE -ne 0) { throw 'Write failed' }
    } catch {
        # A lost response may follow a successful write. Never send a second gift blindly.
        try { $after = Read-MornGifts } catch { throw "Delivery uncertain. Check live/coins.json for $id before sending again." }
        $found = @($after.feed.gifts | Where-Object { $_.id -ceq $id -and $_.target -ceq $target -and $_.coins -eq [int]$amount })
        if ($found.Count -ne 1) { throw "Delivery unconfirmed. Check GitHub write access and look for receipt $id before retrying." }
    }
    Write-Host ("  Published {0} coins for {1}." -f $amount, $profile.name) -ForegroundColor Green
    Write-Host '  The balance changes when that profile checks for gifts.'
}

function Start-MornSender {
    Write-Host '  MORN   /   SEND COINS' -ForegroundColor Magenta
    Write-Host '  Minecraft Java Edition'
    if (!(Get-Command gh -ErrorAction SilentlyContinue)) {
        if ((Get-Command winget -ErrorAction SilentlyContinue) -and (Read-Host '  Install the GitHub CLI with winget? (y/n)') -eq 'y') {
            winget install --id GitHub.cli --exact --source winget
            $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
        }
        if (!(Get-Command gh -ErrorAction SilentlyContinue)) {
            throw 'Install GitHub CLI from https://cli.github.com and reopen this file.'
        }
    }
    try { gh auth status --hostname github.com *> $null } catch { $global:LASTEXITCODE = 1 }
    if ($LASTEXITCODE -ne 0) {
        Write-Host 'Sign in with a GitHub account that can write to sp0x3l3-dev/Morn.'
        gh auth login --hostname github.com --web --git-protocol https
        if ($LASTEXITCODE -ne 0) { throw 'GitHub sign-in was cancelled or failed.' }
    }
    $amount = (Read-Host '  Coins to add').Trim()
    $name = (Read-Host '  Minecraft username').Trim()
    Send-MornGift $name $amount
}

try { Start-MornSender } catch {
    Write-Host $_.Exception.Message -ForegroundColor Red
    exit 1
}
