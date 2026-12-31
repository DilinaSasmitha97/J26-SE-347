@echo off
cd /d "%~dp0"
if not exist node_modules call npm ci
node capture.cjs || exit /b 1
call node_modules\.bin\remotion.cmd render film.jsx Exhibit visual.mp4 --browser-executable="C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --concurrency=4 --crf=16 --overwrite --bundle-cache=false || exit /b 1
python finish.py mix || exit /b 1
python finish.py
