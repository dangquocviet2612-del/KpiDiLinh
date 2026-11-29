param([string]$Package, [string]$ToolDir = (Join-Path $env:APPDATA 'VietDQ'), [switch]$PreviewOnly)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
if (!$Package) {
    $picker = New-Object Windows.Forms.OpenFileDialog
    $picker.Filter = 'KPI Tammi|KPI-Tammi-*.json'
    if ($picker.ShowDialog() -ne 'OK') { return }
    $Package = $picker.FileName
}
$contacts = Get-Content -LiteralPath (Join-Path $ToolDir 'zalo_contacts.json') -Encoding UTF8 -Raw | ConvertFrom-Json
$images = Get-Content -LiteralPath $Package -Encoding UTF8 -Raw | ConvertFrom-Json
$helper = Join-Path $ToolDir 'zalo_helper.ps1'
if (!(Select-String -LiteralPath $helper -SimpleMatch 'function Send-TamiDispatchItem' -Quiet)) { throw 'Can cap nhat VietDQ Add-in co bo gui Tammi.' }
$folder = New-Item -ItemType Directory -Path (Join-Path $env:TEMP ('KPI-Tammi-' + [guid]::NewGuid()))
$used = @{}
$batch = @(foreach ($image in $images) {
    $account = ([string]$image.account).Trim()
    $matching = @($contacts | Where-Object { $account -and ($_.account -eq $account -or $_.code -eq $account) })
    if ($matching.Count -ne 1) { throw "Can doi chieu danh ba cho $account" }
    $phone = ([string]$matching[0].tamiPhone -replace '[\s().-]', '') -replace '^\+84','0'
    if ($phone -notmatch '^0[0-9]{9}$' -or $used.ContainsKey($phone)) { throw "So Tammi thieu, sai hoac trung: $account" }
    $used[$phone] = $true
    $path = Join-Path $folder.FullName ("KPI-{0}.png" -f $used.Count)
    $bytes = [Convert]::FromBase64String($image.png)
    if ($bytes.Length -lt 8 -or [BitConverter]::ToString($bytes,0,8) -ne '89-50-4E-47-0D-0A-1A-0A') { throw "Anh PNG loi: $account" }
    [IO.File]::WriteAllBytes($path,$bytes)
    [pscustomobject]@{channel='Tami'; name=$account; phone=$phone; file=$path; message=''}
})
if (!$batch.Count) { throw 'Khong co anh KPI.' }
$batch | Format-Table name,phone,file -AutoSize | Out-Host
if ($PreviewOnly -or (Read-Host 'Nhap GUI de gui cac anh tren qua Tammi') -cne 'GUI') { return }
$batchPath = Join-Path $folder.FullName 'batch.json'
ConvertTo-Json -InputObject $batch | Set-Content -LiteralPath $batchPath -Encoding UTF8
& powershell.exe -NoProfile -STA -File $helper -Action SendFullAuto -BatchFile $batchPath -CheckpointFile (Join-Path $folder.FullName 'checkpoint.json') -ReportFile (Join-Path $folder.FullName 'report.json')
exit $LASTEXITCODE
