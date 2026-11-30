function Send-TammiReportGroups {
    param([object[]]$Items, [string]$Folder)
    $states = @(foreach ($item in $Items) {
        [pscustomobject]@{name=$item.name; status='Pending'}
    })
    $checkpoint = @{items=$states}
    $checkpointPath = Join-Path $Folder 'checkpoint.json'
    Write-ZaloCheckpointAtomic $checkpointPath $checkpoint
    $currentPhone = $null
    $currentAccount = $null
    $conversation = $null
    # Probe fast transitions early, then keep the original 200 ms pacing for slow UI.
    $probeDelays = @(75,125) + (@(200) * 19)
    for ($i=0; $i -lt $Items.Count; $i++) {
        $item = $Items[$i]
        $attempted = $false
        try {
            $phone = ConvertTo-TamiPhone $item.phone
            if (!$phone -or !$item.account -or $item.channel -ne 'Tami' -or $item.message -or
                [IO.Path]::GetExtension($item.file) -ine '.png' -or ![IO.File]::Exists($item.file)) {
                throw 'Invalid Tammi report item'
            }
            if ($currentPhone -ne $phone -or $currentAccount -ine $item.account) {
                if (!(Ensure-TamiReady)) { throw $script:tamiReadyError }
                $window = $script:tamiHwnd
                Set-TamiSearchPhone -Hwnd $window -Phone $phone
                $target = Open-TamiConversation -Hwnd $window -Phone $phone
                if (!$target.Verified -or !$target.ConversationId) { throw 'Recipient verification failed' }
                $conversation = $target.ConversationId
                $currentPhone = $phone
                $currentAccount = $item.account
            }
            $composer = Get-TamiComposerState $window $conversation
            if (!(Test-TamiComposerEmpty $composer)) { throw 'Conversation changed or draft exists' }
            $editor = $composer.Editor
            if (!(Set-SafeClipboardContent -FilePath $item.file)) { throw 'Clipboard unavailable' }
            if (!(Select-TamiControl $window $editor -Focus)) { throw 'Cannot focus composer' }
            if (!(Test-TamiComposerEmpty (Get-TamiFocusedComposer $window $conversation $editor))) { throw 'Composer changed' }
            $states[$i].status = 'Attempting'
            Write-ZaloCheckpointAtomic $checkpointPath $checkpoint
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
            $states[$i].status = if ($attempted) { 'NeedsReview' } else { 'FailedBeforeSend' }
            for ($j=$i+1; $j -lt $Items.Count; $j++) { $states[$j].status='FailedBeforeSend' }
            Write-ZaloCheckpointAtomic $checkpointPath $checkpoint
            throw
        }
    }
}
