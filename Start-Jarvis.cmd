@echo off
setlocal
cd /d "%~dp0"
if not exist "backend\.venv\Scripts\python.exe" (
    echo Preparing the Python environment...
    py -3.14 -m uv sync --project backend --python 3.14 --locked
    if errorlevel 1 goto failed
)
if not exist "frontend\dist\index.html" (
    echo Building the chat interface...
    call npm.cmd --prefix frontend ci
    if errorlevel 1 goto failed
    call npm.cmd --prefix frontend run build
    if errorlevel 1 goto failed
)
echo Open http://127.0.0.1:8000 in your browser. Press Ctrl+C here to stop JARVIS.
backend\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
if errorlevel 1 goto failed
exit /b 0

:failed
echo JARVIS could not start. See README.md for setup and troubleshooting.
pause
exit /b 1
