"""Publish the desk to Supabase. The Mac writes. The website reads.

All Parlay rows live under a bets/ prefix in the kv table. Older Wizards of
Wiff keys (roster.json, schedule.json, …) are not used; purge-wizards-kv.js
removes them once Supabase is unlocked.
"""

from __future__ import annotations

import hashlib
import json
import os
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from nfl_bets.store import out_dir, read_json, write_json

_KEYS = {
    "board": "bets/board.json",
    "archive": "bets/archive.json",
    "picks": "bets/picks.json",
}
_CARD_KEYS = ("updatedAt", "intervalSeconds", "book", "errors", "chalk", "four", "plus", "hits", "todayBet", "band", "weekThree", "weekFive", "weekSafe", "weekEven", "safe2", "mid3", "win4", "plusLegs", "mix21", "low3", "yards3", "ou4", "alt3", "games4", "early3", "prime3", "weekend4", "td2", "td3", "pay5", "pay10", "pay15", "pay20", "pay25", "pay50", "pra", "sixth")
_REMOTE_ARCHIVE_EVERY = 60 * 60


def configured() -> bool:
    _load_env()
    return bool(_url() and _key())


def publish_beats(body: dict[str, Any]) -> None:
    """The Mac writes the notes. The website reads them from the same table as the board."""
    if not configured() or not isinstance(body, dict):
        return
    breaks = body.get("breaks") or []
    raw = json.dumps(breaks, separators=(",", ":"), default=str)
    digest = hashlib.sha1(raw.encode("utf-8")).hexdigest()
    sent = read_json(out_dir() / "beats-sent.json", {})
    if isinstance(sent, dict) and sent.get("sha") == digest:
        return
    _put("bets/beats.json", {"at": body.get("at") or "", "breaks": breaks})
    write_json(out_dir() / "beats-sent.json", {"sha": digest})


def publish_board(board: dict[str, Any]) -> None:
    """Push the cards and a merged archive. Picks stay where the site saved them."""
    if not configured():
        return
    local = thin_archive(_local_archive())
    remote_rows: list[Any] | None = None
    # Local-first: pull remote archive at most once an hour (each refresh is a
    # new process, so the stamp lives on disk).
    if _remote_archive_due():
        try:
            remote = _get(_KEYS["archive"]) or {}
            remote_rows = remote.get("tickets") if isinstance(remote, dict) else []
            _mark_remote_archive()
        except RuntimeError:
            remote_rows = []
    if remote_rows is not None:
        merged = thin_archive(_merge_archive(local, remote_rows))
        if merged != local:
            write_json(out_dir() / "archive.json", {"tickets": merged})
        if merged != remote_rows:
            _put_archive(merged)
    else:
        merged = local
        _put_archive_if_changed(merged)
    _put(_KEYS["board"], _slim(board))
    _put_ignored_if_changed(read_json(out_dir() / "ignored.json", {"tickets": []}))
    publish_logs()


def _archive_tag(tickets: list[Any]) -> str:
    raw = json.dumps(tickets, separators=(",", ":"), default=str)
    return hashlib.sha1(raw.encode("utf-8")).hexdigest()[:12]


def _put_archive(tickets: list[Any]) -> None:
    tag = _archive_tag(tickets)
    _put(_KEYS["archive"], {"tickets": tickets, "tag": tag})
    write_json(out_dir() / "archive-sent.json", {"tag": tag})


def _put_archive_if_changed(tickets: list[Any]) -> None:
    tag = _archive_tag(tickets)
    sent = read_json(out_dir() / "archive-sent.json", {})
    if isinstance(sent, dict) and sent.get("tag") == tag:
        return
    _put_archive(tickets)


def _put_ignored_if_changed(body: Any) -> None:
    raw = json.dumps(body, sort_keys=True, separators=(",", ":"), default=str)
    digest = hashlib.sha1(raw.encode("utf-8")).hexdigest()
    sent = read_json(out_dir() / "ignored-sent.json", {})
    if isinstance(sent, dict) and sent.get("sha") == digest:
        return
    _put("bets/ignored.json", body)
    write_json(out_dir() / "ignored-sent.json", {"sha": digest})


