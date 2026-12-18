<#
Removes the Frost injection from every Vivaldi version, restores the shortcuts and the link
handler, removes the uBlock Origin Lite policy and the reapply task.
Profile settings (Preferences, Local State, context menus) are left alone; restore them from the
*.ocw-backup-<timestamp> files next to the originals if you want the old values back.
#>
[CmdletBinding()]
param(
    [string]$VivaldiRoot,
    [switch]$Force,
    [switch]$SkipShortcuts,
    [switch]$KeepUblock,
    [switch]$UpdaterOnly,
    [string]$UpdaterHome,
    [switch]$WhatIfTask,
    [switch]$SkipRunningCheck,
    [switch]$NoElevate
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'common.ps1')

if (-not $UpdaterHome) { $UpdaterHome = Join-Path $env:LOCALAPPDATA 'Frost' }
function Remove-Updater {
    Write-Step 'Removing the auto-updater'
    if ($WhatIfTask) { Write-Ok 'What if: remove the native messaging host registration' } else { Unregister-FrostNativeHost $UpdaterHome }
    if ($WhatIfTask) { Write-Ok 'What if: Unregister-ScheduledTask "Frost Updater"' } else { Unregister-ScheduledTask -TaskName 'Frost Updater' -Confirm:$false -ErrorAction SilentlyContinue }
    if ((Split-Path -Leaf $UpdaterHome) -eq 'Frost' -and (Test-Path -LiteralPath $UpdaterHome)) { Remove-Item -LiteralPath $UpdaterHome -Recurse -Force -ErrorAction SilentlyContinue -WhatIf:$WhatIfTask }
    Write-Ok 'Done: no more automatic updates (the look itself stays installed)'
}
if ($UpdaterOnly) { Remove-Updater; exit 0 }

Write-Step 'Looking for Vivaldi'
$targets = @(Get-VivaldiVersionDirs $VivaldiRoot)
if (-not $targets.Count) { Write-Host 'No Vivaldi installation found.' -ForegroundColor Red; exit 1 }
foreach ($t in $targets) { Write-Ok ($t.Version + '  ' + $t.Ui) }

if (-not $NoElevate -and -not (Test-Admin)) {
    $pol = (Get-ItemProperty -Path 'HKLM:\SOFTWARE\Policies\Vivaldi\ExtensionInstallForcelist' -ErrorAction SilentlyContinue).PSObject.Properties | Where-Object { "$($_.Value)" -like 'ddkjiahejlhfcafbddmgiahcphecmpfh*' }
    if (@($targets | Where-Object { -not (Test-Writable $_.Ui) }).Count -or ($pol -and -not $KeepUblock)) {
        Write-Warn2 'Administrator rights are required (Program Files install or uBlock policy); relaunching elevated...'
        Invoke-Elevated $PSCommandPath $PSBoundParameters
        exit 0
    }
}
if (-not $SkipRunningCheck) { Write-Step 'Checking that Vivaldi is closed'; Wait-VivaldiClosed -Force:$Force }

Write-Step 'Removing the injection'
foreach ($t in $targets) {
    $src = Read-Utf8 $t.Html
    $new = Remove-OcwBlock $src
    if ($new -ne $src) { Write-Utf8 $t.Html $new }
    foreach ($f in 'ocw-custom.css', 'ocw-custom.js', 'ocw-wallpaper.jpg') { Remove-Item -LiteralPath (Join-Path $t.Ui $f) -Force -ErrorAction SilentlyContinue }
    Write-Ok ($t.Version + ': restored')
}

if (-not $SkipShortcuts) {
    Write-Step 'Restoring shortcuts'
    foreach ($s in Get-VivaldiShortcuts) {
        try {
            $s.Link.IconLocation = $s.Target + ',0'
            $s.Link.Arguments = [regex]::Replace([string]$s.Link.Arguments, '\s*--load-extension=("[^"]*"|\S+)', '').Trim()
            $s.Link.Description = ''
            $s.Link.Save(); Write-Ok $s.Path
            $dir = Split-Path -Parent $s.Path
            if ((Split-Path -Leaf $s.Path) -eq 'Frost.lnk' -and -not (Test-Path -LiteralPath (Join-Path $dir 'Vivaldi.lnk'))) { Rename-Item -LiteralPath $s.Path -NewName 'Vivaldi.lnk' }
        }
        catch { Write-Warn2 ('Could not change ' + $s.Path) }
    }
}
foreach ($k in Get-ChildItem -Path 'HKCU:\Software\Classes' -ErrorAction SilentlyContinue | Where-Object { $_.PSChildName -like 'VivaldiHTM*' }) {
    $cmdKey = Join-Path $k.PSPath 'shell\open\command'
    $cmd = (Get-ItemProperty -Path $cmdKey -ErrorAction SilentlyContinue).'(default)'
    if ($cmd -and $cmd -match '--load-extension=') { Set-ItemProperty -Path $cmdKey -Name '(default)' -Value ([regex]::Replace($cmd, '\s*--load-extension=("[^"]*"|\S+)', '')); Write-Ok ('Link handler restored: ' + $k.PSChildName) }
}

Remove-Updater
Write-Step 'Removing the reapply task'
foreach ($n in 'Frost - reapply after Vivaldi updates', 'Orca Glass - reapply after Vivaldi updates') { Unregister-ScheduledTask -TaskName $n -Confirm:$false -ErrorAction SilentlyContinue }
Write-Ok 'Done'

if (-not $KeepUblock -and (Test-Admin)) {
    Write-Step 'Removing the uBlock Origin Lite policy'
    $pk = 'HKLM:\SOFTWARE\Policies\Vivaldi\ExtensionInstallForcelist'
    if (Test-Path $pk) {
        foreach ($p in (Get-ItemProperty -Path $pk).PSObject.Properties | Where-Object { "$($_.Value)" -like 'ddkjiahejlhfcafbddmgiahcphecmpfh*' }) { Remove-ItemProperty -Path $pk -Name $p.Name }
    }
    Write-Ok 'Done (Vivaldi removes the extension on its next start)'
}
Write-Host ''
Write-Host 'Done. Restart Vivaldi. Settings backups (*.ocw-backup-*) are kept; the kit copy in %APPDATA%\Frost can be deleted by hand.' -ForegroundColor Green
