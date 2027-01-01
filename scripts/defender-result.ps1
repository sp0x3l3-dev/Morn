# A successful exit code alone also occurs when a file is excluded.
function Test-CompletedScan {
    param($Report, [int]$Code, [string]$Path)
    $lines = @($Report | ForEach-Object { "$_".Trim() })
    $success = "Scanning $Path found no threats."
    return $Code -eq 0 -and $lines -contains $success -and
        !($lines -match 'skipped|failed|threats? found|threat detected|error:')
}
