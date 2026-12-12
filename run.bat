@echo off
setlocal EnableDelayedExpansion
title VaultF
rem Always run from the folder this file is in (double-click, "Run as admin", or a shortcut)
cd /d "%~dp0"

rem NOTE: keep this file ASCII with CRLF line endings. LF-only .bat files make
rem cmd.exe skip labels and close the window without an error.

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

rem -- Free the ports if an old VaultF is still running ------------------------
for /f "tokens=5" %%a in ('netstat -aon 2^>nul ^| findstr /r /c:":4737 .*LISTENING"') do taskkill /PID %%a /F >nul 2>&1
for /f "tokens=5" %%a in ('netstat -aon 2^>nul ^| findstr /r /c:":4738 .*LISTENING"') do taskkill /PID %%a /F >nul 2>&1

rem -- Build MCP server (for agents) -------------------------------------------
echo  [VaultF] Building MCP server...
call npm run build:server > "logs\build.log" 2>&1
if errorlevel 1 (
  echo  [WARN] MCP build failed, see logs\build.log. The UI still works.
) else (
  echo  [OK] MCP server built.
)

rem -- API server ----------------------------------------------------------------
echo  [VaultF] Starting API server...
start "VaultF-API" /min cmd /k "cd /d "%~dp0" && npx tsx src/server/index.ts > logs\server.log 2>&1"

set /a tries=0
:waitapi
set /a tries+=1
if !tries! gtr 60 (
  echo  [ERROR] API did not start within 60 seconds. Last lines of logs\server.log:
  echo.
  powershell -NoProfile -Command "Get-Content -Path 'logs\server.log' -Tail 25" 2>nul
  goto fail
)
timeout /t 1 /nobreak >nul
powershell -NoProfile -Command "try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 http://127.0.0.1:4737/api/status | Out-Null; exit 0 } catch { exit 1 }" >nul 2>&1
if errorlevel 1 goto waitapi
echo  [OK] API ready on http://127.0.0.1:4737

rem -- UI ------------------------------------------------------------------------
echo  [VaultF] Starting UI...
start "VaultF-UI" /min cmd /k "cd /d "%~dp0" && npx vite --port 4738 --host 127.0.0.1 > logs\ui.log 2>&1"

set /a tries=0
:waitui
set /a tries+=1
if !tries! gtr 60 (
  echo  [ERROR] UI did not start within 60 seconds. Last lines of logs\ui.log:
  echo.
  powershell -NoProfile -Command "Get-Content -Path 'logs\ui.log' -Tail 25" 2>nul
  goto fail
)
timeout /t 1 /nobreak >nul
powershell -NoProfile -Command "try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 http://127.0.0.1:4738 | Out-Null; exit 0 } catch { exit 1 }" >nul 2>&1
if errorlevel 1 goto waitui

echo.
echo  +------------------------------------------+
echo  ^|  VaultF is running                       ^|
echo  ^|  Open: http://127.0.0.1:4738             ^|
echo  ^|                                          ^|
echo  ^|  Logs: logs\server.log, logs\ui.log      ^|
echo  ^|  Close the VaultF-API and VaultF-UI      ^|
echo  ^|  windows to stop VaultF.                 ^|
echo  +------------------------------------------+
echo.
start "" http://127.0.0.1:4738
goto end

:fail
echo.
echo  VaultF did not start. The messages above say why.

:end
echo.
pause
endlocal