def _remote_archive_due() -> bool:
    data = read_json(out_dir() / "archive-remote-at.json", {})
    try:
        last = float((data or {}).get("at") or 0)
    except (TypeError, ValueError):
        last = 0
    return time.time() - last >= _REMOTE_ARCHIVE_EVERY


def _mark_remote_archive() -> None:
    write_json(out_dir() / "archive-remote-at.json", {"at": str(time.time())})


def _log_body(pack: dict[str, Any]) -> dict[str, Any]:
    return {"at": pack.get("at"), "team": pack.get("team") or "", "names": pack.get("names") or [], "rows": pack.get("rows") or []}


def _open_logs() -> tuple[dict[str, Any], dict[str, Any]] | None:
    if not configured():
        return None
    cache = read_json(out_dir() / "sway.json", {})
    sent = read_json(out_dir() / "log-sent.json", {})
    if not isinstance(cache, dict) or not isinstance(sent, dict):
        return None
    return cache, sent


def _players_missing_career(cache: dict[str, Any]) -> list[tuple[str, str]]:
    from nfl_bets.sway import _PATH
    missing = []
    for key, pack in cache.items():
        text = str(key)
        if text.endswith("|career") or text.count("|") != 1 or not isinstance(pack, dict) or not pack.get("rows"):
            continue
        sport, _, name = text.partition("|")
        if sport not in _PATH or not name:
            continue
        have = cache.get(f"{sport}|{name}|career")
        if isinstance(have, dict) and have.get("rows"):
            continue
        missing.append((sport, name))
    return missing


def _fill_due(sent: dict[str, Any]) -> bool:
    try:
        last = float(sent.get("filled") or 0)
    except (TypeError, ValueError):
        last = 0
    return datetime.now(timezone.utc).timestamp() - last >= 24 * 3600


def fill_careers() -> int:
    """Build a career log for a player who still does not have one."""
    from nfl_bets.sway import _PATH, _cache, _career
    cache = _cache()
    todo = _players_missing_career(cache)
    if not todo:
        return 0
    print(f"career logs to build: {len(todo)}", flush=True)
    built = 0
    for index, (sport, name) in enumerate(todo, 1):
        try:
            pack = _career(sport, _PATH[sport], name)
        except Exception:
            pack = None
        if isinstance(pack, dict) and pack.get("rows"):
            built += 1
        if index % 25 == 0 or index == len(todo):
            print(f"career logs {index}/{len(todo)}, built {built}", flush=True)
    return built


def publish_logs() -> None:
    """Career logs live on the Mac. The website reads the same rows back."""
    opened = _open_logs()
    if not opened:
        return
    cache, sent = opened
    changed = False
    for sport, name in _players_missing_career(cache):
        pack = cache.get(f"{sport}|{name}")
        if not isinstance(pack, dict) or not pack.get("rows"):
            continue
        key = f"{sport}|{name}"
        stamp = str(pack.get("at") or "")
        if sent.get(key) == stamp:
            continue
        try:
            _put(f"bets/log/{sport}/{name}", _log_body(pack))
        except RuntimeError:
            continue
        sent[key] = stamp
        changed = True
    if _fill_due(sent):
        fill_careers()
        sent["filled"] = str(datetime.now(timezone.utc).timestamp())
        changed = True
    cache = read_json(out_dir() / "sway.json", {})
    if not isinstance(cache, dict):
        cache = {}
    for key, pack in cache.items():
        if not str(key).endswith("|career") or not isinstance(pack, dict) or not pack.get("rows"):
            continue
        stamp = str(pack.get("at") or "")
        if sent.get(key) == stamp:
            continue
        sport, name, _tail = str(key).split("|", 2)
        try:
            _put(f"bets/log/{sport}/{name}", _log_body(pack))
        except RuntimeError:
            continue
        sent[key] = stamp
        changed = True
    if changed:
        write_json(out_dir() / "log-sent.json", sent)


