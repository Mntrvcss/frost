# Shared helpers for install.ps1 / uninstall.ps1 (Windows PowerShell 5.1, no external dependencies).
$script:MarkStart = '<!-- ocw:start -->'
$script:MarkEnd   = '<!-- ocw:end -->'
$script:Tags = $script:MarkStart + '<link rel="stylesheet" href="ocw-custom.css" /><script src="ocw-custom.js"></script>' + $script:MarkEnd

function Write-Step($m) { Write-Host ('==> ' + $m) -ForegroundColor Cyan }
function Write-Ok($m)   { Write-Host ('    ' + $m) -ForegroundColor Green }
function Write-Warn2($m){ Write-Host ('    ! ' + $m) -ForegroundColor Yellow }

function Test-Admin {
    $id = [Security.Principal.WindowsIdentity]::GetCurrent()
    (New-Object Security.Principal.WindowsPrincipal($id)).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

# Every "<root>\<version>" folder that has resources\vivaldi\window.html.
function Get-VivaldiVersionDirs([string]$Root) {
    $roots = @()
    if ($Root) { $roots += $Root }
    else {
        foreach ($b in @($env:LOCALAPPDATA, $env:ProgramFiles, ${env:ProgramFiles(x86)})) {
            if ($b) { $roots += (Join-Path $b 'Vivaldi\Application') }
        }
    }
    $out = @()
    foreach ($r in $roots) {
        if (-not (Test-Path -LiteralPath $r)) { continue }
        foreach ($d in Get-ChildItem -LiteralPath $r -Directory -ErrorAction SilentlyContinue) {
            $ui = Join-Path $d.FullName 'resources\vivaldi'
            if (Test-Path -LiteralPath (Join-Path $ui 'window.html')) {
                $out += [pscustomobject]@{ Version = $d.Name; Root = $r; Ui = $ui; Html = (Join-Path $ui 'window.html') }
            }
        }
    }
    $out
}

function Test-Writable([string]$Dir) {
    try {
        $f = Join-Path $Dir ('.ocw-write-test-' + [guid]::NewGuid().ToString('N'))
        [IO.File]::WriteAllText($f, 'x'); Remove-Item -LiteralPath $f -Force
        return $true
    } catch { return $false }
}

# Re-run the calling script elevated with the same parameters, then exit this instance.
function Invoke-Elevated([string]$ScriptPath, $Bound) {
    $a = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-NoExit', '-File', ('"' + $ScriptPath + '"'))
    foreach ($k in $Bound.Keys) {
        $v = $Bound[$k]
        if ($v -is [System.Management.Automation.SwitchParameter]) { if ($v.IsPresent) { $a += ('-' + $k) } }
        else { $a += ('-' + $k); $a += ('"' + $v + '"') }
    }
    Start-Process -FilePath 'powershell.exe' -ArgumentList $a -Verb RunAs | Out-Null
}

function Wait-VivaldiClosed([switch]$Force) {
    while ($true) {
        $p = @(Get-Process -Name vivaldi -ErrorAction SilentlyContinue)
        if (-not $p.Count) { return }
        if ($Force) {
            $a = Read-Host ('Vivaldi is running (' + $p.Count + ' processes). Stop it now? Unsaved work in Vivaldi may be lost. Type y to confirm')
            if ($a -eq 'y') { $p | Stop-Process -Force -ErrorAction SilentlyContinue; Start-Sleep -Seconds 2; continue }
        }
        Read-Host 'Vivaldi is running. Close it completely (check the system tray too), then press Enter'
    }
}

# Remove our block and the one newline that follows it, so window.html does not grow blank lines.
function Remove-OcwBlock([string]$Text) {
    $t = [regex]::Replace($Text, '(?s)' + [regex]::Escape($script:MarkStart) + '.*?' + [regex]::Escape($script:MarkEnd) + '\r?\n?', '')
    # Earlier tooling left a growing run of blank lines between <body> and </body>: collapse it.
    [regex]::Replace($t, '(?s)<body>\s*</body>', "<body>`n</body>")
}

function Read-Utf8([string]$Path)  { [IO.File]::ReadAllText($Path, (New-Object Text.UTF8Encoding($false))) }
function Write-Utf8([string]$Path, [string]$Text) { [IO.File]::WriteAllText($Path, $Text, (New-Object Text.UTF8Encoding($false))) }

function Get-VivaldiShortcuts {
    $dirs = @(
        (Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'),
        (Join-Path $env:ProgramData 'Microsoft\Windows\Start Menu\Programs'),
        (Join-Path $env:APPDATA 'Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar'),
        [Environment]::GetFolderPath('Desktop'),
        [Environment]::GetFolderPath('CommonDesktopDirectory')
    )
    $sh = New-Object -ComObject WScript.Shell
    foreach ($d in $dirs) {
        if (-not $d -or -not (Test-Path -LiteralPath $d)) { continue }
        foreach ($f in Get-ChildItem -LiteralPath $d -Filter '*.lnk' -Recurse -ErrorAction SilentlyContinue) {
            try {
                $l = $sh.CreateShortcut($f.FullName)
                if ($l.TargetPath -match '(?i)\\vivaldi\.exe$') { [pscustomobject]@{ Path = $f.FullName; Link = $l; Target = $l.TargetPath } }
            } catch { }
        }
    }
}

# ---- Minimal JSON text editor ------------------------------------------------------------
# ConvertTo-Json in PowerShell 5.1 re-escapes and reshapes values, so prefs are edited as text:
# a scanner finds the exact span of one value and only that span is replaced.
function Skip-Ws([string]$t, [int]$i) { while ($i -lt $t.Length -and [char]::IsWhiteSpace($t[$i])) { $i++ }; $i }
function Skip-Str([string]$t, [int]$i) {
    $i++
    while ($i -lt $t.Length) {
        $c = $t[$i]
        if ($c -eq '\') { $i += 2; continue }
        if ($c -eq '"') { return $i + 1 }
        $i++
    }
    throw 'unterminated string'
}
function Skip-Val([string]$t, [int]$i) {
    $i = Skip-Ws $t $i
    if ($i -ge $t.Length) { throw 'unexpected end' }
    $c = $t[$i]
    if ($c -eq '"') { return (Skip-Str $t $i) }
    if ($c -eq '{' -or $c -eq '[') {
        $d = 0
        while ($i -lt $t.Length) {
            $c = $t[$i]
            if ($c -eq '"') { $i = Skip-Str $t $i; continue }
            if ($c -eq '{' -or $c -eq '[') { $d++ }
            elseif ($c -eq '}' -or $c -eq ']') { $d--; if ($d -eq 0) { return $i + 1 } }
            $i++
        }
        throw 'unterminated container'
    }
    while ($i -lt $t.Length) {
        $c = $t[$i]
        if ($c -eq ',' -or $c -eq '}' -or $c -eq ']' -or [char]::IsWhiteSpace($c)) { break }
        $i++
    }
    $i
}
# Span of member $key (or array element when $key is an int) inside the container starting at $cs.
function Find-Member([string]$t, [int]$cs, $key) {
    $isArr = $key -is [int]
    if ($t[$cs] -ne $(if ($isArr) { '[' } else { '{' })) { throw 'shape' }
    $i = $cs + 1; $n = 0
    while ($true) {
        $i = Skip-Ws $t $i
        if ($t[$i] -eq '}' -or $t[$i] -eq ']') { return $null }
        if ($isArr) {
            $vs = $i; $ve = Skip-Val $t $i
            if ($n -eq $key) { return @{ Start = $vs; End = $ve } }
            $n++
        } else {
            if ($t[$i] -ne '"') { throw 'shape' }
            $ke = Skip-Str $t $i
            $k = $t.Substring($i + 1, $ke - $i - 2)
            $j = Skip-Ws $t $ke
            if ($t[$j] -ne ':') { throw 'shape' }
            $vs = Skip-Ws $t ($j + 1); $ve = Skip-Val $t $vs
            if ($k -ceq $key) { return @{ Start = $vs; End = $ve } }
        }
        $i = Skip-Ws $t $ve
        if ($t[$i] -eq ',') { $i++ }
    }
}
# Returns the text with the value at $path set to the JSON literal $lit. Throws 'shape' when the
# structure is not what we expect (caller skips that edit).
function Set-JsonPath([string]$t, [object[]]$path, [string]$lit) {
    $cs = Skip-Ws $t 0
    for ($p = 0; $p -lt $path.Count; $p++) {
        $seg = $path[$p]; $last = ($p -eq $path.Count - 1)
        $m = Find-Member $t $cs $seg
        if ($m) {
            if ($last) { return $t.Substring(0, $m.Start) + $lit + $t.Substring($m.End) }
            $cs = $m.Start; continue
        }
        if ($seg -is [int]) { throw 'shape' }
        $nested = $lit
        for ($q = $path.Count - 1; $q -gt $p; $q--) {
            if ($path[$q] -is [int]) { throw 'shape' }
            $nested = '{"' + $path[$q] + '":' + $nested + '}'
        }
        $after = Skip-Ws $t ($cs + 1)
        $comma = if ($t[$after] -eq '}') { '' } else { ',' }
        return $t.Substring(0, $cs + 1) + '"' + $seg + '":' + $nested + $comma + $t.Substring($cs + 1)
    }
    $t
}
function Test-JsonText([string]$t) {
    Add-Type -AssemblyName System.Web.Extensions
    $s = New-Object System.Web.Script.Serialization.JavaScriptSerializer
    $s.MaxJsonLength = [int]::MaxValue; $s.RecursionLimit = 1000
    try { $null = $s.DeserializeObject($t); $true } catch { $false }
}

# True when the file is missing or can be opened exclusively (nothing holds it open).
function Test-FileFree([string]$Path) {
    if (-not (Test-Path -LiteralPath $Path)) { return $true }
    try { $s = [IO.File]::Open($Path, 'Open', 'ReadWrite', 'None'); $s.Close(); return $true } catch { return $false }
}

# ---- Apps & features entry (per user, no administrator) ----
function Get-FrostUninstallKey {
    $root = if ($env:OCW_UNINSTALL_ROOT) { $env:OCW_UNINSTALL_ROOT } else { 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall' }
    return (Join-Path $root 'Frost')
}
function Register-FrostUninstall([string]$KitHome, [string]$Version) {
    $k = Get-FrostUninstallKey
    New-Item -Path $k -Force | Out-Null
    $un = 'powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + (Join-Path $KitHome 'uninstall.ps1') + '" -SkipRunningCheck'
    $vals = @{ DisplayName = 'Frost'; Publisher = 'Frost'; DisplayVersion = $Version; DisplayIcon = (Join-Path $KitHome 'files\frost.ico'); InstallLocation = $KitHome; UninstallString = $un }
    foreach ($n in $vals.Keys) { New-ItemProperty -Path $k -Name $n -Value $vals[$n] -PropertyType String -Force | Out-Null }
    foreach ($n in 'NoModify', 'NoRepair') { New-ItemProperty -Path $k -Name $n -Value 1 -PropertyType DWord -Force | Out-Null }
}
function Unregister-FrostUninstall {
    $k = Get-FrostUninstallKey
    if (Test-Path -LiteralPath $k) { Remove-Item -LiteralPath $k -Recurse -Force -ErrorAction SilentlyContinue }
}

# ---- In-browser update: native messaging host for Frost Helper (per user, no administrator) ----
$script:NativeHostName = 'com.frost.updater'
$script:NativeHostKeys = @('HKCU:\Software\Vivaldi\NativeMessagingHosts', 'HKCU:\Software\Google\Chrome\NativeMessagingHosts')

# Extension ID of an unpacked extension: Chromium hashes the absolute path (UTF-16LE), SHA-256, first 16 bytes, a-p.
function Get-FrostExtensionId([string]$Path) {
    $full = [IO.Path]::GetFullPath($Path).TrimEnd('\')
    $h = [Security.Cryptography.SHA256]::Create().ComputeHash([Text.Encoding]::Unicode.GetBytes($full))
    $sb = New-Object Text.StringBuilder
    foreach ($b in $h[0..15]) { [void]$sb.Append([char](97 + ($b -shr 4))).Append([char](97 + ($b -band 15))) }
    $sb.ToString()
}

# Writes the launcher + manifest next to host.ps1 (in $HostHome) and points Vivaldi at it.
# $ExtPaths: folders Frost Helper is loaded from (its IDs go into allowed_origins).
function Register-FrostNativeHost([string]$HostHome, [string[]]$ExtPaths) {
    if (-not (Test-Path -LiteralPath (Join-Path $HostHome 'host.ps1'))) { throw 'host.ps1 is missing in ' + $HostHome }
    $cmd = Join-Path $HostHome 'frost-host.cmd'
    [IO.File]::WriteAllText($cmd, "@echo off`r`npowershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File `"%~dp0host.ps1`"`r`n", (New-Object Text.ASCIIEncoding))
    $origins = @($ExtPaths | Where-Object { $_ } | ForEach-Object { 'chrome-extension://' + (Get-FrostExtensionId $_) + '/' } | Select-Object -Unique)
    if (-not $origins.Count) { throw 'No extension folder given' }
    $manifest = [ordered]@{ name = $script:NativeHostName; description = 'Frost updater (checks and installs Frost releases)'; path = $cmd; type = 'stdio'; allowed_origins = $origins }
    $mf = Join-Path $HostHome ($script:NativeHostName + '.json')
    Write-Utf8 $mf (($manifest | ConvertTo-Json -Compress))
    foreach ($k in $script:NativeHostKeys) {
        $key = Join-Path $k $script:NativeHostName
        New-Item -Path $key -Force | Out-Null
        Set-ItemProperty -Path $key -Name '(default)' -Value $mf
    }
    $mf
}
function Unregister-FrostNativeHost([string]$HostHome) {
    foreach ($k in $script:NativeHostKeys) { Remove-Item -LiteralPath (Join-Path $k $script:NativeHostName) -Recurse -Force -ErrorAction SilentlyContinue }
}
