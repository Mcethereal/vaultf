@echo off
chcp 65001 >nul
setlocal EnableDelayedExpansion
title VaultF

:: ── Auto-setup on first run ────────────────────────────────────────────────
if not exist "node_modules" (
  echo [VaultF] node_modules not found - running setup first...
  call setup.bat
  exit /b
)

if not exist ".env" (
  copy ".env.example" ".env" >nul
)

:: ── Kill anything already on these ports ───────────────────────────────────
for /f "tokens=5" %%a in ('netstat -aon 2^>nul ^| findstr ":4737 "') do (
  taskkill /PID %%a /F >nul 2>&1
)
for /f "tokens=5" %%a in ('netstat -aon 2^>nul ^| findstr ":4738 "') do (
  taskkill /PID %%a /F >nul 2>&1
)

:: ── Create logs dir ────────────────────────────────────────────────────────
if not exist "logs" mkdir logs

:: ── Build MCP server ────────────────────────────────────────────────────────
echo [VaultF] Building MCP server...
call npm run build:server >logs\build.log 2>&1
if errorlevel 1 (
  echo [WARN] MCP build failed. See logs\build.log
) else (
  echo [OK] MCP server built.
)

:: ── Start API server in background ─────────────────────────────────────────
echo [VaultF] Starting API server...
start "VaultF-API" /min cmd /c "cd /d %~dp0 && npx tsx src/server/index.ts > logs\server.log 2>&1"

:: ── Wait for API to respond ─────────────────────────────────────────────────
:waitapi
timeout /t 1 /nobreak >nul
curl -s http://127.0.0.1:4737/api/status >nul 2>&1
if errorlevel 1 goto waitapi
echo [OK] API ready on port 4737.

:: ── Start UI in background ─────────────────────────────────────────────────
echo [VaultF] Starting UI...
start "VaultF-UI" /min cmd /c "cd /d %~dp0 && npx vite --force --port 4738 --host 127.0.0.1 > logs\ui.log 2>&1"

:: ── Wait for UI ─────────────────────────────────────────────────────────────
:waitui
timeout /t 1 /nobreak >nul
curl -s http://127.0.0.1:4738 >nul 2>&1
if errorlevel 1 goto waitui
echo [OK] UI ready.

:: ── Done ───────────────────────────────────────────────────────────────────
echo.
echo  +------------------------------------------+
echo  ^|  VaultF is running                       ^|
echo  ^|  Open: http://127.0.0.1:4738             ^|
echo  ^|                                          ^|
echo  ^|  Close this window to stop VaultF        ^|
echo  +------------------------------------------+
echo.

:: Open browser
start http://127.0.0.1:4738

:: Keep window open so user can see the URL
pause
