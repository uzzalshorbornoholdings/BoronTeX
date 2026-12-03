@echo off
REM BoronTeX local server - double-click this file to run the app offline.
cd /d "%~dp0"
where python >nul 2>nul
if errorlevel 1 (
  echo Python was not found.
  echo Install it from https://www.python.org/downloads/
  echo IMPORTANT: tick "Add python.exe to PATH" during install, then run this file again.
  pause
  exit /b 1
)
echo Starting BoronTeX at http://localhost:8000 ...
echo Keep this window open while you use the app. Close it to stop the server.
start "" "http://localhost:8000"
if exist serve.py (
  python serve.py 8000
) else (
  REM Fallback: plain server works, but non-ASCII characters may show as
  REM mojibake (see serve.py for why). serve.py is included in the zip.
  python -m http.server 8000
)
pause
