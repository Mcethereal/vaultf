@echo off
rem VaultF autostart: start the background server (API + MCP) at every Windows login.
rem   autostart.bat            install the logon task and start it now
rem   autostart.bat uninstall  remove the logon task and stop the background server
rem   autostart.bat status     show whether the task is registered and running
rem NOTE: keep this file ASCII with CRLF line endings.
setlocal
cd /d "%~dp0"
set "ACTION=%~1"
if "%ACTION%"=="" set "ACTION=install"
set "PS=powershell -NoProfile -ExecutionPolicy Bypass -File"
if /i "%ACTION%"=="install"   %PS% "%~dp0scripts\autostart\install-autostart.ps1" & goto end
if /i "%ACTION%"=="uninstall" %PS% "%~dp0scripts\autostart\uninstall-autostart.ps1" -Stop & goto end
if /i "%ACTION%"=="status"    powershell -NoProfile -Command "Get-ScheduledTask -TaskName VaultF -ErrorAction SilentlyContinue | Select-Object TaskName,State | Format-Table -AutoSize; $t = Get-ScheduledTask -TaskName VaultF -ErrorAction SilentlyContinue; if (-not $t) { 'VaultF autostart is not installed.' }" & goto end
echo Usage: autostart.bat [install^|uninstall^|status]
:end
echo.
if "%VAULTF_NO_PAUSE%"=="" pause
endlocal
