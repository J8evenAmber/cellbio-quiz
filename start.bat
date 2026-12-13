@echo off
REM Start the quiz on http://localhost:8000 and open it in the browser (Windows).
cd /d "%~dp0"
set PORT=8000
if not "%1"=="" set PORT=%1
echo Cell Bio quiz: http://localhost:%PORT%  (close this window to stop)

where py >nul 2>nul && (start "" http://localhost:%PORT% & py -3 -m http.server %PORT% --bind 127.0.0.1 & goto :eof)
where python >nul 2>nul && (start "" http://localhost:%PORT% & python -m http.server %PORT% --bind 127.0.0.1 & goto :eof)
where npx >nul 2>nul && (start "" http://localhost:%PORT% & npx --yes http-server -p %PORT% -a 127.0.0.1 -c-1 . & goto :eof)

echo Need Python 3 or Node.js to run a local server.
echo Install Python from https://www.python.org/downloads/ and run this again.
pause
