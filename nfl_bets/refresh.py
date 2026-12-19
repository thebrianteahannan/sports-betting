"""Build the NFL board from FanDuel prices plus ESPN context."""

from __future__ import annotations

import os
import threading
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo
from typing import Any

from nfl_bets.chalk import build_parlays
from nfl_bets.cross_four import build_cross_four
from nfl_bets.band import build_band
from nfl_bets.week_bet import build_week
from nfl_bets.espn_context import fetch_context
from nfl_bets.fanduel import _GOLF_ON, fetch_board
from nfl_bets.indicators import build_flags, score_flags
from nfl_bets.store import load_bank, load_board, now_iso, public_bank, record_quote, save_board
from nfl_bets.teams import nick

_LOCK = threading.Lock()

_SOURCES = [
    {
        "id": "fanduel",
        "label": "FanDuel",
        "detail": "Spread, total, and moneyline from every FanDuel sport that is up.",
    },
    {
        "id": "history",
        "label": "Line history",
        "detail": (
            "Each refresh stores FanDuel's number, the same idea as the fantasy "
            "Vegas total tracker. Open is the first price this desk saw."
        ),
    },
    {
        "id": "espn-news",
        "label": "ESPN news",
        "detail": (
            "NFL headlines from the same ESPN host the fantasy desks use, "
            "to see whether a story landed and the FanDuel number did not."
        ),
    },
    {
        "id": "espn-dive",
        "label": "Deep dive",
        "detail": (
            "Opening a game pulls that game's ESPN injury report and matchup "
            "predictor. The predictor is a public model, not a second book."
        ),
    },
]


def _board_report(ok: bool, note: str) -> None:
    try:
        from nfl_bets.cloud import report

        report("board", ok, note)
    except Exception:  # noqa: BLE001
        return


def _board_begin() -> None:
    try:
        from nfl_bets.cloud import report_begin

        report_begin("board")
    except Exception:  # noqa: BLE001
        return


def run() -> dict[str, Any]:
    with _LOCK:
        _board_begin()
        try:
            payload = _run()
        except Exception as exc:
            _board_report(False, str(exc))
            raise
        errors = payload.get("errors") or []
        games = len(payload.get("games") or [])
        note = f"{games} games. {errors[0]}" if errors else f"{games} games."
        _board_report(not errors, note)
        return payload


def _run() -> dict[str, Any]:
    errors: list[str] = []
    host = ""
    try:
        raw_games, host = fetch_board()
    except Exception as exc:  # noqa: BLE001
        errors.append(f"FanDuel: {exc}")
        raw_games = []
    try:
        context = fetch_context()
    except Exception as exc:  # noqa: BLE001
        context = {"index": {}, "articles": [], "week": 0, "year": 0, "error": str(exc)}
    if context.get("error"):
        errors.append(f"ESPN: {context['error']}")

    index = context.get("index") or {}
    articles = list(context.get("articles") or [])
    now = datetime.now(timezone.utc)
    games = [
        _decorate(raw, index, articles)
        for raw in raw_games
        if (str(raw.get("sport") or "") == "PGA" and _GOLF_ON) or _still_bettable(str(raw.get("kickoff") or ""), now)
    ]
    games.sort(key=lambda game: (-int(game.get("lookScore") or 0), game.get("kickoff") or ""))
    weeks = sorted({
        int(game["week"])
        for game in games
        if str(game.get("sport") or "NFL") == "NFL" and game.get("week")
    })
    lab = games if os.environ.get("NFL_BETS_EXPERIMENTAL") == "1" else []
    parlays = _parlays(lab, errors)
    try:
        cross = build_cross_four(lab)
        if cross:
            parlays["four"] = cross
    except Exception as exc:  # noqa: BLE001
        errors.append(f"Cross parlay: {exc}")
    payload = {
        "updatedAt": now_iso(),
        "intervalSeconds": int(os.environ.get("NFL_BETS_INTERVAL_SECONDS") or 600),
        "book": "FanDuel",
        "season": context.get("year"),
        "espnWeek": context.get("week"),
        "currentWeek": _current_week(games, now),
        "weeks": weeks,
        "host": host,
        "errors": errors,
        "sources": _source_rows(host, errors),
        "games": games,
        "lookCount": sum(1 for game in games if int(game.get("lookScore") or 0) > 0),
        "articles": articles,
        "bank": public_bank(load_bank()),
        "chalk": parlays["chalk"],
        "four": parlays["four"],
        "plus": parlays["plus"],
        "hits": parlays["hits"],
        "todayBet": _today_bet(lab, now, errors),
    }
    try:
        payload["weekThree"], payload["weekFive"], payload["weekSafe"], payload["weekEven"] = build_week(lab)
    except Exception as exc:  # noqa: BLE001
        errors.append(f"Week: {exc}")
        payload["errors"] = errors
    try:
        prior_band = load_board().get("band")
        shown = list(prior_band.get("freshMarks") or []) if isinstance(prior_band, dict) else []
        payload["band"] = build_band(lab, now, shown)
    except Exception as exc:  # noqa: BLE001
        errors.append(f"Band: {exc}")
        payload["errors"] = errors
    for key in ("chalk", "four", "plus", "hits", "todayBet", "band"):
        card = payload.get(key)
        if isinstance(card, dict):
            card["pulledAt"] = payload["updatedAt"]
    try:
        from nfl_bets.sway import annotate_board

        annotate_board(payload)
    except Exception as exc:  # noqa: BLE001
        errors.append(f"Sway: {exc}")
        payload["errors"] = errors
    try:
        from nfl_bets.strategies import build_new

        payload.update(build_new(lab))
    except Exception as exc:  # noqa: BLE001
        errors.append(f"Strategies: {exc}")
        payload["errors"] = errors
    try:
        from nfl_bets.edge import mark_board

        mark_board(payload)
    except Exception as exc:  # noqa: BLE001
        errors.append(f"Edge: {exc}")
        payload["errors"] = errors
    try:
        from nfl_bets.archive import record_offers

        record_offers(payload)
    except Exception as exc:  # noqa: BLE001
        errors.append(f"Archive: {exc}")
        payload["errors"] = errors
    save_board(payload)
    try:
        from nfl_bets.cloud import publish_board

        publish_board(payload)
    except Exception as exc:  # noqa: BLE001
        errors.append(f"Supabase: {exc}")
        payload["errors"] = errors
    try:
        from nfl_bets.beats import refresh as beat_refresh

        beat_refresh(games)
    except Exception as exc:  # noqa: BLE001
        errors.append(f"Beats: {exc}")
        payload["errors"] = errors
    return payload


