param([int]$UiDelayMs=0)
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot/../scripts/tammi-group-send.ps1"
$dir = New-Item -ItemType Directory (Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid()))
$image = Join-Path $dir.FullName 'test.png'
[IO.File]::WriteAllBytes($image,[byte[]]@(0))
function Write-ZaloCheckpointAtomic($Path,$Data) { $script:states = @($Data.items | ForEach-Object status) }
function ConvertTo-TamiPhone($Phone) { $Phone }
function Ensure-TamiReady { $script:tamiHwnd=1; return $true }
function Set-TamiSearchPhone($Hwnd,$Phone) { $script:searches += $Phone }
function Open-TamiConversation($Hwnd,$Phone) { $script:checks += $Phone; return @{ Verified=$true; ConversationId=$Phone } }
function Get-TamiComposerState($Hwnd,$ConversationId) {
    if ($script:changeChat -and $script:states[0] -eq 'Submitted') { return }
    $visible = if ($script:transition -and $script:transition.ElapsedMilliseconds -lt $UiDelayMs) { !$script:pasted } else { $script:pasted }
    return @{Editor='editor';ImagePreview=$visible}
}
function Test-TamiComposerEmpty($Composer) { return ($Composer -and !$Composer.ImagePreview) }
function Set-SafeClipboardContent($FilePath) { return $true }
function Select-TamiControl($window,$editor,[switch]$Focus) { return $true }
function Get-TamiFocusedComposer($window,$conversation,$editor) { Get-TamiComposerState $window $conversation }
function Get-TamiComposerText($Editor) { return '' }
function Send-ZaloKey($Key) {
    if ($Key -eq '^v') { $script:pasted=$true } else { $script:sent++; $script:pasted=$false }
    $script:transition=[Diagnostics.Stopwatch]::StartNew()
}
$items = @(foreach ($person in 'A','B') {
    foreach ($kind in 'KPI','Cuoc','CDT') {
        @{account=$person;phone="test-$person";name="$person-$kind";file=$image;channel='Tami';message=''}
    }
})
foreach ($changeChat in $false,$true) {
    $script:sent=0; $script:pasted=$false; $script:searches=@(); $script:checks=@(); $script:transition=$null
    $timer=[Diagnostics.Stopwatch]::StartNew()
    try { Send-TammiReportGroups $items $dir.FullName } catch { if (!$changeChat) { throw } }
    if ($changeChat) {
        if ($sent -ne 1 -or $states[0] -ne 'Submitted' -or $states[1] -ne 'FailedBeforeSend') { throw 'Changed conversation was not stopped' }
    } elseif (($searches -join ',') -ne 'test-A,test-B' -or ($checks -join ',') -ne 'test-A,test-B' -or $sent -ne 6 -or ($states -ne 'Submitted')) {
        throw 'Unexpected send or verification count'
    } else { Write-Output ("Six images: {0} ms (UI transition {1} ms)" -f $timer.ElapsedMilliseconds,$UiDelayMs) }
}
'Passed: six images, two searches, two verified conversations; changed conversation stops the batch.'
