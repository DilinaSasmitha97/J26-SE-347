@echo off
setlocal
cd /d "%~dp0"
if not exist node_modules\jsonwebtoken\package.json (
  call npm ci --ignore-scripts --no-audit --no-fund
  if errorlevel 1 exit /b 1
)
echo Starting Alpha in local presentation mode...
call npm start
