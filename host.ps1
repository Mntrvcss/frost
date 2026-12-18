<#
Frost native messaging host (Windows PowerShell 5.1). Started by Vivaldi through frost-host.cmd when the
Frost Helper extension calls chrome.runtime.sendNativeMessage('com.frost.updater', ...).
Protocol: 4-byte little-endian length + UTF-8 JSON, on stdin / stdout. Nothing else may be written to stdout.

  {"cmd":"ping"}     -> {"ok":true,"host":1}
  {"cmd":"check"}    -> {"ok":true,"current","latest","newer","notes","url"}   (update.ps1 -CheckOnly)
  {"cmd":"install"}  -> {"ok":true,"state","version"} | {"ok":false,"error"}    (update.ps1 -Json: same verified path as the updater)
#>
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$Here = $PSScriptRoot
$Update = Join-Path $Here 'update.ps1'
$stdin = [Console]::OpenStandardInput()
$stdout = [Console]::OpenStandardOutput()
$utf8 = New-Object Text.UTF8Encoding($false)

function Read-Exactly([int]$n) {
    $buf = New-Object byte[] $n
    $got = 0
    while ($got -lt $n) {
        $r = $stdin.Read($buf, $got, $n - $got)
        if ($r -le 0) { return $null }
        $got += $r
    }
    , $buf
}
function Send($obj) {
    $bytes = $utf8.GetBytes(($obj | ConvertTo-Json -Compress -Depth 4))
    $stdout.Write([BitConverter]::GetBytes([int]$bytes.Length), 0, 4)
    $stdout.Write($bytes, 0, $bytes.Length)
    $stdout.Flush()
}

# Runs update.ps1 in its own process (own stdin, captured stdout) and returns its last JSON line.
function Invoke-Update([string[]]$extra, [int]$timeoutSec) {
    if (-not (Test-Path -LiteralPath $Update)) { return @{ ok = $false; error = 'update.ps1 is missing next to the host' } }
    $psi = New-Object Diagnostics.ProcessStartInfo
    $psi.FileName = 'powershell.exe'
    $psi.Arguments = '-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "' + $Update + '" ' + ($extra -join ' ')
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true
    $psi.RedirectStandardInput = $true
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.StandardOutputEncoding = $utf8
    $p = [Diagnostics.Process]::Start($psi)
    $p.StandardInput.Close()
    $outTask = $p.StandardOutput.ReadToEndAsync()
    $errTask = $p.StandardError.ReadToEndAsync()
    if (-not $p.WaitForExit($timeoutSec * 1000)) {
        try { $p.Kill() } catch { }
        return @{ ok = $false; error = 'The update took too long and was stopped' }
    }
    $p.WaitForExit()
    $line = @(($outTask.Result -split "`r?`n") | Where-Object { $_.Trim().StartsWith('{') }) | Select-Object -Last 1
    if (-not $line) { return @{ ok = $false; error = 'The updater returned no result' } }
    $line | ConvertFrom-Json
}

try {
    while ($true) {
        $h = Read-Exactly 4
        if (-not $h) { break }
        $len = [BitConverter]::ToInt32($h, 0)
        if ($len -le 0 -or $len -gt 65536) { Send @{ ok = $false; error = 'Bad message' }; break }
        $body = Read-Exactly $len
        if (-not $body) { break }
        try {
            $msg = $utf8.GetString($body) | ConvertFrom-Json
            switch ([string]$msg.cmd) {
                'ping'    { Send @{ ok = $true; host = 1 } }
                'check'   { Send (Invoke-Update @('-CheckOnly') 60) }
                'install' { Send (Invoke-Update @('-Json') 600) }
                default   { Send @{ ok = $false; error = 'Unknown command' } }
            }
        } catch { Send @{ ok = $false; error = [string]$_.Exception.Message } }
    }
} catch { }
