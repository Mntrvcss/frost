<#
Frost installer for Vivaldi 8.x (Windows PowerShell 5.1, no Node needed).
Run via Install.cmd. It sets everything up in one go and keeps itself applied after Vivaldi updates.

  -VivaldiRoot <dir>   Folder that contains the Vivaldi version folders (testing / portable installs)
  -UserDataDir <dir>   Vivaldi "User Data" folder (default: %LOCALAPPDATA%\Vivaldi\User Data)
  -Force               Offer to stop a running Vivaldi
  -SkipShortcuts       Do not change Vivaldi shortcuts (icon and Frost Helper loading)
  -NoShortcuts         Do not install the shipped keyboard shortcuts, mouse gestures and command chains
  -NoLook              Do not install the theme and look settings
  -NoTabSwitchPref     Do not clear the Ctrl+Tab shortcuts (needed by the quick tab strip)
  -NoPerfPrefs         Do not change Local State (memory saver, background mode, secure DNS)
  -NoUblock            Do not force-install uBlock Origin Lite (skips the administrator prompt)
  -NoAutoReapply       Do not register the task that re-applies the look after Vivaldi updates
  -Menus               Also install the trimmed context menus (replaces Default\contextmenu.json)
  -Reapply             Only re-inject the UI files into new Vivaldi versions (used by the task)
  -Update              Non-interactive update (used by the updater): injects the UI files and refreshes the
                       kit copy; never asks, never elevates, never touches Vivaldi settings or shortcuts
  -NoUpdater           Do not install the auto-updater (task "Frost Updater")
  -UpdaterHome <dir>   Where the updater lives (default: %LOCALAPPDATA%\Frost)
  -DryRunPatch         Log what would be patched in Vivaldi, change nothing there (tests)
  -WhatIfTask          Show the scheduled-task registration without creating it (tests)
