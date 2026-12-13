# Removes the "VaultF" logon task created by install-autostart.ps1.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\autostart\uninstall-autostart.ps1
#   ... -Stop        also stop the background server that the task started

param([switch]$Stop)

$ErrorActionPreference = 'Stop'
$TaskName = 'VaultF'

$task = Get-ScheduledTask -TaskName $TaskName -TaskPath '\' -ErrorAction SilentlyContinue
if (-not $task) {
  Write-Host "[OK] No '$TaskName' task is registered. Nothing to remove."
  exit 0
}

if ($Stop) {
  # Ends the task's process tree (the launcher and the node server under it).
  Stop-ScheduledTask -TaskName $TaskName -TaskPath '\' -ErrorAction SilentlyContinue
  Write-Host '[OK] Stopped the background server.'
}

Unregister-ScheduledTask -TaskName $TaskName -TaskPath '\' -Confirm:$false
Write-Host "[OK] Removed scheduled task '$TaskName'. VaultF will no longer start at logon."
