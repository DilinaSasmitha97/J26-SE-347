@echo off
cd /d "%~dp0"
if not exist node_modules call npm ci
node capture.cjs || exit /b 1
call .\node_modules\.bin\remotion.cmd render research.jsx Research research-video.mp4 --bundle-cache=false --browser-executable="C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --concurrency=4 --crf=16 --log=warn --overwrite || exit /b 1
python research.py mix || exit /b 1
python research.py
