"""Beat headlines for the clubs on today's and tomorrow's board."""

from __future__ import annotations

import json
import re
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from xml.etree import ElementTree as ET
from zoneinfo import ZoneInfo

from nfl_bets.beat_names import BEATS, NATIONAL, club_nick, voice_for
from nfl_bets.store import out_dir, read_json, write_json
from nfl_bets.teams import from_full_name

_ET = ZoneInfo("America/New_York")
_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36"
_SPORTS = {"NFL", "NBA", "NHL"}
_FRESH = timedelta(hours=36)
_SKIP = timedelta(seconds=480)
_STATUS = (
    (re.compile(r"\b(ruled out|will not play|won't play|will not suit|not expected to play|scratched|out tonight|out for the|is out|listed out|remains out)\b", re.I), "out"),
    (re.compile(r"\bdoubtful\b", re.I), "doubtful"),
    (re.compile(r"\bquestionable\b", re.I), "questionable"),
    (re.compile(r"\b(limited|minutes restriction|minutes limit)\b", re.I), "limited"),
    (re.compile(r"\b(will play|expected to play|is active|cleared to play|will return|available tonight|is available)\b", re.I), "returning"),
)
_NAME = re.compile(r"\b([A-Z][A-Za-z]+(?:\s+[A-Z][A-Za-z]+){1,2})\b")
_OWNED = re.compile(r"\b([A-Z][A-Za-z]+)'s?\s+([A-Z][A-Za-z]+(?:\s+[A-Z][A-Za-z]+){0,2})")
_NOT_PLAYER = {
    "Google News", "The Athletic", "New York", "Los Angeles", "San Francisco", "Golden State",
    "Oklahoma City", "New Orleans", "Tampa Bay", "Kansas City", "Las Vegas", "Green Bay",
    "New England", "San Antonio", "New Jersey", "St Louis", "St. Louis",
}


def refresh(games: list[dict]) -> None:
    path = out_dir() / "beats.json"
    if path.is_file() and time.time() - path.stat().st_mtime < _SKIP.total_seconds():
        _share(path)
        return
    clubs = _clubs(games)
    if not clubs:
        return
    found: list[dict] = []
    ok = False
    jobs = []
    for club in clubs:
        for query in _queries(club):
            jobs.append(("rss", query, club))
        jobs.append(("espn", club["nick"], club))
    with ThreadPoolExecutor(max_workers=6) as pool:
        futs = [pool.submit(_job, kind, query, club) for kind, query, club in jobs]
        for fut in as_completed(futs):
            try:
                rows, hit = fut.result()
            except Exception:
                continue
            ok = ok or hit
            found.extend(rows)
    if not ok:
        return
    prior = read_json(path, {}).get("breaks") or []
    kept = _dedupe([*_breaks(found), *[row for row in prior if _fresh(row)]])
    write_json(path, {"at": datetime.now(timezone.utc).isoformat(), "breaks": kept[:80]})
    _share(path)


def _share(path) -> None:
    try:
        from nfl_bets.cloud import publish_beats

        body = read_json(path, {})
        if isinstance(body, dict) and body.get("breaks"):
            publish_beats(body)
    except Exception:
        return


def _job(kind: str, query: str, club: dict) -> tuple[list[dict], bool]:
    if kind == "espn":
        return _espn(club), True
    return _rss(query, club)


def _clubs(games: list[dict]) -> list[dict]:
    today = datetime.now(_ET).date()
    tomorrow = today + timedelta(days=1)
    found: dict[tuple[str, str], dict] = {}
    for game in games or []:
        sport = str(game.get("sport") or "").upper()
        if sport not in _SPORTS or _day(game.get("kickoff")) not in {today, tomorrow}:
            continue
        for side in ("awayName", "homeName"):
            team = str(game.get(side) or "").strip()
            if not team:
                continue
            row = found.setdefault((sport, team), {
                "sport": sport,
                "team": team,
                "nick": club_nick(team),
                "key": _beat_key(sport, team),
                "matches": [],
            })
            match = str(game.get("match") or "").strip()
            if match and match not in row["matches"]:
                row["matches"].append(match)
    return list(found.values())


def _beat_key(sport: str, team: str) -> str:
    if sport == "NFL":
        hit = from_full_name(team)
        return hit[0] if hit else ""
    return club_nick(team)


def _queries(club: dict) -> list[str]:
    status = '("ruled out" OR questionable OR doubtful OR scratched OR "will not play" OR limited OR "will play" OR "expected to play")'
    names = list(NATIONAL.get(club["sport"], ())[:4])
    names.extend(BEATS.get(club["sport"], {}).get(club["key"], ())[:3])
    nick = club["nick"]
    out = []
    for start in range(0, len(names), 4):
        chunk = names[start:start + 4]
        if not chunk or not nick:
            continue
        who = " OR ".join(f'"{name}"' for name in chunk)
        out.append(f"({who}) \"{nick}\" {status} when:2d")
    return out


def _rss(query: str, club: dict) -> tuple[list[dict], bool]:
    url = "https://news.google.com/rss/search?q=" + urllib.parse.quote(query) + "&hl=en-US&gl=US&ceid=US:en"
    try:
        xml = _text(url, 12)
        root = ET.fromstring(xml)
    except Exception:
        return [], False
    rows = []
    for item in root.findall(".//item"):
        title = (item.findtext("title") or "").strip()
        source = (item.findtext("source") or "").strip()
        if source and title.endswith(" - " + source):
            title = title[: -(len(source) + 3)].strip()
        rows.append({
            "title": title[:240],
            "source": source[:80] or "Google News",
            "url": (item.findtext("link") or "").strip(),
            "published": _stamp(item.findtext("pubDate") or ""),
            "club": club,
        })
        if len(rows) >= 8:
            break
    return rows, True


