#!/bin/sh
# Start the quiz on http://localhost:PORT (default 8000) and open it in the browser.
# Usage: ./start.sh [port]
cd "$(dirname "$0")" || exit 1
PORT="${1:-8000}"
URL="http://localhost:$PORT"

open_browser() {
  sleep 1
  if command -v open >/dev/null 2>&1; then open "$URL"
  elif command -v xdg-open >/dev/null 2>&1; then xdg-open "$URL" >/dev/null 2>&1
  fi
}

echo "Cell Bio quiz: $URL  (press Ctrl+C to stop)"
if command -v python3 >/dev/null 2>&1; then
  open_browser & exec python3 -m http.server "$PORT" --bind 127.0.0.1
elif command -v python >/dev/null 2>&1; then
  open_browser & exec python -m http.server "$PORT" --bind 127.0.0.1
elif command -v npx >/dev/null 2>&1; then
  open_browser & exec npx --yes http-server -p "$PORT" -a 127.0.0.1 -c-1 .
else
  echo "Need Python 3 or Node.js to run a local server."
  echo "Install Python from https://www.python.org/downloads/ and run this again."
  exit 1
fi
