# Runs the VaultF API + MCP server with no window.
#
# The "VaultF" scheduled task (see install-autostart.ps1) starts this at logon so
# agents such as Claude can reach http://127.0.0.1:<PORT>/mcp without the UI
# being open. It stays in the foreground for as long as the server runs, so the
# task's restart-on-failure setting can bring a crashed server back.

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
Set-Location $root

$logDir = Join-Path $root 'logs'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$outLog = Join-Path $logDir 'background.log'
$errLog = Join-Path $logDir 'background.err.log'
$noteLog = Join-Path $logDir 'autostart.log'

# background*.log are rewritten on every start; autostart.log keeps a history,
# so roll it over at 1 MB.
if ((Test-Path $noteLog) -and (Get-Item $noteLog).Length -gt 1MB) { Move-Item -Force $noteLog "$noteLog.old" }

function Write-Note([string]$msg) {
  Add-Content -Path $noteLog -Value ("[{0}] [autostart] {1}" -f (Get-Date -Format s), $msg)
}

# Same port the server will use (.env PORT, default 4737).
$port = 4737
if ($env:PORT) {
  $port = [int]$env:PORT
} elseif (Test-Path '.env') {
  $m = Select-String -Path '.env' -Pattern '^\s*PORT\s*=\s*(\d+)' | Select-Object -First 1
  if ($m) { $port = [int]$m.Matches[0].Groups[1].Value }
}

if (Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue) {
  Write-Note "Port $port is already in use (VaultF is probably running). Nothing to do."
  exit 0
}

$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) { Write-Note 'Node.js is not on PATH. Install v22+ and log in again.'; exit 1 }

$tsx = Join-Path $root 'node_modules\tsx\dist\cli.mjs'
if (-not (Test-Path $tsx)) { Write-Note 'node_modules is missing. Run setup.bat once.'; exit 1 }

if (-not (Test-Path '.env') -and (Test-Path '.env.example')) { Copy-Item '.env.example' '.env' }

# Build the MCP bridge (what agent apps launch) and the UI (served on the same
# address as the API) when they are missing or older than the source, so the
# task always serves the code that is checked out.
$stamp = Join-Path $root 'dist\.build-stamp'
$needBuild = -not (Test-Path (Join-Path $root 'dist\mcp\stdio.js')) -or -not (Test-Path (Join-Path $root 'dist\ui\index.html')) -or -not (Test-Path $stamp)
if (-not $needBuild) {
  $built = (Get-Item $stamp).LastWriteTime
  $newest = Get-ChildItem -Path (Join-Path $root 'src') -Recurse -File | Sort-Object LastWriteTime -Descending | Select-Object -First 1
  if ($newest -and $newest.LastWriteTime -gt $built) { $needBuild = $true }
}
if ($needBuild) {
  Write-Note 'Building VaultF (server, MCP bridge and UI)...'
  $npm = (Get-Command npm.cmd -ErrorAction SilentlyContinue).Source
  if ($npm) {
    $b = Start-Process -FilePath $npm -ArgumentList 'run', 'build' -WorkingDirectory $root -NoNewWindow -Wait -PassThru `
      -RedirectStandardOutput (Join-Path $logDir 'build.log') -RedirectStandardError (Join-Path $logDir 'build.err.log')
    if ($b.ExitCode -eq 0) { Set-Content -Path $stamp -Value (Get-Date -Format s) } else { Write-Note 'Build failed, see logs\build.log. Starting with the last build.' }
  } else { Write-Note 'npm.cmd not found; skipping the build.' }
}

Write-Note "Starting VaultF on http://127.0.0.1:$port (UI, API and MCP)"
$p = Start-Process -FilePath $node.Source -ArgumentList "`"$tsx`"", 'src/server/index.ts' `
  -WorkingDirectory $root -NoNewWindow -PassThru `
  -RedirectStandardOutput $outLog -RedirectStandardError $errLog
$p.WaitForExit()
exit $p.ExitCode
