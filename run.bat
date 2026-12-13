@echo off
setlocal EnableDelayedExpansion
title VaultF
rem Always run from the folder this file is in (double-click, "Run as admin", or a shortcut)
cd /d "%~dp0"

rem NOTE: keep this file ASCII with CRLF line endings. LF-only .bat files make
rem cmd.exe skip labels and close the window without an error.

rem VaultF has ONE address: http://127.0.0.1:4737 serves the UI, the API and
rem the MCP endpoint. This script builds the UI, (re)starts the server and
rem opens that address. If the "VaultF" autostart task is installed, it
rem restarts that task instead of opening a second server window.

set "VF_PORT=4737"
set "URL=http://127.0.0.1:%VF_PORT%"

echo.
echo  [VaultF] Starting in %CD%
echo.

rem -- Node.js ---------------------------------------------------------------
where node >nul 2>&1
if errorlevel 1 (
  echo  [ERROR] Node.js is not installed or not on PATH.
  echo          Install v22 or later from https://nodejs.org and try again.
  goto fail
)

rem -- First run: install dependencies ----------------------------------------
if not exist "node_modules\" (
  echo  [VaultF] node_modules not found. Running setup first...
  call "%~dp0setup.bat"
  goto end
)

if not exist ".env" (
  if exist ".env.example" copy ".env.example" ".env" >nul
)

if not exist "logs\" mkdir logs

rem -- Build the server, the MCP bridge and the UI ------------------------------
echo  [VaultF] Building (server, MCP bridge and UI)...
call npm run build > "logs\build.log" 2>&1
if errorlevel 1 (
  echo  [WARN] Build failed, see logs\build.log.
  if not exist "dist\ui\index.html" goto fail
  echo         Using the last good build.
) else (
  echo  [OK] Built.
  echo built> "dist\.build-stamp"
)

rem -- Stop the old server ------------------------------------------------------
set "TASK=0"
schtasks /Query /TN VaultF >nul 2>&1
if not errorlevel 1 set "TASK=1"
if "%TASK%"=="1" schtasks /End /TN VaultF >nul 2>&1
for /f "tokens=5" %%a in ('netstat -aon 2^>nul ^| findstr /r /c:":%VF_PORT% .*LISTENING"') do taskkill /PID %%a /F >nul 2>&1
rem The old dev UI server (port 4738) is no longer used; stop it if it is still around
for /f "tokens=5" %%a in ('netstat -aon 2^>nul ^| findstr /r /c:":4738 .*LISTENING"') do taskkill /PID %%a /F >nul 2>&1

rem -- Start it ---------------------------------------------------------------------
if "%TASK%"=="1" (
  echo  [VaultF] Restarting the VaultF background task...
  schtasks /Run /TN VaultF >nul 2>&1
) else (
  echo  [VaultF] Starting the server...
  start "VaultF-Server" /min cmd /k "cd /d "%~dp0" && npx tsx src/server/index.ts > logs\server.log 2>&1"
)

set /a tries=0
:waitapi
set /a tries+=1
if !tries! gtr 60 (
  echo  [ERROR] VaultF did not start within 60 seconds. Last lines of the log:
  echo.
  if "%TASK%"=="1" (
    powershell -NoProfile -Command "Get-Content -Path 'logs\background.err.log','logs\background.log' -Tail 15 -ErrorAction SilentlyContinue" 2>nul
  ) else (
    powershell -NoProfile -Command "Get-Content -Path 'logs\server.log' -Tail 25" 2>nul
  )
  goto fail
)
timeout /t 1 /nobreak >nul
powershell -NoProfile -Command "try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 %URL%/api/status | Out-Null; exit 0 } catch { exit 1 }" >nul 2>&1
if errorlevel 1 goto waitapi

echo.
echo  +--------------------------------------------------+
echo  ^|  VaultF is running                               ^|
echo  ^|  Open: http://127.0.0.1:4737                     ^|
echo  ^|  (UI, API and MCP all live at this one address)  ^|
echo  ^|                                                  ^|
echo  ^|  The vault starts LOCKED after every restart:    ^|
echo  ^|  unlock it in the browser before agents connect. ^|
echo  +--------------------------------------------------+
echo.
if "%TASK%"=="1" (
  echo  Running in the background ^(autostart task^). You can close this window.
) else (
  echo  Logs: logs\server.log. Close the VaultF-Server window to stop VaultF.
  echo  Tip: run autostart.bat once to start VaultF with Windows instead.
)
start "" %URL%
goto end

:fail
echo.
echo  VaultF did not start. The messages above say why.

:end
echo.
pause
endlocal