def _espn(club: dict) -> list[dict]:
    url = (
        "https://site.web.api.espn.com/apis/common/v3/search?region=us&lang=en&query="
        + urllib.parse.quote(f"{club['nick']} injury")
        + "&limit=5&type=article"
    )
    try:
        data = json.loads(_text(url, 12))
    except Exception:
        return []
    rows = []
    stack = [data]
    steps = 0
    while stack and len(rows) < 5 and steps < 400:
        steps += 1
        cur = stack.pop()
        if isinstance(cur, dict):
            title = str(cur.get("displayName") or cur.get("headline") or cur.get("title") or "").strip()
            link = ""
            for key in ("link", "web", "href", "url"):
                raw = cur.get(key)
                if isinstance(raw, str) and raw.startswith("http"):
                    link = raw
                    break
                if isinstance(raw, dict):
                    href = str(raw.get("href") or "").strip()
                    if href.startswith("http"):
                        link = href
                        break
            published = ""
            for key in ("published", "publishedAt", "lastModified", "date"):
                raw = cur.get(key)
                if isinstance(raw, str) and "T" in raw:
                    published = raw
                    break
            if title and published:
                rows.append({"title": title[:240], "source": "ESPN", "url": link, "published": published, "club": club})
            stack.extend(cur.values())
        elif isinstance(cur, list):
            stack.extend(cur)
    return rows


def _breaks(hits: list[dict]) -> list[dict]:
    out = []
    for hit in hits:
        title = str(hit.get("title") or "").strip()
        status = _status(title)
        player = _player(title, status)
        published = str(hit.get("published") or "")
        club = hit.get("club") or {}
        if not status or not player or not published or not _fresh({"published": published}):
            continue
        if _other_club(title, player, str(club.get("nick") or "")):
            continue
        voice = voice_for(f"{title} {hit.get('source') or ''}")
        for match in club.get("matches") or []:
            out.append({
                "player": player,
                "team": club.get("team") or "",
                "nick": club.get("nick") or "",
                "match": match,
                "sport": club.get("sport") or "",
                "status": status,
                "source": hit.get("source") or "",
                "voice": voice,
                "title": title,
                "url": hit.get("url") or "",
                "published": published,
            })
    return out


def _status(title: str) -> str:
    for pat, name in _STATUS:
        if pat.search(title or ""):
            return name
    return ""


def _other_club(title: str, player: str, nick: str) -> bool:
    owned = _OWNED.search(title or "")
    if not owned:
        return False
    who = owned.group(2).casefold()
    named = (player or "").casefold()
    if who not in named and named not in who:
        return False
    return owned.group(1).casefold() != (nick or "").casefold()


def _player(title: str, status: str) -> str:
    if not title or not status:
        return ""
    cut = title
    for pat, _name in _STATUS:
        found = pat.search(title)
        if found:
            cut = title[:found.start()]
            break
    names = [hit for hit in _NAME.findall(cut) if hit not in _NOT_PLAYER and not hit.endswith("'s")]
    if not names:
        names = [hit for hit in _NAME.findall(title) if hit not in _NOT_PLAYER]
    return names[-1] if names else ""


def _fresh(row: dict) -> bool:
    stamp = _parse(str(row.get("published") or ""))
    if stamp is None:
        return False
    return datetime.now(timezone.utc) - stamp <= _FRESH


def _dedupe(rows: list[dict]) -> list[dict]:
    best: dict[str, dict] = {}
    for row in rows:
        key = "|".join([
            str(row.get("player") or "").casefold(),
            str(row.get("status") or ""),
            str(row.get("match") or "").casefold(),
        ])
        if not key.strip("|"):
            continue
        have = best.get(key)
        if have is None or str(row.get("published") or "") > str(have.get("published") or ""):
            best[key] = row
    return sorted(best.values(), key=lambda row: str(row.get("published") or ""), reverse=True)


def _day(raw) -> datetime.date | None:
    stamp = _parse(str(raw or ""))
    if stamp is None:
        return None
    return stamp.astimezone(_ET).date()


def _parse(raw: str) -> datetime | None:
    text = (raw or "").strip()
    if not text:
        return None
    try:
        stamp = datetime.fromisoformat(text.replace("Z", "+00:00"))
    except ValueError:
        return None
    if stamp.tzinfo is None:
        stamp = stamp.replace(tzinfo=timezone.utc)
    return stamp


def _stamp(raw: str) -> str:
    text = (raw or "").strip()
    if not text:
        return ""
    try:
        stamp = parsedate_to_datetime(text)
    except (TypeError, ValueError, IndexError):
        return ""
    if stamp.tzinfo is None:
        stamp = stamp.replace(tzinfo=timezone.utc)
    return stamp.astimezone(timezone.utc).isoformat()


def _text(url: str, timeout: int) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": _UA, "Accept": "*/*"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8", errors="replace")


def main() -> None:
    from nfl_bets.store import load_board

    refresh(load_board().get("games") or [])


if __name__ == "__main__":
    main()