def thin_archive(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Settled parlays, saved ones, and the newest open copy of each bet still ahead."""
    now = datetime.now(timezone.utc)
    newest: dict[Any, str] = {}
    for row in rows:
        if str(row.get("result") or "open") != "open":
            continue
        stamp = str(row.get("lastSeenAt") or row.get("offeredAt") or "")
        if stamp > newest.get(row.get("card"), ""):
            newest[row.get("card")] = stamp
    kept: list[dict[str, Any]] = []
    seen: set[tuple] = set()
    for row in rows:
        if str(row.get("result") or "open") != "open" or row.get("good") or row.get("stars"):
            kept.append(row)
            continue
        kicks = []
        for iso in [row.get("kickoff"), *[leg.get("kickoff") for leg in row.get("legs") or [] if isinstance(leg, dict)]]:
            if not iso:
                continue
            try:
                kicks.append(datetime.fromisoformat(str(iso).replace("Z", "+00:00")))
            except ValueError:
                continue
        if kicks and all(stamp <= now for stamp in kicks):
            continue
        if str(row.get("lastSeenAt") or row.get("offeredAt") or "") != newest.get(row.get("card"), ""):
            continue
        key = (row.get("card"), tuple(str(leg.get("label") or "") for leg in row.get("legs") or []))
        if key in seen:
            continue
        seen.add(key)
        kept.append(row)
    return [_lean(row) for row in kept]


def _lean(row: dict[str, Any]) -> dict[str, Any]:
    for key in ("game", "gameId", "espnId", "sport", "why", "how", "live", "stars", "good"):
        if not row.get(key):
            row.pop(key, None)
    if row.get("lastSeenAt") == row.get("offeredAt"):
        row.pop("lastSeenAt", None)
    for leg in row.get("legs") or []:
        if not isinstance(leg, dict):
            continue
        if leg.get("note") == "Waiting on the box score.":
            leg.pop("note", None)
        if not leg.get("espnId"):
            leg.pop("espnId", None)
        if leg.get("have") is None:
            leg.pop("have", None)
    return row


def _slim(board: dict[str, Any]) -> dict[str, Any]:
    data = {}
    for key in _CARD_KEYS:
        card = board.get(key)
        if isinstance(card, dict) and card.get("offers"):
            card = {field: value for field, value in card.items() if field != "offers"}
        data[key] = card
    data["games"] = _games(board)
    beats = read_json(out_dir() / "beats.json", {})
    if isinstance(beats, dict) and isinstance(beats.get("breaks"), list) and beats["breaks"]:
        data["breaks"] = beats["breaks"]
    return data


def _games(board: dict[str, Any]) -> list[dict[str, str]]:
    rows = []
    for game in board.get("games") or []:
        if not isinstance(game, dict) or not game.get("id"):
            continue
        rows.append({
            "id": str(game.get("id")),
            "sport": str(game.get("sport") or ""),
            "match": str(game.get("match") or ""),
            "kickoff": str(game.get("kickoff") or ""),
            **{key: game[key] for key in ("awayName", "homeName", "spread", "total") if game.get(key)},
        })
    return rows


def _local_archive() -> list[dict[str, Any]]:
    data = read_json(out_dir() / "archive.json", {"tickets": []})
    rows = data.get("tickets") if isinstance(data, dict) else []
    return [row for row in rows or [] if isinstance(row, dict)]


def _merge_archive(local: list[dict[str, Any]], remote: list[Any]) -> list[dict[str, Any]]:
    prior = {str(row.get("id")): row for row in remote if isinstance(row, dict) and row.get("id")}
    merged: list[dict[str, Any]] = []
    for row in local:
        other = prior.get(str(row.get("id")))
        if not other:
            merged.append(row)
            continue
        kept = dict(row)
        remote_at = str(other.get("goodAt") or "")
        local_at = str(kept.get("goodAt") or "")
        if other.get("stars") is not None and remote_at >= local_at:
            kept["stars"] = int(other.get("stars") or 0)
            kept["good"] = kept["stars"] > 0
            if remote_at:
                kept["goodAt"] = remote_at
        elif other.get("good") and kept.get("stars") is None:
            kept["good"] = True
            if other.get("goodAt"):
                kept["goodAt"] = other.get("goodAt")
        local_result = str(kept.get("result") or "open")
        remote_result = str(other.get("result") or "open")
        if local_result == "open" and remote_result in {"won", "lost", "push"}:
            kept["result"] = remote_result
            kept["how"] = other.get("how") or kept.get("how")
            kept["settledAt"] = other.get("settledAt") or kept.get("settledAt")
        merged.append(kept)
    return merged


def _load_env() -> None:
    if os.environ.get("SUPABASE_URL") and os.environ.get("SUPABASE_SERVICE_ROLE_KEY"):
        return
    path = Path(__file__).resolve().parents[1] / ".env"
    if not path.is_file():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        cut = line.strip()
        if not cut or cut.startswith("#") or "=" not in cut:
            continue
        name, raw = cut.split("=", 1)
        if name and not os.environ.get(name):
            os.environ[name] = raw.strip().strip('"').strip("'")


def _url() -> str:
    return os.environ.get("SUPABASE_URL", "").strip().rstrip("/")


def _key() -> str:
    return os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()


def _get(key: str) -> Any:
    rows = _request(f"kv?k=eq.{_quote(key)}&select=v", "GET")
    if isinstance(rows, list) and rows and isinstance(rows[0], dict):
        return rows[0].get("v")
    return None


def _monitor_key(job_id: str) -> str:
    return f"bets/monitor/mac-nfl-bets/{job_id}"


def _monitor_prior(job_id: str) -> dict[str, Any]:
    try:
        got = _get(_monitor_key(job_id))
    except RuntimeError:
        return {}
    return got if isinstance(got, dict) else {}


def report_begin(job_id: str) -> None:
    """The pull just started. The Data tab counts from here."""
    if not configured():
        return
    prior = _monitor_prior(job_id)
    now = int(time.time() * 1000)
    try:
        _put(_monitor_key(job_id), {
            "id": job_id,
            "place": "mac-nfl-bets",
            "at": now,
            "ok": True,
            "run": True,
            "startedAt": now,
            "usualMs": int(prior.get("usualMs") or 0),
            "note": "",
        })
    except RuntimeError:
        return


def report(job_id: str, ok: bool, note: str) -> None:
    """One line from this Mac checker, for the admin Data tab on either site."""
    if not configured():
        return
    prior = _monitor_prior(job_id)
    now = int(time.time() * 1000)
    started = int(prior.get("startedAt") or 0) if prior.get("run") else 0
    took = now - started if started and now > started else 0
    usual = int(prior.get("usualMs") or 0)
    if 80 < took < 30 * 60 * 1000:
        usual = round(usual * 0.7 + took * 0.3) if usual else took
    try:
        _put(_monitor_key(job_id), {
            "id": job_id,
            "place": "mac-nfl-bets",
            "at": now,
            "ok": bool(ok),
            "run": False,
            "startedAt": started or now,
            "finishedAt": now,
            "tookMs": took,
            "usualMs": usual,
            "note": str(note or "")[:180],
        })
    except RuntimeError:
        return


def _put(key: str, value: Any) -> None:
    _request(
        "kv",
        "POST",
        body={"k": key, "v": value},
        prefer="resolution=merge-duplicates,return=minimal",
    )


def _quote(value: str) -> str:
    return value.replace("/", "%2F")


def _request(path: str, method: str, body: Any = None, prefer: str = "return=representation") -> Any:
    payload = None if body is None else json.dumps(body).encode("utf-8")
    request = Request(
        f"{_url()}/rest/v1/{path}",
        data=payload,
        method=method,
        headers={
            "apikey": _key(),
            "Authorization": f"Bearer {_key()}",
            "Content-Type": "application/json",
            "Prefer": prefer,
        },
    )
    try:
        with urlopen(request, timeout=30) as response:
            text = response.read().decode("utf-8")
    except HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")[:180]
        raise RuntimeError(f"Supabase {exc.code}") from RuntimeError(detail)
    except URLError as exc:
        raise RuntimeError("Supabase did not answer") from exc
    return json.loads(text) if text else None
