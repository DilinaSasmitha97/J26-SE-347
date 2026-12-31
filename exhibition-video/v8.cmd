@echo off
cd /d "%~dp0"
set "OUT=%USERPROFILE%\Videos\TrustQL-V8"
if not exist "%OUT%\work" mkdir "%OUT%\work"
if /i "%1"=="recapture" (
 node ..\full-product\build.cjs || exit /b 1
 node capture8.cjs || exit /b 1
)
call .\node_modules\.bin\remotion.cmd render v8.jsx TrustQLV8 "%OUT%\work\picture.mp4" --public-dir="%OUT%\public" --bundle-cache=false --browser-executable="C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --concurrency=4 --crf=16 --log=warn --overwrite || exit /b 1
python v8.py audio || exit /b 1
python v8.py finish