#>
[CmdletBinding()]
param(
    [string]$VivaldiRoot,
    [string]$UserDataDir,
    [string]$KitHome,
    [switch]$Force,
    [switch]$SkipShortcuts,
    [switch]$NoTabSwitchPref,
    [switch]$NoShortcuts,
    [switch]$NoLook,
    [switch]$NoPerfPrefs,
    [switch]$NoUblock,
    [switch]$NoAutoReapply,
    [switch]$Menus,
    [switch]$Reapply,
    [switch]$Update,
    [switch]$NoUpdater,
    [string]$UpdaterHome,
    [switch]$DryRunPatch,
    [switch]$WhatIfTask,
    [switch]$SkipRunningCheck,
    [switch]$NoElevate
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'common.ps1')
if (-not $KitHome)     { $KitHome = Join-Path $env:APPDATA 'Frost' }
if (-not $UpdaterHome) { $UpdaterHome = Join-Path $env:LOCALAPPDATA 'Frost' }
if (-not $UserDataDir) { $UserDataDir = Join-Path $env:LOCALAPPDATA 'Vivaldi\User Data' }
$files = Join-Path $PSScriptRoot 'files'
foreach ($f in 'custom.css', 'custom.js', 'wallpaper.jpg', 'frost.ico', 'yt-clean\manifest.json') {
    if (-not (Test-Path -LiteralPath (Join-Path $files $f))) { throw ('Kit file missing: files\' + $f + ' (did you extract the whole zip?)') }
}
$UblockId  = 'ddkjiahejlhfcafbddmgiahcphecmpfh'   # uBlock Origin Lite (Chrome Web Store)
$PolicyKey = 'HKLM:\SOFTWARE\Policies\Vivaldi\ExtensionInstallForcelist'
$TaskName  = 'Frost - reapply after Vivaldi updates'
$UpdaterTask = 'Frost Updater'

function Install-Injection($t, [switch]$OnlyIfNeeded) {
    $ui = $t.Ui
    $pairs = @(@('custom.css', 'ocw-custom.css'), @('custom.js', 'ocw-custom.js'), @('wallpaper.jpg', 'ocw-wallpaper.jpg'))
    $src = Read-Utf8 $t.Html
    if ($OnlyIfNeeded -and $src.Contains($script:MarkStart)) {
        $same = $true
        foreach ($p in $pairs) {
            $a = Join-Path $files $p[0]; $b = Join-Path $ui $p[1]
            if (-not (Test-Path -LiteralPath $b) -or (Get-FileHash -LiteralPath $a).Hash -ne (Get-FileHash -LiteralPath $b).Hash) { $same = $false; break }
        }
        if ($same) { return $false }
    }
    if ($DryRunPatch) { Write-Ok ('[dry-run] would inject into ' + $t.Version); return $true }
    foreach ($p in $pairs) { Copy-Item -LiteralPath (Join-Path $files $p[0]) -Destination (Join-Path $ui $p[1]) -Force }
    $clean = Remove-OcwBlock $src
    if ($clean -notmatch '</body>') { Write-Warn2 ($t.Version + ': window.html has no </body>; skipped'); return $false }
    $new = $clean.Replace('</body>', $script:Tags + "`n</body>")
    if ($new -ne $src) { Write-Utf8 $t.Html $new }
    return $true
}

Write-Step 'Looking for Vivaldi'
$targets = @(Get-VivaldiVersionDirs $VivaldiRoot)
if (-not $targets.Count) {
    if ($Reapply) { exit 0 }
    Write-Host 'No Vivaldi installation found (looked in %LOCALAPPDATA%, Program Files). Use -VivaldiRoot <folder> for a custom location.' -ForegroundColor Red
    exit 1
}

function Copy-Kit {
    $kh = if (Test-Path -LiteralPath $KitHome) { (Resolve-Path -LiteralPath $KitHome).Path.TrimEnd('\') } else { '' }
    if ($PSScriptRoot.TrimEnd('\') -ne $kh) {
        if ($DryRunPatch) { Write-Ok ('[dry-run] would copy the kit to ' + $KitHome); return }
        New-Item -ItemType Directory -Force -Path $KitHome | Out-Null
        $oldExt = Join-Path $KitHome 'files\yt-clean'
        if (Test-Path -LiteralPath $oldExt) { Remove-Item -LiteralPath $oldExt -Recurse -Force }
        Copy-Item -Path (Join-Path $PSScriptRoot '*') -Destination $KitHome -Recurse -Force
    }
}

# ---- Update mode (run by the updater): no prompts, no elevation, no Vivaldi settings ----
# Exit codes: 0 ok, 2 Vivaldi folder not writable, 3 files locked (try again on the next run).
if ($Update) {
    foreach ($t in $targets) {
        if (-not (Test-Writable $t.Ui)) { Write-Host ('Not writable: ' + $t.Ui); exit 2 }
        foreach ($f in 'window.html', 'ocw-custom.css', 'ocw-custom.js', 'ocw-wallpaper.jpg') {
            if (-not (Test-FileFree (Join-Path $t.Ui $f))) { Write-Host ('Locked: ' + (Join-Path $t.Ui $f)); exit 3 }
        }
    }
    foreach ($t in $targets) { if (Install-Injection $t) { Write-Ok ($t.Version + ': injected') } }
    Copy-Kit
    if (-not $DryRunPatch) { try { Register-FrostUninstall $KitHome ([string](Get-Content -LiteralPath (Join-Path $PSScriptRoot 'VERSION') -ErrorAction SilentlyContinue | Select-Object -First 1)) } catch { } }
    Write-Ok 'Updated'
    exit 0
}

# ---- Background mode (scheduled task): new Vivaldi versions only, no prompts, no settings ----
if ($Reapply) {
    foreach ($t in $targets) {
        if (-not (Test-Writable $t.Ui)) { continue }
        try { [void](Install-Injection $t -OnlyIfNeeded) } catch { }
    }
    exit 0
}
foreach ($t in $targets) { Write-Ok ($t.Version + '  ' + $t.Ui) }

if (-not $NoElevate -and -not (Test-Admin)) {
    $why = @()
    if (@($targets | Where-Object { -not (Test-Writable $_.Ui) }).Count) { $why += 'Vivaldi lives in a protected folder (Program Files)' }
    if (-not $NoUblock) {
        $have = (Get-ItemProperty -Path $PolicyKey -ErrorAction SilentlyContinue).PSObject.Properties | Where-Object { "$($_.Value)" -like ($UblockId + '*') }
        if (-not $have) { $why += 'uBlock Origin Lite is installed through a Vivaldi policy' }
    }
    if ($why.Count) {
        Write-Warn2 ('Administrator rights are required: ' + ($why -join '; ') + '.')
        Write-Host '    Relaunching this installer as administrator (accept the Windows prompt)...'
        Invoke-Elevated $PSCommandPath $PSBoundParameters
        exit 0
    }
}

if (-not $SkipRunningCheck) {
    Write-Step 'Checking that Vivaldi is closed'
    Wait-VivaldiClosed -Force:$Force
    Write-Ok 'Vivaldi is closed'
}

Write-Step 'Installing the UI customization'
foreach ($t in $targets) { if (Install-Injection $t) { Write-Ok ($t.Version + ': injected') } }

Write-Step ('Copying the kit to ' + $KitHome)
Copy-Kit
$frostVer = (Get-Content -LiteralPath (Join-Path $PSScriptRoot 'VERSION') -ErrorAction SilentlyContinue | Select-Object -First 1)
if ($DryRunPatch) { Write-Ok '[dry-run] would add Frost to Apps & features' } else { try { Register-FrostUninstall $KitHome ([string]$frostVer) ; Write-Ok 'Listed in Apps & features' } catch { Write-Warn2 ('Could not add the Apps & features entry: ' + $_.Exception.Message) } }
$icon = Join-Path $KitHome 'files\frost.ico'
$ext  = Join-Path $KitHome 'files\yt-clean'
$extArg = '--load-extension="' + $ext + '"'
Write-Ok 'Done'

if (-not $SkipShortcuts) {
    Write-Step 'Vivaldi shortcuts: Frost icon and Frost Helper'
    $n = 0
    foreach ($s in Get-VivaldiShortcuts) {
        try {
            $s.Link.IconLocation = $icon + ',0'
            $args0 = [regex]::Replace([string]$s.Link.Arguments, '\s*--load-extension=("[^"]*"|\S+)', '').Trim()
            $s.Link.Arguments = ($args0 + ' ' + $extArg).Trim()
            $s.Link.Description = 'Frost'
            $s.Link.Save(); $n++; Write-Ok $s.Path
            # Show the name Frost in the Start menu / on the desktop (not the pinned taskbar item).
            $dir = Split-Path -Parent $s.Path
            if ($s.Path -notmatch 'TaskBar' -and (Split-Path -Leaf $s.Path) -like 'Vivaldi*.lnk' -and -not (Test-Path -LiteralPath (Join-Path $dir 'Frost.lnk'))) { Rename-Item -LiteralPath $s.Path -NewName 'Frost.lnk' }
        } catch { Write-Warn2 ('Could not change ' + $s.Path + ' (' + $_.Exception.Message + ')') }
    }
    if (-not $n) { Write-Warn2 'No Vivaldi shortcuts found: Frost Helper loads only when Vivaldi starts from a shortcut.' }
    # Links opened from other apps start Vivaldi through its registered command: add the extension there too.
    foreach ($k in Get-ChildItem -Path 'HKCU:\Software\Classes' -ErrorAction SilentlyContinue | Where-Object { $_.PSChildName -like 'VivaldiHTM*' }) {
        $cmdKey = Join-Path $k.PSPath 'shell\open\command'
        $cmd = (Get-ItemProperty -Path $cmdKey -ErrorAction SilentlyContinue).'(default)'
        if (-not $cmd) { continue }
        $base = [regex]::Replace($cmd, '\s*--load-extension=("[^"]*"|\S+)', '')
        $new = $base -replace '^("[^"]+"|\S+)', ('$1 ' + $extArg.Replace('$', '$$'))
        if ($new -ne $cmd) { Set-ItemProperty -Path $cmdKey -Name '(default)' -Value $new; Write-Ok ('Link handler: ' + $k.PSChildName) }
    }
    Write-Ok 'The taskbar may show the old icon until you unpin and re-pin Vivaldi.'
}

if (-not $NoUblock) {
    Write-Step 'uBlock Origin Lite (installed by policy)'
    try {
        if (-not (Test-Path $PolicyKey)) { New-Item -Path $PolicyKey -Force | Out-Null }
        $props = (Get-ItemProperty -Path $PolicyKey).PSObject.Properties | Where-Object { $_.Name -match '^\d+$' }
        if ($props | Where-Object { "$($_.Value)" -like ($UblockId + '*') }) { Write-Ok 'Already set' }
        else {
            $slot = 1; while ($props | Where-Object { $_.Name -eq "$slot" }) { $slot++ }
            New-ItemProperty -Path $PolicyKey -Name "$slot" -Value ($UblockId + ';https://clients2.google.com/service/update2/crx') -PropertyType String -Force | Out-Null
            Write-Ok 'Vivaldi installs it on the next start ("Managed by your organization" appears in the menu).'
        }
    } catch { Write-Warn2 ('Could not set the policy: ' + $_.Exception.Message) }
}

if (-not $NoAutoReapply) {
    Write-Step 'Keeping the look after Vivaldi updates'
    try {
        Unregister-ScheduledTask -TaskName 'Orca Glass - reapply after Vivaldi updates' -Confirm:$false -ErrorAction SilentlyContinue  # pre-rename name
        $vbs = Join-Path $KitHome 'reapply.vbs'
        $ps1 = Join-Path $KitHome 'install.ps1'
        Write-Utf8 $vbs ('CreateObject("WScript.Shell").Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -File ""' + $ps1 + '"" -Reapply", 0, False')
        $action = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument ('"' + $vbs + '"')
        $me = [Security.Principal.WindowsIdentity]::GetCurrent().Name
        $triggers = @(
            (New-ScheduledTaskTrigger -AtLogOn -User $me),
            (New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(5) -RepetitionInterval (New-TimeSpan -Hours 1) -RepetitionDuration (New-TimeSpan -Days 3650))
        )
        $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 5)
        $principal = New-ScheduledTaskPrincipal -UserId $me -LogonType Interactive -RunLevel Limited
        Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $triggers -Settings $settings -Principal $principal -Force | Out-Null
        Write-Ok 'Task registered: new Vivaldi versions get the look automatically (checked at sign-in and every hour).'
        if (@($targets | Where-Object { -not (Test-Writable $_.Ui) }).Count) { Write-Warn2 'Vivaldi is in Program Files: the task cannot write there, so run Install.cmd after updates.' }
    } catch { Write-Warn2 ('Could not register the task: ' + $_.Exception.Message) }
}

if (-not $NoUpdater) {
    Write-Step 'Auto-update (checks GitHub releases at sign-in and once a day)'
    try {
        if ($DryRunPatch) { Write-Ok '[dry-run] updater not installed' }
        else {
            New-Item -ItemType Directory -Force -Path $UpdaterHome | Out-Null
            foreach ($f in 'update.ps1', 'common.ps1', 'host.ps1') { if (Test-Path -LiteralPath (Join-Path $PSScriptRoot $f)) { Copy-Item -LiteralPath (Join-Path $PSScriptRoot $f) -Destination (Join-Path $UpdaterHome $f) -Force } }
            $vf = Join-Path $PSScriptRoot 'VERSION'
            if (Test-Path -LiteralPath $vf) { Write-Utf8 (Join-Path $UpdaterHome 'version.txt') ((Read-Utf8 $vf).Trim()) }
            $vbs = Join-Path $UpdaterHome 'run-update.vbs'
            Write-Utf8 $vbs ('CreateObject("WScript.Shell").Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -File ""' + (Join-Path $UpdaterHome 'update.ps1') + '""", 0, False')
            $action = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument ('"' + $vbs + '"')
            $me = [Security.Principal.WindowsIdentity]::GetCurrent().Name
            $triggers = @((New-ScheduledTaskTrigger -AtLogOn -User $me), (New-ScheduledTaskTrigger -Daily -At '12:00'))
            $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -Hidden -ExecutionTimeLimit (New-TimeSpan -Minutes 10)
            $principal = New-ScheduledTaskPrincipal -UserId $me -LogonType Interactive -RunLevel Limited
            if ($WhatIfTask) { Write-Ok ('What if: Register-ScheduledTask "' + $UpdaterTask + '" user ' + $me + ' (limited, no admin); triggers: at logon + daily 12:00; hidden; runs wscript ' + $vbs) }
            else { Register-ScheduledTask -TaskName $UpdaterTask -Action $action -Trigger $triggers -Settings $settings -Principal $principal -Force | Out-Null }
            if (-not $WhatIfTask) { Write-Ok ('Task "' + $UpdaterTask + '" registered for the current user (no administrator needed).') }
            Write-Ok ('Stop updates any time: Uninstall-updater.cmd')
            # In-browser update: lets Frost Helper ask for "check" / "install" (per user, no administrator).
            try { [void](Register-FrostNativeHost $UpdaterHome @($ext)); Write-Ok 'In-browser update enabled (native messaging host for Frost Helper).' }
            catch { Write-Warn2 ('Could not register the in-browser update host: ' + $_.Exception.Message) }
        }
    } catch { Write-Warn2 ('Could not set up the updater: ' + $_.Exception.Message) }
}

# ---- Profile settings (each file backed up first; edits whose shape differs are skipped) ----
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
function Update-JsonFile([string]$Path, $Edits, [string]$What) {
    if (-not $Edits.Count) { return }
    if (-not (Test-Path -LiteralPath $Path)) { Write-Warn2 ($What + ': file not found (' + $Path + '); start Vivaldi once, close it and run Install.cmd again'); return }
    $orig = Read-Utf8 $Path
    if (-not (Test-JsonText $orig)) { Write-Warn2 ($What + ': not valid JSON; skipped'); return }
    $t = $orig
    foreach ($e in $Edits) {
        try { $t = Set-JsonPath $t $e.Path $e.Lit }
        catch { Write-Warn2 ($What + ': ' + ($e.Path -join '.') + ' has an unexpected shape; skipped') }
    }
    if ($t -eq $orig) { Write-Ok ($What + ': already set'); return }
    if (-not (Test-JsonText $t)) { Write-Warn2 ($What + ': edit would produce invalid JSON; file left untouched'); return }
    $bak = $Path + '.ocw-backup-' + $stamp
    Copy-Item -LiteralPath $Path -Destination $bak
    Write-Utf8 $Path $t
    Write-Ok ($What + ': updated (backup: ' + $bak + ')')
}

Write-Step 'Settings'
$profDir = Join-Path $UserDataDir 'Default'
$prefEdits = @(); $localEdits = @()
$pj = Join-Path $files 'prefs.json'
if (Test-Path -LiteralPath $pj) {
    foreach ($e in (Read-Utf8 $pj | ConvertFrom-Json).edits) {
        if (($e.group -eq 'shortcuts' -and $NoShortcuts) -or ($e.group -eq 'look' -and $NoLook) -or ($e.group -eq 'perf' -and $NoPerfPrefs)) { continue }
        $path = @($e.path | ForEach-Object { if ($_ -is [long] -or $_ -is [int]) { [int]$_ } else { [string]$_ } })
        $edit = @{ Path = $path; Lit = [string]$e.lit }
        if ($e.file -eq 'LocalState') { $localEdits += $edit } else { $prefEdits += $edit }
    }
} else { Write-Warn2 'files\prefs.json is missing; settings skipped' }
if (-not $NoTabSwitchPref) {
    # After the shortcuts, so it is a no-op when they already unbind Ctrl+Tab.
    $base = @('vivaldi', 'actions', 0)
    $prefEdits += @{ Path = ($base + 'COMMAND_TAB_SWITCH_FORWARD_SETTING' + 'shortcuts'); Lit = '[]' }
    $prefEdits += @{ Path = ($base + 'COMMAND_TAB_SWITCH_BACK_SETTING' + 'shortcuts'); Lit = '[]' }
}
Update-JsonFile (Join-Path $profDir 'Preferences') $prefEdits 'Shortcuts, gestures, theme and look'
Update-JsonFile (Join-Path $UserDataDir 'Local State') $localEdits 'Memory saver, background mode, secure DNS'
if ($Menus) {
    $cm = Join-Path $profDir 'contextmenu.json'
    $mine = Join-Path $files 'contextmenu.json'
    if (-not (Test-Path -LiteralPath $mine)) { Write-Warn2 'files\contextmenu.json is missing; menus skipped' }
    elseif (-not (Test-Path -LiteralPath $profDir)) { Write-Warn2 'Profile folder not found; menus skipped' }
    else {
        if (Test-Path -LiteralPath $cm) { Copy-Item -LiteralPath $cm -Destination ($cm + '.ocw-backup-' + $stamp) }
        Copy-Item -LiteralPath $mine -Destination $cm -Force
        Write-Ok 'Trimmed context menus installed (previous file backed up next to it).'
    }
}

Write-Host ''
Write-Host 'Done. Start Vivaldi from its shortcut.' -ForegroundColor Green
Write-Host '  - A short welcome tour shows the features (replay it with Ctrl+K > Welcome tour).'
Write-Host '  - uBlock Origin Lite and Frost Helper load by themselves.'
Write-Host '  - Vivaldi updates are handled automatically.'
