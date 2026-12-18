<#
Frost updater (Windows PowerShell 5.1). Installed to %LOCALAPPDATA%\Frost and run by the
scheduled task "Frost Updater" at sign-in and once a day. It never asks anything and never
closes Vivaldi; new files apply the next time Vivaldi starts.

  1. Reads https://api.github.com/repos/Mntrvcss/frost/releases/latest (no token).
  2. If the release is newer than version.txt: downloads frost-kit.zip and its .sha256,
     verifies the SHA-256, extracts to a temp folder and runs install.ps1 -Update.
     Any download / hash / extract error leaves everything as it was.
  3. On every run: if a Vivaldi version folder lacks the Frost files (Vivaldi updated itself),
     re-applies them, even when there is no new release.

Test overrides (environment): OCW_UPDATE_API (URL of a latest-release JSON, file:// or http://),
OCW_HOME, OCW_KITHOME, OCW_VIVALDI_ROOT, OCW_DRYRUN_PATCH=1.
#>
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$Home2    = if ($env:OCW_HOME) { $env:OCW_HOME } else { Join-Path $env:LOCALAPPDATA 'Frost' }
$KitHome  = if ($env:OCW_KITHOME) { $env:OCW_KITHOME } else { Join-Path $env:APPDATA 'Frost' }
$VivRoot  = $env:OCW_VIVALDI_ROOT
$DryRun   = [bool]$env:OCW_DRYRUN_PATCH
$TestMode = [bool]$env:OCW_UPDATE_API
$Api      = if ($env:OCW_UPDATE_API) { $env:OCW_UPDATE_API } else { 'https://api.github.com/repos/Mntrvcss/frost/releases/latest' }
$AssetPrefix = 'https://github.com/Mntrvcss/frost/releases/download/'
$LogFile  = Join-Path $Home2 'update.log'

function Write-Log([string]$m) {
    try {
        if (-not (Test-Path -LiteralPath $Home2)) { New-Item -ItemType Directory -Force -Path $Home2 | Out-Null }
        if ((Test-Path -LiteralPath $LogFile) -and (Get-Item -LiteralPath $LogFile).Length -gt 65536) { Move-Item -LiteralPath $LogFile -Destination ($LogFile + '.1') -Force }
        Add-Content -LiteralPath $LogFile -Value ((Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + '  ' + $m)
    } catch { }
}

# One run at a time (logon and daily triggers can overlap).
$created = $false
$mutex = New-Object System.Threading.Mutex($true, 'Local\FrostUpdater', [ref]$created)
if (-not $created) { exit 0 }

function New-Client {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $wc = New-Object System.Net.WebClient
    $wc.Headers['User-Agent'] = 'frost-updater'
    $wc.Headers['Accept'] = 'application/vnd.github+json'
    $wc
}
function ConvertTo-Ver([string]$s) {
    $s = ([string]$s).Trim().TrimStart('v', 'V')
    if ($s -notmatch '^\d+\.\d+\.\d+$') { throw ('Unexpected version: ' + $s) }
    [version]$s
}

function Invoke-ReleaseUpdate {
    $wc = New-Client
    $rel = $wc.DownloadString($Api) | ConvertFrom-Json
    $remote = ConvertTo-Ver $rel.tag_name
    $vf = Join-Path $Home2 'version.txt'
    $local = [version]'0.0.0'
    if (Test-Path -LiteralPath $vf) { try { $local = ConvertTo-Ver (Get-Content -LiteralPath $vf -Raw) } catch { } }
    if ($remote -le $local) { Write-Log ('Up to date (' + $local + ')'); return }
    Write-Log ('Update found: ' + $local + ' -> ' + $remote)

    $zipA = @($rel.assets | Where-Object { $_.name -eq 'frost-kit.zip' })[0]
    $shaA = @($rel.assets | Where-Object { $_.name -eq 'frost-kit.zip.sha256' })[0]
    if (-not $zipA -or -not $shaA) { throw 'Release has no frost-kit.zip / .sha256 asset' }
    foreach ($a in $zipA, $shaA) {
        if (-not $TestMode -and -not ([string]$a.browser_download_url).StartsWith($AssetPrefix)) { throw ('Unexpected asset URL: ' + $a.browser_download_url) }
    }

    $tmp = Join-Path $Home2 ('tmp-' + [guid]::NewGuid().ToString('N'))
    try {
        New-Item -ItemType Directory -Force -Path $tmp | Out-Null
        $zip = Join-Path $tmp 'kit.zip'; $sha = Join-Path $tmp 'kit.sha256'
        $wc.DownloadFile([string]$zipA.browser_download_url, $zip)
        $wc.DownloadFile([string]$shaA.browser_download_url, $sha)
        if ((Get-Item -LiteralPath $zip).Length -gt 50MB) { throw 'Kit zip is unexpectedly large' }
        $m = [regex]::Match((Get-Content -LiteralPath $sha -Raw), '(?i)\b[0-9a-f]{64}\b')
        if (-not $m.Success) { throw 'No SHA-256 in the .sha256 asset' }
        $actual = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash
        if ($actual -ne $m.Value.ToUpperInvariant()) { throw ('SHA-256 mismatch (expected ' + $m.Value + ', got ' + $actual + '); nothing changed') }
        $kit = Join-Path $tmp 'kit'
        Expand-Archive -LiteralPath $zip -DestinationPath $kit -Force
        foreach ($f in 'install.ps1', 'update.ps1', 'common.ps1', 'VERSION', 'files\custom.js', 'files\custom.css', 'files\yt-clean\manifest.json') {
            if (-not (Test-Path -LiteralPath (Join-Path $kit $f))) { throw ('Kit is incomplete: ' + $f) }
        }
        if ((ConvertTo-Ver (Get-Content -LiteralPath (Join-Path $kit 'VERSION') -Raw)) -ne $remote) { throw 'Kit VERSION does not match the release tag' }

        $argv = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', (Join-Path $kit 'install.ps1'), '-Update', '-KitHome', $KitHome)
        if ($VivRoot) { $argv += @('-VivaldiRoot', $VivRoot) }
        if ($DryRun) { $argv += '-DryRunPatch' }
        $out = & powershell.exe @argv 2>&1
        $code = $LASTEXITCODE
        foreach ($l in @($out)) { if ("$l".Trim()) { Write-Log ('  install: ' + "$l".Trim()) } }
        if ($code -eq 3) { Write-Log 'Vivaldi files are in use; will retry on the next run'; return }
        if ($code -ne 0) { throw ('install.ps1 -Update failed with exit code ' + $code) }
        if ($DryRun) { Write-Log ('[dry-run] would now record version ' + $remote); return }
        # Refresh the updater itself (this script is fully loaded already), then record the version.
        foreach ($f in 'update.ps1', 'common.ps1') { try { Copy-Item -LiteralPath (Join-Path $kit $f) -Destination (Join-Path $Home2 $f) -Force } catch { Write-Log ('Could not refresh ' + $f + ': ' + $_.Exception.Message) } }
        [IO.File]::WriteAllText($vf, $remote.ToString(), (New-Object Text.UTF8Encoding($false)))
        Write-Log ('Updated to ' + $remote + ' (applies the next time Vivaldi starts)')
    } finally {
        Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
    }
}

# Vivaldi updates replace its folder: re-apply the look when a version folder lacks our files.
function Invoke-Repatch {
    $common = Join-Path $Home2 'common.ps1'
    if (-not (Test-Path -LiteralPath $common)) { return }
    . $common
    $kitCopy = Join-Path $KitHome 'files'
    if (-not (Test-Path -LiteralPath (Join-Path $kitCopy 'custom.js'))) { return }
    foreach ($t in @(Get-VivaldiVersionDirs $VivRoot)) {
        $need = $false
        $html = Read-Utf8 $t.Html
        if (-not $html.Contains($script:MarkStart)) { $need = $true }
        foreach ($p in @(@('custom.css', 'ocw-custom.css'), @('custom.js', 'ocw-custom.js'), @('wallpaper.jpg', 'ocw-wallpaper.jpg'))) {
            if ($p[0] -eq 'wallpaper.jpg' -and -not (Test-Path -LiteralPath (Join-Path $kitCopy $p[0]))) { continue }
            $b = Join-Path $t.Ui $p[1]
            if (-not (Test-Path -LiteralPath $b) -or (Get-FileHash -LiteralPath (Join-Path $kitCopy $p[0])).Hash -ne (Get-FileHash -LiteralPath $b).Hash) { $need = $true }
        }
        if (-not $need) { continue }
        if ($DryRun) { Write-Log ('[dry-run] Vivaldi ' + $t.Version + ' lacks the Frost files: would re-apply'); continue }
        if (-not (Test-Writable $t.Ui) -or -not (Test-FileFree $t.Html)) { Write-Log ('Vivaldi ' + $t.Version + ' needs the look re-applied but its files are not writable/in use; will retry'); continue }
        $argv = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', (Join-Path $KitHome 'install.ps1'), '-Reapply')
        if ($VivRoot) { $argv += @('-VivaldiRoot', $VivRoot) }
        & powershell.exe @argv 2>&1 | Out-Null
        Write-Log ('Re-applied the look to Vivaldi ' + $t.Version + ' (exit ' + $LASTEXITCODE + ')')
    }
}

try {
    try { Invoke-ReleaseUpdate } catch { Write-Log ('Update skipped: ' + $_.Exception.Message) }
    try { Invoke-Repatch } catch { Write-Log ('Re-apply check failed: ' + $_.Exception.Message) }
} finally {
    $mutex.ReleaseMutex()
}
