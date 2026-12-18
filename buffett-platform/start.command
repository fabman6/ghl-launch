#!/bin/bash
# Double-click on Mac (or run ./start.command on Linux) to install, start and open Buffett Desk.
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is not installed. Download the LTS installer from https://nodejs.org, install it, then run this again."
  read -r -p "Press Enter to close."
  exit 1
fi
[ -d node_modules ] || npm install || { read -r -p "Install failed. Press Enter to close."; exit 1; }
URL="http://127.0.0.1:${PORT:-4747}"
( sleep 3; if command -v open >/dev/null 2>&1; then open "$URL"; elif command -v xdg-open >/dev/null 2>&1; then xdg-open "$URL"; fi ) >/dev/null 2>&1 &
echo "Buffett Desk is starting at $URL  (keep this window open; close it to stop)"
exec node server/index.js
