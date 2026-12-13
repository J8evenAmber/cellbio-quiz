@echo off
setlocal
REM Start the quiz on http://localhost:8000 and open it in the browser (Windows).
cd /d "%~dp0"
set "PORT=8000"
if not "%~1"=="" set "PORT=%~1"

REM Pick a Python 3: prefer the py launcher, else a real "python" (the Microsoft
REM Store placeholder fails to run, so the version check rejects it).
set "PY="
py -3 -c "import sys" >nul 2>nul && set "PY=py -3"
if not defined PY (
  python -c "import sys; sys.exit(0 if sys.version_info[0]==3 else 1)" >nul 2>nul && set "PY=python"
)
if not defined PY (
  echo Need Python 3 to run the local server.
  echo Install Python from https://www.python.org/downloads/ and run this again.
  pause
  exit /b 1
)

echo Cell Bio quiz: http://localhost:%PORT%  (close this window to stop)
REM Open the browser after a short delay so the server is already listening.
start "" /min cmd /c "timeout /t 2 >nul & start "" http://localhost:%PORT%"

%PY% server.py %PORT%
if errorlevel 1 (
  echo.
  echo The server stopped with an error ^(see above^).
  pause
)
