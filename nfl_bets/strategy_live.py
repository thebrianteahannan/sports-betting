"""Tonight's strategy parlays, from the same builders the bets page uses."""

from __future__ import annotations

import json
import sys
from datetime import datetime
from typing import Any
from zoneinfo import ZoneInfo

from nfl_bets.chalk import build_parlays
from nfl_bets.hedge import american_decimal
from nfl_bets.refresh import _parse
from nfl_bets.strategies import build_from, _pools

_ET = ZoneInfo("America/New_York")


def main() -> None:
    games = json.loads(sys.stdin.read() or "[]")
    print(json.dumps({"cards": cards(games if isinstance(games, list) else [])}))


def cards(games: list[dict[str, Any]]) -> list[dict[str, Any]]:
    slate = _tonight(games)
    found: list[dict[str, Any]] = []
    by_id = {str(game.get("id") or ""): game for game in slate}
    for game in slate:
        try:
            built = build_parlays(game)
        except Exception:
            continue
        for key in ("chalk", "four", "plus"):
            _add(found, built.get(key), by_id)
        hits = built.get("hits") or {}
        for group in hits.get("groups") or []:
            if str(group.get("title") or "") == "Four near 80% each":
                _add(found, {"title": group.get("title"), "legs": group.get("legs") or []}, by_id)
    try:
        extra = build_from(_pools(slate))
    except Exception:
        extra = {}
    for name in ("safe2", "win4", "mix21", "low3", "yards3", "alt3"):
        _add(found, extra.get(name), by_id)
    return found


def _tonight(games: list[dict[str, Any]]) -> list[dict[str, Any]]:
    now = datetime.now(_ET)
    picked = []
    for game in games:
        if not str(game.get("sport") or "") or not str(game.get("id") or ""):
            continue
        stamp = _parse(str(game.get("kickoff") or ""))
        if stamp is None or stamp < now or stamp.astimezone(_ET).date() != now.date():
            continue
        picked.append(game)
    picked.sort(key=lambda game: str(game.get("kickoff") or ""))
    return picked


def _add(found: list[dict[str, Any]], card: dict[str, Any] | None, by_id: dict[str, dict[str, Any]]) -> None:
    if not card:
        return
    legs = [_leg(leg, by_id) for leg in card.get("legs") or []]
    legs = [leg for leg in legs if leg and _player(leg)]
    if len(legs) < 2:
        return
    price = _price(legs)
    if price is None:
        return
    name = str(card.get("title") or card.get("strategy") or "").strip()
    if not name or name == "No parlay":
        return
    found.append({"name": name, "american": price, "legs": legs})


def _leg(leg: dict[str, Any], by_id: dict[str, dict[str, Any]]) -> dict[str, Any] | None:
    odds = leg.get("odds")
    if not isinstance(odds, int) or not odds:
        return None
    game = by_id.get(str(leg.get("gameId") or "")) or {}
    label = str(leg.get("label") or "").split(" — ")[0].strip()
    if not label or len(label) < 8 or label.lower() in {"yes", "no", "over", "under"}:
        return None
    return {
        "label": label,
        "odds": odds,
        "market": str(leg.get("market") or ""),
        "match": str(leg.get("match") or game.get("match") or ""),
        "kickoff": str(leg.get("kickoff") or game.get("kickoff") or ""),
        "sport": str(leg.get("sport") or game.get("sport") or ""),
    }


def _player(leg: dict[str, Any]) -> bool:
    text = f"{leg.get('label') or ''} {leg.get('market') or ''}".lower()
    return not any(word in text for word in ("quarter", "period", "inning", "half", "puck line", "run line", "spread", "moneyline"))


def _price(legs: list[dict[str, Any]]) -> int | None:
    decimal = 1.0
    for leg in legs:
        decimal *= american_decimal(leg["odds"])
    if decimal <= 1:
        return None
    return round((decimal - 1) * 100) if decimal >= 2 else round(-100 / (decimal - 1))


if __name__ == "__main__":
    main()
