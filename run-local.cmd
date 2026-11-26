@echo off
REM Double-click to run SELLO on http://localhost:3000 with a local database (Windows).
title SELLO - local
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo Node.js is not installed. Install the LTS version from https://nodejs.org and run this again.
  echo.
  pause
  exit /b 1
)
if not exist node_modules\vite (
  echo Installing packages - first run only, this can take a few minutes...
  where bun >nul 2>nul
  if errorlevel 1 (call npm install) else (call bun install)
  if errorlevel 1 (
    echo Package install failed. See the messages above.
    pause
    exit /b 1
  )
)
call npm run dev:local
pause
