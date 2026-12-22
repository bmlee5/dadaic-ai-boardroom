@echo off
setlocal
cd /d "%~dp0"
echo Starting DADAIC AI Boardroom at http://127.0.0.1:3456 ...
start "" cmd /c "timeout /t 2 /nobreak >nul && start http://127.0.0.1:3456"
node server.js
pause
