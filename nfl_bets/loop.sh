#!/bin/sh
# NFL betting desk. Refresh FanDuel, then keep the LAN UI up.
set -eu

INTERVAL="${NFL_BETS_INTERVAL_SECONDS:-600}"
RETRY="${NFL_BETS_RETRY_SECONDS:-30}"
BIND="${NFL_BETS_BIND:-0.0.0.0}"
PORT="${NFL_BETS_PORT:-8793}"
export PYTHONPATH="${PYTHONPATH:-/app}"

echo "[nfl-bets] starting (interval=${INTERVAL}s retry=${RETRY}s ui=${BIND}:${PORT})"

ok=1
pull() {
  if python -m nfl_bets.refresh; then
    ok=1
  else
    echo "[nfl-bets] WARN: refresh failed" >&2
    ok=0
  fi
}

pull

NFL_BETS_BIND="$BIND" NFL_BETS_PORT="$PORT" python -m nfl_bets.server &
UI_PID=$!
sleep 0.4
if ! kill -0 "$UI_PID" 2>/dev/null; then
  echo "[nfl-bets] ERROR: UI failed to stay up" >&2
  exit 1
fi

while true; do
  if [ "$ok" -eq 1 ]; then
    echo "[nfl-bets] sleeping ${INTERVAL}s"
    sleep "$INTERVAL"
  else
    echo "[nfl-bets] last pull missed, retrying in ${RETRY}s"
    sleep "$RETRY"
  fi
  pull
done
