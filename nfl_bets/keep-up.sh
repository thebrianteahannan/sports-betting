#!/bin/zsh
# Bring the price checker back if Docker is up and the container is not running.
# launchd runs the copy in ~/Library/Application Support/nfl-bets-keep.
set -eu

ROOT="/Users/brianhannan/Documents/Sports Betting"
export PATH="/usr/local/bin:/Applications/Docker.app/Contents/Resources/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"
LOG="${HOME}/Library/Logs/nfl-bets-keep.log"

mkdir -p "$(dirname "$LOG")"
cd "$ROOT"

if ! docker info >/dev/null 2>&1; then
  exit 0
fi

state="$(docker inspect -f '{{.State.Status}}' nfl-bets 2>/dev/null || true)"
if [ "$state" = "running" ]; then
  exit 0
fi

echo "$(date '+%Y-%m-%d %H:%M:%S') checker is ${state:-missing}, starting nfl-bets" >> "$LOG"
docker compose up -d nfl-bets >> "$LOG" 2>&1
