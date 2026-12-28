@echo off
setlocal
cd /d "%~dp0"
where npm.cmd >nul 2>nul || (
  echo Install Node.js 22.18 or later, then reopen Unmute.
  pause
  exit /b 1
)
if not exist "node_modules\preact\package.json" (
  call npm ci || goto failed
) else if not exist "node_modules\.bin\vite.cmd" (
  call npm ci || goto failed
)
call npm run build || goto failed
set "BROWSER=chrome"
echo Keep this window open during the meeting. Press Ctrl+C to stop Unmute.
call npm start -- --open
if errorlevel 1 goto failed
exit /b 0
:failed
echo Check the error above. If Unmute is already running, open http://127.0.0.1:1420 in Chrome.
pause
exit /b 1