def _parlays(games: list[dict[str, Any]], errors: list[str]) -> dict[str, Any]:
    blank = {"title": "No parlay", "goal": "", "copy": "No game on the board yet.", "legs": []}
    upcoming = [
        game for game in games
        if game.get("kickoff") and game.get("sport")
    ]
    if not upcoming:
        return {"chalk": blank, "four": blank, "plus": blank, "hits": blank}
    soonest = min(upcoming, key=lambda game: str(game.get("kickoff") or ""))
    try:
        return build_parlays(soonest)
    except Exception as exc:  # noqa: BLE001
        errors.append(f"Parlay: {exc}")
        missed = {"title": "No parlay", "goal": "", "copy": "FanDuel's prop board did not load.", "legs": []}
        return {"chalk": missed, "four": missed, "plus": missed, "hits": missed}


_ET = ZoneInfo("America/New_York")


def _today_bet(games: list[dict[str, Any]], now: datetime, errors: list[str]) -> dict[str, Any]:
    slate = _today_games(games, now)
    offers: list[dict[str, Any]] = []
    for game in slate:
        try:
            cards = build_parlays(game)
        except Exception as exc:  # noqa: BLE001
            errors.append(f"Today: {exc}")
            continue
        title = _place(game)
        for card in cards.values():
            for offer in _offers(card):
                if title:
                    offer["game"] = title
                offers.append(offer)
    if slate:
        try:
            cross = build_cross_four(slate)
        except Exception as exc:  # noqa: BLE001
            errors.append(f"Today parlay: {exc}")
            cross = None
        if cross:
            offers.extend(_offers(cross))
    ranked = sorted(offers, key=lambda offer: (-float(offer.get("impliedPct") or -1), 0 if offer.get("live") else 1))
    kept, seen = [], set()
    for offer in ranked:
        mark = tuple(str(leg.get("label") or "") for leg in offer.get("legs") or [])
        if not mark or mark in seen:
            continue
        seen.add(mark)
        kept.append(offer)
    best = kept[0] if kept else None
    if not best:
        return {
            "title": "Most likely to cash today",
            "goal": "The ticket that should hit most often today.",
            "copy": "Nothing left to bet on today's slate.",
            "legs": [],
        }
    return {
        "title": "Most likely to cash today",
        "strategy": best.get("strategy") or "",
        "game": best.get("game") or "",
        "goal": "The ticket that should hit most often today.",
        "american": best.get("american"),
        "impliedPct": best.get("impliedPct"),
        "stake": 5,
        "profit": best.get("profit"),
        "live": bool(best.get("live")),
        "kickoff": str(best.get("kickoff") or ""),
        "note": best.get("note") or "",
        "copy": "",
        "legs": best.get("legs") or [],
        "offers": [{"title": str(item.get("american") if item.get("american") is not None else ""), "price": item.get("american"), "impliedPct": item.get("impliedPct"), "legs": item.get("legs") or []} for item in kept],
    }


