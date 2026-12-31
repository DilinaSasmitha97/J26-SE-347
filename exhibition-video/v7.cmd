@echo off
cd /d "%~dp0"
if not exist node_modules call npm ci || exit /b 1
if /i "%1"=="recapture" (
 node take.cjs || exit /b 1
 node capture6.cjs || exit /b 1
)
call .\node_modules\.bin\remotion.cmd render v7.jsx ExhibitV7 "%TEMP%\v7-silent.mp4" --bundle-cache=false --browser-executable="C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --concurrency=4 --crf=16 --log=warn --overwrite || exit /b 1
python v7.py audio || exit /b 1
python v7.py
