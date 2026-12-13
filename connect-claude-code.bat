@echo off
setlocal
cd /d "%~dp0"
title VaultF - connect Claude Code

where node >nul 2>&1
if errorlevel 1 (
  echo.
  echo  [ERROR] Node.js was not found. Install v22 or later from https://nodejs.org and try again.
  echo.
  pause
  exit /b 1
)

node scripts\connect-agent.mjs claude-code
echo.
pause
