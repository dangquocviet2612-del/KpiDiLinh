param([Parameter(Mandatory)][string]$Folder)
$ErrorActionPreference = 'Stop'
$mutex = New-Object Threading.Mutex($false,'Local\VietDQReportSending')
$held = $false
try {
    try { $held = $mutex.WaitOne(0) } catch [Threading.AbandonedMutexException] { $held = $true }
    if (!$held) { throw 'Another Tammi batch is running' }
    $helper = Join-Path $env:APPDATA 'VietDQ/zalo_helper.ps1'
    if (!(Select-String -LiteralPath $helper -SimpleMatch 'function Send-TamiDispatchItem' -Quiet)) { throw 'Tammi helper unavailable' }
    $items = Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $Folder 'batch.json') | ConvertFrom-Json
    if (@($items | Where-Object channel -eq TamiUser).Count -or @($items | Group-Object account,phone | Where-Object { $_.Count -gt 1 }).Count -gt 0) {
        . "$PSScriptRoot/tammi-group-send.ps1"
        . $helper -Action LoadFunctions | Out-Null
        Send-TammiReportGroups -Items $items -Folder $Folder
        return
    }
    & powershell.exe -NoProfile -STA -File $helper -Action SendFullAuto -BatchFile (Join-Path $Folder 'batch.json') -CheckpointFile (Join-Path $Folder 'checkpoint.json') -ReportFile (Join-Path $Folder 'report.json')
    if ($LASTEXITCODE -ne 0) { throw 'Sender stopped' }
} finally {
    if ($held) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
    [IO.File]::WriteAllText((Join-Path $Folder 'finished'),'1')
}
