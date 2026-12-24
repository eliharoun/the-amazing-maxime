#!/bin/sh
# Run the game locally with a working (in-memory) leaderboard. This computer only (127.0.0.1).
# Double-clicking index.html also works, just without the online leaderboard.
cd "$(dirname "$0")" || exit 1
PORT="${PORT:-3000}"
URL="http://127.0.0.1:$PORT"
( sleep 1; open "$URL" 2>/dev/null || xdg-open "$URL" 2>/dev/null ) &
PORT="$PORT" exec node dev-server.mjs
