"""Two-leg and three-leg anytime TD parlays that clear a lock in.

The bar matches My Bets: this season's touchdown rate, the parlay price,
and a quarter of the edge at least $1 of the bankroll.
"""

from __future__ import annotations

import json
import math
import sys
from concurrent.futures import ThreadPoolExecutor, TimeoutError, as_completed
from itertools import combinations
from typing import Any

from nfl_bets.td_few import _load, _player, _save


def _round(n: float) -> int:
    return int(math.floor(n + 0.5)) if n >= 0 else int(math.ceil(n - 0.5))


def _implied(price: int) -> float:
    return abs(price) / (abs(price) + 100) if price < 0 else 100 / (price + 100)


def _decimal(price: int) -> float:
    return 1 + (price / 100 if price > 0 else 100 / abs(price))


def _parlay_odds(prices: list[int]) -> int:
    dec = 1.0
    for price in prices:
        dec *= _decimal(price)
    if dec <= 1:
        return 0
    return _round((dec - 1) * 100) if dec >= 2 else _round(-100 / (dec - 1))


def _stacked(group: tuple[dict[str, Any], ...]) -> bool:
    for i, one in enumerate(group):
        for two in group[i + 1:]:
            if one.get("match") and one["match"] == two.get("match") and one.get("team") and one["team"] == two.get("team"):
                return True
    return False


def _edge(group: tuple[dict[str, Any], ...], roll: float) -> dict[str, Any] | None:
    if any(row["n"] < 5 for row in group):
        return None
    p = 1.0
    for row in group:
        p *= row["hits"] / row["n"]
    odds = _parlay_odds([int(row["odds"]) for row in group])
    if not odds:
        return None
    b = odds / 100 if odds > 0 else 100 / abs(odds)
    ev = b * p - (1 - p)
    if ev <= 0:
        return None
    quarter = max(0, _round((ev / b) * roll * 0.25))
    bet = min(quarter, int(math.floor(roll)))
    if bet <= 0:
        return None
    return {
        "odds": odds,
        "p": round(p, 4),
        "need": round(_implied(odds), 4),
        "bet": bet,
        "ev": round(ev, 4),
        "legs": [{"name": row["name"], "odds": int(row["odds"]), "hits": int(row["hits"]), "n": int(row["n"]), "match": row.get("match") or "", "kickoff": row.get("kickoff") or ""} for row in group],
    }


def best_locks(players: list[dict[str, Any]], roll: float, limit: int = 3) -> dict[str, list[dict[str, Any]]]:
    ready = [row for row in players if int(row.get("n") or 0) >= 5 and int(row.get("hits") or 0) >= 0 and int(row.get("odds") or 0)]
    ready.sort(key=lambda row: (row["hits"] / row["n"]) - _implied(int(row["odds"])), reverse=True)
    ready = ready[:60]
    out: dict[str, list[dict[str, Any]]] = {"twos": [], "threes": []}
    for size, key in ((2, "twos"), (3, "threes")):
        if len(ready) < size:
            continue
        found = []
        for group in combinations(ready, size):
            if _stacked(group):
                continue
            picked = _edge(group, roll)
            if picked:
                found.append(picked)
        found.sort(key=lambda row: (row["bet"], row["ev"]), reverse=True)
        out[key] = found[:limit]
    return out


def _one(row: dict[str, Any], cache: dict[str, Any]) -> dict[str, Any] | None:
    pack = _player(str(row.get("name") or ""), cache)
    if not pack or pack.get("n") is None:
        return None
    try:
        odds = int(row.get("odds"))
    except (TypeError, ValueError):
        return None
    if not odds:
        return None
    return {"name": str(row.get("name") or ""), "odds": odds, "match": str(row.get("match") or ""), "kickoff": str(row.get("kickoff") or ""), "team": str(pack.get("team") or ""), "hits": int(pack.get("hits") or 0), "n": int(pack.get("n") or 0)}


def lock_board(rows: list[dict[str, Any]], roll: float) -> dict[str, Any]:
    wanted = []
    seen: set[str] = set()
    for row in rows[:80]:
        name = str((row or {}).get("name") or "").strip()
        if not name or name.casefold() in seen:
            continue
        seen.add(name.casefold())
        wanted.append(row)
    cache = _load()
    ready = []
    with ThreadPoolExecutor(max_workers=6) as pool:
        jobs = [pool.submit(_one, row, cache) for row in wanted]
        try:
            for job in as_completed(jobs, timeout=60):
                row = job.result()
                if row:
                    ready.append(row)
        except TimeoutError:
            for job in jobs:
                job.cancel()
    _save(cache)
    book = best_locks(ready, roll)
    book["roll"] = roll
    book["miss"] = not ready and bool(wanted)
    return book


def main() -> None:
    try:
        raw = json.load(sys.stdin)
    except json.JSONDecodeError:
        raw = {}
    rows = raw.get("rows") if isinstance(raw, dict) else []
    try:
        roll = float(raw.get("roll") if isinstance(raw, dict) else 100)
    except (TypeError, ValueError):
        roll = 100
    if not math.isfinite(roll) or roll <= 0 or roll > 1000000:
        roll = 100
    print(json.dumps(lock_board(rows if isinstance(rows, list) else [], roll)))


if __name__ == "__main__":
    main()
