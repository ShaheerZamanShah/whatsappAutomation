@echo off
title WhatsApp assistant
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is needed. Install the LTS version from https://nodejs.org and open this file again.
  pause
  exit /b 1
)
if not exist "node_modules\@anthropic-ai\sdk" (
  echo Setting up for the first time. This takes about a minute.
  call npm install --omit=dev --no-fund --no-audit
)
node --disable-warning=ExperimentalWarning server.js --open
echo.
echo The assistant has stopped.
pause
