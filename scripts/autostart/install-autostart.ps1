# Registers a per-user scheduled task that starts the VaultF background server
# (API + MCP, no window) every time you log in to Windows. No admin rights needed.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\autostart\install-autostart.ps1
#   ... -NoStart     register only, do not start it now
#
# Undo with uninstall-autostart.ps1 (or: autostart.bat uninstall).

param([switch]$NoStart)

$ErrorActionPreference = 'Stop'
$TaskName = 'VaultF'
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$launcher = Join-Path $PSScriptRoot 'start-background.ps1'

if ($env:OS -ne 'Windows_NT') { throw 'Autostart via Task Scheduler is Windows only.' }
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Node.js is not on PATH. Install v22+ first.' }
if (-not (Test-Path (Join-Path $root 'node_modules'))) { throw 'node_modules is missing. Run setup.bat first.' }

$user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name

# conhost --headless runs the console program with no window at all
# (powershell -WindowStyle Hidden still flashes one for a moment).
$conhost = Join-Path $env:WINDIR 'System32\conhost.exe'
$psArgs  = "-NoProfile -ExecutionPolicy Bypass -File `"$launcher`""
$action  = New-ScheduledTaskAction -Execute $conhost -Argument "--headless powershell.exe $psArgs" -WorkingDirectory $root

$trigger = New-ScheduledTaskTrigger -AtLogOn -User $user
$trigger.Delay = 'PT10S'   # let the desktop and network settle first

$settings = New-ScheduledTaskSettingsSet `
  -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -StartWhenAvailable -MultipleInstances IgnoreNew `
  -ExecutionTimeLimit ([TimeSpan]::Zero) `
  -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)

$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited

Register-ScheduledTask -TaskName $TaskName -TaskPath '\' `
  -Action $action -Trigger $trigger -Settings $settings -Principal $principal `
  -Description "Starts the VaultF API + MCP server ($root) at logon so agents can connect. Logs: $root\logs\background.log" `
  -Force | Out-Null

Write-Host "[OK] Scheduled task '$TaskName' registered for $user (runs at logon)."

if (-not $NoStart) {
  Start-ScheduledTask -TaskName $TaskName
  Write-Host "[OK] Started. VaultF comes up on http://127.0.0.1:4737 (UI, API and MCP) in a few seconds."
}
Write-Host '     The vault still starts locked: unlock it once in the UI before agents can read secrets.'
