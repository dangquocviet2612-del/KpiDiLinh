param([int]$UiDelayMs=0)
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot/../scripts/tammi-group-send.ps1"
$dir = New-Item -ItemType Directory (Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid()))
$image = Join-Path $dir.FullName 'test.png'
[IO.File]::WriteAllBytes($image,[byte[]]@(0))
function Write-ZaloCheckpointAtomic($Path,$Data) { $script:states = @($Data.items | ForEach-Object status) }
function ConvertTo-TamiPhone($Phone) { $Phone }
function Get-TamiSearchControl($Hwnd) { $script:probes++; return ($script:probes -gt 2) }
function Get-TamiWindowCandidates { return 1 }
function Ensure-TamiReady {
    $script:opens++
    if ($script:opens -eq 1) { return $false }
    $script:tamiHwnd=1
    return $true
}
function Get-TamiUserKey($Code) { $Code.Split("_")[0] }
function Resolve-TamiUserPhone($Code,$Phone) { $Phone }
function Set-TamiSearchPhone($Hwnd,$Phone,$UserKey) { if ($script:probes -lt 3) { throw 'Search not ready' }; $script:searches += ($UserKey + $Phone) }
Add-Type 'public class TestViewport { public void Bounds() { throw new System.Exception("Expired viewport"); } }'
function Get-TamiContactRows {
    $viewport = [TestViewport]::new()
    $box = $viewport.Bounds()
}
function Read-TamiSearchSnapshot { return @{Root=1; Edit=1; Problem=$script:changedQuery} }
function Open-TamiConversation($Hwnd,$Phone,$UserKey) {
    if ($UserKey -and $script:expire) {
        $script:expire=$false
        Get-TamiContactRows
    }
    $script:checks += ($UserKey + $Phone); return @{ Verified=$true; ConversationId=($UserKey + $Phone); UserKey=$UserKey } }
function Get-TamiComposerState($Hwnd,$ConversationId) {
    if ($script:changeChat -and $script:states[0] -eq 'Submitted') { return }
    $visible = if ($script:transition -and $script:transition.ElapsedMilliseconds -lt $UiDelayMs) { !$script:pasted } else { $script:pasted }
    return @{Editor='editor';ImagePreview=$visible}
}
function Test-TamiComposerEmpty($Composer) { return ($Composer -and !$Composer.ImagePreview) }
function Set-SafeClipboardContent($FilePath,[switch]$AsImage) { return $AsImage.IsPresent }
function Select-TamiControl($window,$editor,[switch]$Focus) { return $true }
function Get-TamiFocusedComposer($window,$conversation,$editor) { Get-TamiComposerState $window $conversation }
function Get-TamiComposerText($Editor) { return '' }
function Send-ZaloKey($Key) {
    if ($Key -eq '^v') { $script:pasted=$true } else { $script:sent++; $script:pasted=$false }
    $script:transition=[Diagnostics.Stopwatch]::StartNew()
}
$items = @(foreach ($person in 'A','B') {
    foreach ($kind in 'KPI','Cuoc','CDT') {
        @{account="ctv$person";code="ctv${person}_LDG_CNKD";phone="";name="$person-$kind";file=$image;channel='TamiUser';message=''}
    }
})
foreach ($mode in "TamiUser","Tami") {
if ($mode -eq "Tami") {
    foreach ($item in $items) { $item.channel=$mode; $item.phone=$item.account }
}
foreach ($changeChat in $false,$true) {
    $script:expire=$true
    $script:opens=0
    $script:probes=0
    $script:sent=0; $script:pasted=$false; $script:searches=@(); $script:checks=@(); $script:transition=$null
    $timer=[Diagnostics.Stopwatch]::StartNew()
    try { Send-TammiReportGroups $items $dir.FullName } catch { if (!$changeChat) { throw } }
    if ($changeChat) {
        if ($sent -ne 1 -or $states[0] -ne 'Submitted' -or $states[1] -ne 'FailedBeforeSend') { throw 'Changed conversation was not stopped' }
    } elseif (($searches -join ',') -ne 'ctvA,ctvB' -or ($checks -join ',') -ne 'ctvA,ctvB' -or $opens -ne 3 -or $sent -ne 6 -or ($states -ne 'Submitted')) {
        throw 'Unexpected send or verification count'
    } else { Write-Output ("Six images: {0} ms (UI transition {1} ms)" -f $timer.ElapsedMilliseconds,$UiDelayMs) }
}
if ($mode -eq 'TamiUser') {
    $script:changedQuery=$true
    $script:expire=$true
    $script:changeChat=$false
    $script:sent=0
    try { Send-TammiReportGroups $items $dir.FullName } catch { if (!$_.Exception.Message.Contains('Expired viewport')) { throw } }
    if ($sent -or $states[0] -ne 'FailedBeforeSend') { throw 'Changed query must stop retry' }
    $script:changedQuery=$false
}
}
'Passed: six images, two searches, two verified conversations; changed conversation stops the batch.'
