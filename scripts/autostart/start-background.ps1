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

# The stdio bridge (dist/mcp/stdio.js) is what Claude Desktop launches. Build it
# if it is missing so a fresh checkout works after the first login.
if (-not (Test-Path (Join-Path $root 'dist\mcp\stdio.js'))) {
  Write-Note 'Building the MCP stdio bridge...'
  $npm = (Get-Command npm.cmd -ErrorAction SilentlyContinue).Source
  if ($npm) {
    Start-Process -FilePath $npm -ArgumentList 'run', 'build:server' -WorkingDirectory $root -NoNewWindow -Wait `
      -RedirectStandardOutput (Join-Path $logDir 'build.log') -RedirectStandardError (Join-Path $logDir 'build.err.log') | Out-Null
  }
}

Write-Note "Starting VaultF server on 127.0.0.1:$port"
$p = Start-Process -FilePath $node.Source -ArgumentList "`"$tsx`"", 'src/server/index.ts' `
  -WorkingDirectory $root -NoNewWindow -PassThru `
  -RedirectStandardOutput $outLog -RedirectStandardError $errLog
$p.WaitForExit()
exit $p.ExitCode