def _place(game: dict[str, Any]) -> str:
    match = str(game.get("match") or "")
    if " @ " in match:
        away, home = match.split(" @ ", 1)
        return f"{away.strip()} at {home.strip()}"
    return ""


def _today_games(games: list[dict[str, Any]], now: datetime) -> list[dict[str, Any]]:
    today = now.astimezone(_ET).date()
    grouped: dict[str, list[tuple[datetime, dict[str, Any]]]] = {}
    for game in games:
        sport = str(game.get("sport") or "")
        if not sport:
            continue
        stamp = _parse(str(game.get("kickoff") or ""))
        if stamp is None or stamp.astimezone(_ET).date() != today:
            continue
        if stamp < now:
            continue
        grouped.setdefault(sport, []).append((stamp, game))
    picked: list[dict[str, Any]] = []
    for rows in grouped.values():
        rows.sort(key=lambda item: (item[0] < now, item[0] if item[0] >= now else -item[0].timestamp()))
        picked.extend(game for _, game in rows[:2])
    picked.sort(key=lambda game: str(game.get("kickoff") or ""))
    return picked


def _offers(card: dict[str, Any]) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    chance = card.get("impliedPct")
    if card.get("legs") and isinstance(chance, (int, float)):
        rows.append({
            "strategy": str(card.get("strategy") or card.get("title") or ""),
            "game": card.get("game") or "",
            "impliedPct": float(chance),
            "american": card.get("american"),
            "profit": card.get("profit"),
            "note": card.get("note") or "",
            "live": bool(card.get("live")),
            "kickoff": str(card.get("kickoff") or ""),
            "legs": card.get("legs") or [],
        })
    for group in card.get("groups") or []:
        if not isinstance(group, dict) or not group.get("legs"):
            continue
        pct = _pct_value(group.get("pct"))
        if pct is None:
            continue
        price = _american_price(group.get("price"))
        rows.append({
            "strategy": str(group.get("title") or ""),
            "game": card.get("game") or "",
            "impliedPct": pct,
            "american": price,
            "profit": _win(price),
            "note": card.get("note") or "",
            "live": bool(card.get("live")),
            "kickoff": str(card.get("kickoff") or ""),
            "legs": group.get("legs") or [],
        })
    return rows


def _pct_value(raw: Any) -> float | None:
    if isinstance(raw, (int, float)):
        return float(raw)
    text = str(raw or "").replace("%", "").strip()
    try:
        return float(text)
    except ValueError:
        return None


def _american_price(raw: Any) -> int | None:
    text = str(raw or "").replace("+", "").strip()
    try:
        return int(text)
    except ValueError:
        return None


def _win(price: int | None) -> float | None:
    if not price:
        return None
    decimal = 1 + (price / 100 if price > 0 else 100 / abs(price))
    return round(5 * (decimal - 1), 2)


def _decorate(
    raw: dict[str, Any],
    index: dict[str, Any],
    articles: list[dict[str, Any]],
) -> dict[str, Any]:
    meta = index.get(f"{raw['away']}@{raw['home']}") or {}
    hist = record_quote(str(raw["id"]), _quote(raw))
    snaps = hist["snaps"]
    opened = hist["open"]
    flags = build_flags(raw, snaps, articles)
    return {
        "id": raw["id"],
        "week": meta.get("week") or 0,
        "espnId": meta.get("espnId") or "",
        "away": raw["away"],
        "home": raw["home"],
        "awayName": raw["awayName"],
        "homeName": raw["homeName"],
        "sport": raw.get("sport") or "NFL",
        "match": raw.get("match") or "",
        "awayNick": nick(raw["away"]) if (raw.get("sport") or "NFL") == "NFL" else raw["away"],
        "homeNick": nick(raw["home"]) if (raw.get("sport") or "NFL") == "NFL" else raw["home"],
        "kickoff": raw["kickoff"],
        "spread": raw.get("spread"),
        "moneyline": raw.get("moneyline"),
        "total": raw.get("total"),
        "spreadLabel": raw.get("spreadLabel") or "Spread",
        "moneyLabel": raw.get("moneyLabel") or "Moneyline",
        "totalLabel": raw.get("totalLabel") or "Total",
        "props": list(raw.get("props") or []),
        "live": bool(raw.get("live")),
        "open": {
            "spreadAway": opened.get("spreadAway"),
            "total": opened.get("total"),
            "mlAway": opened.get("mlAway"),
            "mlHome": opened.get("mlHome"),
            "ts": opened.get("ts"),
        },
        "snapCount": len(snaps),
        "flags": flags,
        "lookScore": score_flags(flags),
    }


