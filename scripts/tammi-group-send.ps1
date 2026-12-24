function Send-TammiReportGroups {
    param([object[]]$Items, [string]$Folder)
    $states = @(foreach ($item in $Items) {
        [pscustomobject]@{name=$item.name; status='Pending'}
    })
    $checkpoint = @{items=$states}
    $checkpointPath = Join-Path $Folder 'checkpoint.json'
    Write-ZaloCheckpointAtomic $checkpointPath $checkpoint
    $currentKey = $null
    $currentPhone = $null
    $currentAccount = $null
    $conversation = $null
    # Probe fast transitions early, then keep the original 200 ms pacing for slow UI.
    $probeDelays = @(75,125) + (@(200) * 19)
    for ($i=0; $i -lt $Items.Count; $i++) {
        $item = $Items[$i]
        $attempted = $false
        $stage = 'recipient'
        try {
            $userKey = ''
            if ($item.channel -eq 'TamiUser') {
                $userKey = Get-TamiUserKey $item.code
                if (!$userKey -or $userKey -cne (Get-TamiUserKey $item.account)) { throw 'Invalid Tammi user' }
                $phone = Resolve-TamiUserPhone $item.code $item.phone
            } elseif ($item.channel -eq 'Tami') {
                $phone = ConvertTo-TamiPhone $item.phone
            } else { throw 'Invalid Tammi channel' }
            if ((!$phone -and !$userKey) -or !$item.account -or $item.message -or
                [IO.Path]::GetExtension($item.file) -ine '.png' -or ![IO.File]::Exists($item.file)) {
                throw 'Invalid Tammi report item'
            }
            if ($currentKey -cne $userKey -or $currentPhone -ne $phone -or $currentAccount -ine $item.account) {
                $stage = 'open-window'
                if (!(Ensure-TamiReady)) {
                    # Retry only window activation, never a paste or submission.
                    if ($script:congNoStopRequested) { throw $script:tamiReadyError }
                    Start-Sleep -Milliseconds 750
                    if ($script:congNoStopRequested -or !(Get-TamiWindowCandidates) -or !(Ensure-TamiReady)) {
                        throw $script:tamiReadyError
                    }
                }
                $window = $script:tamiHwnd
                $lookup = @{Hwnd=$window; Phone=$phone}
                if ($userKey) { $lookup.UserKey = $userKey }
                $stage = 'wait-search'
                $clock = [Diagnostics.Stopwatch]::StartNew()
                while (!(Get-TamiSearchControl $window)) {
                    if ($script:congNoStopRequested -or $clock.ElapsedMilliseconds -ge 20000) {
                        throw 'Tammi search unavailable'
                    }
                    Start-Sleep -Milliseconds 250
                }
                $stage = 'search'
                Set-TamiSearchPhone @lookup
                $stage = 'verify-chat'
                try {
                    $target = Open-TamiConversation @lookup
                } catch [System.Management.Automation.MethodInvocationException] {
                    # VietDQ can lose the results viewport while Tammi refreshes it.
                    if (!$userKey -or $script:congNoStopRequested -or
                        $_.InvocationInfo.Line -notmatch '\$viewport\.Bounds\(\)' -or
                        $_.ScriptStackTrace -notmatch 'Get-TamiContactRows') { throw }
                    Start-Sleep -Milliseconds 400
                    $snapshot = Read-TamiSearchSnapshot $window $userKey
                    if ($script:congNoStopRequested -or !$snapshot.Root -or !$snapshot.Edit -or $snapshot.Problem) { throw }
                    $target = Open-TamiConversation @lookup
                }
                if ($userKey -and $target.UserKey -cne $userKey) { throw 'Tammi user mismatch' }
                $currentKey = $userKey
                if (!$target.Verified -or !$target.ConversationId) { throw 'Recipient verification failed' }
                $conversation = $target.ConversationId
                $currentPhone = $phone
                $currentAccount = $item.account
            }
            $stage = 'composer'
            $composer = Get-TamiComposerState $window $conversation
            if (!(Test-TamiComposerEmpty $composer)) { throw 'Conversation changed or draft exists' }
            $editor = $composer.Editor
            $stage = 'copy-image'
            if (!(Set-SafeClipboardContent -FilePath $item.file -AsImage)) { throw 'Clipboard unavailable' }
            $stage = 'focus'
            if (!(Select-TamiControl $window $editor -Focus)) { throw 'Cannot focus composer' }
            if (!(Test-TamiComposerEmpty (Get-TamiFocusedComposer $window $conversation $editor))) { throw 'Composer changed' }
            $states[$i].status = 'Attempting'
            Write-ZaloCheckpointAtomic $checkpointPath $checkpoint
            $stage = 'paste'
            $attempted = $true
            Send-ZaloKey -Key '^v'
            $ready = $false
            for ($n=0; $n -le $probeDelays.Count; $n++) {
                $focused = Get-TamiFocusedComposer $window $conversation $editor
                if (!$focused -or $focused.OtherDraft -or $focused.FilePreview) { throw 'Composer changed after paste' }
                if ($focused.ImagePreview -and (Get-TamiComposerText $focused.Editor) -ceq '') { $ready=$true; break }
                if ($n -lt $probeDelays.Count) { Start-Sleep -Milliseconds $probeDelays[$n] }
            }
            if (!$ready) { throw 'Image preview unavailable' }
            $stage = 'submit'
            Send-ZaloKey -Key '{ENTER}'
            $cleared = $false
            for ($n=0; $n -le $probeDelays.Count; $n++) {
                if (Test-TamiComposerEmpty (Get-TamiComposerState $window $conversation)) { $cleared=$true; break }
                if ($n -lt $probeDelays.Count) { Start-Sleep -Milliseconds $probeDelays[$n] }
            }
            if (!$cleared) { throw 'Could not confirm submission' }
            $states[$i].status = 'Submitted'
            Write-ZaloCheckpointAtomic $checkpointPath $checkpoint
        } catch {
            $checkpoint.failure = @{index=$i; stage=$stage; line=$_.InvocationInfo.ScriptLineNumber; type=$_.Exception.GetType().Name}
            $states[$i].status = if ($attempted) { 'NeedsReview' } else { 'FailedBeforeSend' }
            for ($j=$i+1; $j -lt $Items.Count; $j++) { $states[$j].status='FailedBeforeSend' }
            Write-ZaloCheckpointAtomic $checkpointPath $checkpoint
            throw
        }
    }
}
