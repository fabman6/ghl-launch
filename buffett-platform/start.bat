@echo off
rem Double-click on Windows to install, start and open Buffett Desk.
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Download the LTS installer from https://nodejs.org, install it, then run this again.
  pause
  exit /b 1
)
if not exist node_modules call npm install
if errorlevel 1 (
  echo Install failed.
  pause
  exit /b 1
)
start "" cmd /c "timeout /t 3 >nul & start http://127.0.0.1:4747"
echo Buffett Desk is starting at http://127.0.0.1:4747  (keep this window open; close it to stop)
node server\index.js
pause