def _quote(raw: dict[str, Any]) -> dict[str, Any]:
    spread = raw.get("spread") or {}
    total = raw.get("total") or {}
    money = raw.get("moneyline") or {}
    return {
        "spreadAway": spread.get("awayLine"),
        "spreadHome": spread.get("homeLine"),
        "spreadAwayOdds": spread.get("awayOdds"),
        "spreadHomeOdds": spread.get("homeOdds"),
        "total": total.get("line"),
        "overOdds": total.get("overOdds"),
        "underOdds": total.get("underOdds"),
        "mlAway": money.get("awayOdds"),
        "mlHome": money.get("homeOdds"),
    }


def _still_bettable(kickoff: str, now: datetime) -> bool:
    stamp = _parse(kickoff)
    if stamp is None:
        return True
    return stamp > now


def _current_week(games: list[dict[str, Any]], now: datetime) -> int:
    future = []
    for game in games:
        stamp = _parse(str(game.get("kickoff") or ""))
        week = int(game.get("week") or 0)
        if week and stamp and stamp >= now:
            future.append(week)
    if future:
        return min(future)
    weeks = [int(game.get("week") or 0) for game in games if game.get("week")]
    return min(weeks) if weeks else 0


def _parse(raw: str) -> datetime | None:
    if not raw:
        return None
    try:
        stamp = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        return None
    if stamp.tzinfo is None:
        stamp = stamp.replace(tzinfo=timezone.utc)
    return stamp


def _source_rows(host: str, errors: list[str]) -> list[dict[str, str]]:
    rows = []
    for source in _SOURCES:
        row = dict(source)
        if source["id"] == "fanduel":
            row["detail"] = (
                f"Spread, total, and moneyline from FanDuel ({host or 'sportsbook'}). "
                "Every sport FanDuel has up. No other sportsbook is loaded."
            )
        row["ok"] = "no" if source["id"] == "fanduel" and any(
            err.startswith("FanDuel") for err in errors
        ) else "yes"
        rows.append(row)
    return rows


def public_payload(board: dict[str, Any] | None = None) -> dict[str, Any]:
    """Board for the browser. Headlines stay on disk for the deep dive."""
    from nfl_bets.store import load_board

    from nfl_bets.plan import build_plan

    data = dict(board or load_board())
    data.pop("articles", None)
    if not data.get("intervalSeconds"):
        data["intervalSeconds"] = int(os.environ.get("NFL_BETS_INTERVAL_SECONDS") or 600)
    bank = public_bank()
    data["bank"] = bank
    data["plan"] = build_plan(
        list(data.get("games") or []),
        bank,
        current_week=data.get("currentWeek"),
    )
    from nfl_bets.picks import list_picks
    from nfl_bets.archive import grade_open
    from nfl_bets.store import out_dir, read_json

    data["picks"] = list_picks()
    try:
        saved = read_json(out_dir() / "archive.json", {"tickets": []})
        rows = saved.get("tickets") if isinstance(saved, dict) else []
        data["archive"] = sorted(
            [row for row in rows or [] if isinstance(row, dict)],
            key=lambda row: str(row.get("offeredAt") or ""),
            reverse=True,
        )
    except Exception:  # noqa: BLE001
        data["archive"] = []
    if not getattr(public_payload, "grading", False):
        def _grade() -> None:
            try:
                grade_open()
            finally:
                public_payload.grading = False
        public_payload.grading = True
        threading.Thread(target=_grade, daemon=True).start()
    return data


if __name__ == "__main__":
    result = run()
    errors = [str(item) for item in (result.get("errors") or [])]
    games = len(result.get("games") or [])
    print(
        f"games={games} "
        f"looks={result.get('lookCount')} errors={result.get('errors')}"
    )
    missed = games == 0 or any(item.startswith("FanDuel:") or item.startswith("Beats:") for item in errors)
    if missed:
        raise SystemExit(1)
