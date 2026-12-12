@echo off
setlocal EnableDelayedExpansion
title VaultF Setup
color 0A

echo.
echo  ==========================================
echo    VaultF - First-time Setup
echo  ==========================================
echo.

:: -- Check Node.js ----------------------------------------------------------
node --version >nul 2>&1
if errorlevel 1 (
  echo  [ERROR] Node.js is not installed or not in PATH.
  echo  Download it from https://nodejs.org  (v22 or later required^)
  pause
  exit /b 1
)

for /f "tokens=1 delims=v" %%i in ('node --version') do set NODE_VER=%%i
for /f "tokens=1 delims=." %%i in ('node --version') do set NODE_MAJOR=%%i
set NODE_MAJOR=%NODE_MAJOR:v=%
if %NODE_MAJOR% LSS 22 (
  echo  [ERROR] Node.js v22+ required. You have:
  node --version
  echo  Download from https://nodejs.org
  pause
  exit /b 1
)

echo  [OK] Node.js:
node --version

:: -- Create .env if missing -------------------------------------------------
if not exist ".env" (
  copy ".env.example" ".env" >nul
  echo  [OK] Created .env from .env.example
) else (
  echo  [OK] .env already exists
)

:: -- Install dependencies ---------------------------------------------------
echo.
echo  Installing dependencies...
echo  (first install compiles better-sqlite3 - may take 1-3 minutes^)
echo.

npm install
if errorlevel 1 (
  echo.
  echo  [ERROR] npm install failed.
  echo  If you see a node-gyp error, install build tools:
  echo    npm install --global windows-build-tools
  echo  Or run:  npm install --global --production windows-build-tools
  pause
  exit /b 1
)

echo.
echo  [OK] Dependencies installed.

:: -- Build MCP server -------------------------------------------------------
echo.
echo  Building MCP server for agent connections...
npm run build:server
if errorlevel 1 (
  echo  [WARN] Build failed - MCP stdio transport won't work until fixed.
  echo  You can still use the web UI and HTTP MCP endpoint.
)

:: -- Done -------------------------------------------------------------------
echo.
echo  ==========================================
echo    Setup complete!
echo  ==========================================
echo.
echo  To start VaultF:
echo    Double-click  run.bat
echo    or run:  npm run dev  +  npm run ui
echo.
echo  On first launch, set your master passphrase
echo  and name your first profile.
echo.

set /p LAUNCH="Start VaultF now? [Y/n]: "
if /i "!LAUNCH!"=="n" goto done
if /i "!LAUNCH!"=="no" goto done

call run.bat
goto end

:done
echo.
echo  Run run.bat when you're ready.

:end
pause
