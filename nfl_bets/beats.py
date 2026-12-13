"""Beat headlines for every club with an open game on the board."""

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

from nfl_bets.beat_names import BEATS, NATIONAL, club_nick, voice_for
from nfl_bets.store import out_dir, read_json, write_json
from nfl_bets.teams import TEAMS, from_full_name

_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36"
_SPORTS = {"NFL", "NBA", "NHL"}
_FRESH = timedelta(hours=36)
_SKIP = timedelta(seconds=480)
_FEEDS = {
    "NFL": "https://site.api.espn.com/apis/site/v2/sports/football/nfl/news?limit=30",
    "NBA": "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/news?limit=30",
    "NHL": "https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/news?limit=30",
}
_STATUS = (
    (re.compile(r"\b(off the injury report|not on the injury report|removed from the injury report)\b", re.I), "offreport"),
    (re.compile(r"\bclaim(?:s|ed|ing)?\b(?=[^.]{0,48}\bwaivers?\b)", re.I), "claimed"),
    (re.compile(r"\b(parting ways|waived|on waivers|waivers|released|fresh start|was cut)\b", re.I), "waived"),
    (re.compile(r"\b(on IR|injured reserve|placed on IR)\b", re.I), "out"),
    (re.compile(r"\b(ruled out|will not play|won't play|will not suit|not expected to play|scratched|out tonight|out for the|is out|listed out|remains out|inactive)\b", re.I), "out"),
    (re.compile(r"\b(?:works|working|worked) out\b", re.I), "workout"),
    (re.compile(r"(?<!maps )(?<!map )(?<!works )(?<!worked )(?<!working )\bout\b(?!\s+of\b)", re.I), "out"),
    (re.compile(r"\bdoubtful\b", re.I), "doubtful"),
    (re.compile(r"\bquestionable\b", re.I), "questionable"),
    (re.compile(r"\b(snap count|pitch count|workload|playing time|minutes restriction|minutes limit)\b", re.I), "snaps"),
    (re.compile(r"\b(limited participant|is limited|limited)\b", re.I), "limited"),
    (re.compile(r"\b(injury report|did not practice|didn't practice)\b", re.I), "report"),
    (re.compile(r"\b(will start|getting the start|named the starter|will be the starter|proceeding as if)\b", re.I), "role"),
    (re.compile(r"\b(?:coach|coordinator|staff)\b.{0,50}\b(?:said|says|expects|plans)\b", re.I), "role"),
    (re.compile(r"\bfavor(?:s|ed|ing)?\b", re.I), "role"),
    (re.compile(r"\b(will play|expected to play|is active|cleared to play|will return|available tonight|is available|activated|activate|(?:get|getting) back(?!\s+on\s+track))\b", re.I), "returning"),
    (re.compile(r"\b(wind|rain|rainy|snow|gusts?|\d+\s*mph)\b", re.I), "weather"),
    (re.compile(r"\b(signing|signs with|elevated|promoted|practice squad)\b", re.I), "news"),
)
_NOISE = re.compile(r"\b(power rankings?|highlights|recap|what we learned|mock draft|survivor|best bets|reacts to|defeated|stumbles?|shines|wind proposal|wind farm|renewable)\b|\d+\s*-\s*\d+", re.I)
_STOP = {"Report", "Sources", "Signing", "Sign", "Off", "Offer", "Sheet", "Made", "Collapse", "Thanksgiving", "Practice", "Squad", "Injured", "Reserve", "Case", "Remains", "Clears", "Place", "Promote", "Pushing", "Translating", "Winning"}
_TEAM_WORDS = {phrase.title() for _, (_, phrases) in TEAMS.items() for phrase in phrases if phrase.isalpha()}
_TEAM_WORDS.update(BEATS.get("NBA", {}))
_TEAM_WORDS.update(BEATS.get("NHL", {}))
_VOICE_LAST = {name.split()[-1] for names in NATIONAL.values() for name in names}
_INITIAL = re.compile(r"\b((?:[A-Z]\.){1,3}\s*[A-Z][A-Za-z]+)\b")
_SHORT = re.compile(r"\b([A-Z]{2,3}\s+[A-Z][a-z]+)\b")
_WORD = r"[A-Z][a-z]*(?:'[A-Za-z]+)?(?:[A-Z][a-z]+)*"
_NAME = re.compile(rf"\b({_WORD}(?:\s+{_WORD}){{1,2}}(?:\s+(?:Jr|Sr|II|III|IV))?)\b")
_ONE = re.compile(r"\b([A-Z][a-z]{2,})\b")
_SKIP_ONE = {"The", "This", "That", "There", "What", "Here", "They", "Them", "Then", "When", "Where", "How", "Why", "His", "Her", "Their", "With", "From", "After", "Before", "About", "Today", "Tonight", "Tomorrow", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sources", "Coach", "Staff", "Expected", "Weather", "Rain", "Wind", "Snow", "Game", "Week", "Report"}
_COLUMN = re.compile(r"\b(can tell us|looking ahead|looking back)\b", re.I)
_AVAIL = re.compile(r"\b(ruled out|will not play|won't play|questionable|doubtful|inactive|injury|injured|scratched|limited|will play|expected to play|is out|remains out|on ir|waived|waivers)\b", re.I)
_PHRASE_OUT = re.compile(r"\b(figure|find|found|point|points|pointed|turn|turns|turned|come|came|coming|check|sort|carry|stand|stood|help|iron|play|played|plays|set|speak|call|called|calling|work|works|worked|working|map|maps|show|shows|showed|single|singled)\s+out\b", re.I)
_OWNED = re.compile(r"\b([A-Z][A-Za-z]+)'s?\s+([A-Z][A-Za-z]+(?:\s+[A-Z][A-Za-z]+){0,2})")
_POS = {"QB", "RB", "WR", "TE", "LB", "CB", "DB", "DL", "OL", "OG", "OT", "DE", "DT", "FS", "SS", "PK", "FB", "NT", "ILB", "OLB", "MLB", "PG", "SG", "SF", "PF", "LW", "RW", "IR", "DNP"}
_NOT_PLAYER = {
    "Google News", "The Athletic", "New York", "Los Angeles", "San Francisco", "Golden State",
    "Oklahoma City", "New Orleans", "Tampa Bay", "Kansas City", "Las Vegas", "Green Bay",
    "New England", "San Antonio", "New Jersey", "St Louis", "St. Louis",
    "NFC East", "NFC West", "NFC North", "NFC South", "AFC East", "AFC West", "AFC North", "AFC South",
    *(name for names in NATIONAL.values() for name in names),
    *(name for sport in BEATS.values() for names in sport.values() for name in names),
}
_KEYS = '(waived OR waivers OR "parting ways" OR "injury report" OR questionable OR doubtful OR "ruled out" OR inactive OR "snap count" OR "pitch count" OR "will start" OR "will play" OR "expected to play")'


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
    sports = sorted({club["sport"] for club in clubs})
    jobs = []
    for sport in sports:
        mine = [club for club in clubs if club["sport"] == sport]
        jobs.append(("espn", sport, mine))
        for name in NATIONAL.get(sport, ())[:9]:
            jobs.append(("voice", name, mine))
    for club in clubs:
        for query in _queries(club):
            jobs.append(("rss", query, [club]))
    for query in _weather_queries(clubs):
        jobs.append(("sky", query, [club for club in clubs if club["sport"] == "NFL"]))
    with ThreadPoolExecutor(max_workers=8) as pool:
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
    prior = [row for row in (read_json(path, {}).get("breaks") or []) if _still(row)]
    kept = _dedupe([*_breaks(found), *prior])
    write_json(path, {"at": datetime.now(timezone.utc).isoformat(), "breaks": kept[:140]})
    _share(path)


def _share(path) -> None:
    try:
        from nfl_bets.cloud import publish_beats

        body = read_json(path, {})
        if isinstance(body, dict) and body.get("breaks"):
            publish_beats(body)
    except Exception:
        return


def _job(kind: str, query: str, clubs: list[dict]) -> tuple[list[dict], bool]:
    if kind == "espn":
        return _espn_feed(query, clubs), True
    if kind == "voice":
        return _rss(f'"{query}" when:1d', clubs, 12)
    if kind == "sky":
        return _rss(query, clubs, 6)
    return _rss(query, clubs, 8)


def _clubs(games: list[dict]) -> list[dict]:
    found: dict[tuple[str, str], dict] = {}
    for game in games or []:
        sport = str(game.get("sport") or "").upper()
        kick = _parse(str(game.get("kickoff") or ""))
        if sport not in _SPORTS or kick is None or kick < datetime.now(timezone.utc) - timedelta(hours=3):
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
                "games": [],
            })
            match = str(game.get("match") or "").strip()
            if match and kick:
                row["games"].append((kick, match))
    clubs = []
    for row in found.values():
        games = sorted({item[1]: item for item in row.pop("games")}.values())
        row["matches"] = [games[0][1]] if games else []
        if row["matches"]:
            clubs.append(row)
    return clubs


def _beat_key(sport: str, team: str) -> str:
    if sport == "NFL":
        hit = from_full_name(team)
        return hit[0] if hit else ""
    return club_nick(team)


def _queries(club: dict) -> list[str]:
    names = list(BEATS.get(club["sport"], {}).get(club["key"], ())[:2])
    nick = club["nick"]
    if not names or not nick:
        return []
    who = " OR ".join(f'"{name}"' for name in names)
    return [f"({who}) \"{nick}\" {_KEYS} when:2d"]


def _weather_queries(clubs: list[dict]) -> list[str]:
    nicks = []
    for club in clubs:
        if club["sport"] == "NFL" and club["nick"] and club["nick"] not in nicks:
            nicks.append(club["nick"])
    out = []
    for start in range(0, len(nicks), 8):
        chunk = nicks[start:start + 8]
        who = " OR ".join(f'"{nick}"' for nick in chunk)
        out.append(f"({who}) (wind OR rain OR snow OR gusts OR mph) when:2d")
    return out


def _rss(query: str, clubs: list[dict], limit: int) -> tuple[list[dict], bool]:
    url = "https://news.google.com/rss/search?q=" + urllib.parse.quote(query) + "&hl=en-US&gl=US&ceid=US:en"
    try:
        root = ET.fromstring(_text(url, 12))
    except Exception:
        return [], False
    rows = []
    for item in root.findall(".//item"):
        title = (item.findtext("title") or "").strip()
        source = (item.findtext("source") or "").strip()
        if source and title.endswith(" - " + source):
            title = title[: -(len(source) + 3)].strip()
        detail = re.sub(r"<[^>]+>", " ", item.findtext("description") or "")
        detail = re.sub(r"\s+", " ", detail).strip()[:400]
        if detail == title:
            detail = ""
        for club in _clubs_in(f"{title} {detail}", clubs):
            rows.append({
                "title": title[:240],
                "detail": detail,
                "source": source[:80] or "Google News",
                "url": (item.findtext("link") or "").strip(),
                "published": _stamp(item.findtext("pubDate") or ""),
                "club": club,
            })
        if len(rows) >= limit:
            break
    return rows, True


def _espn_feed(sport: str, clubs: list[dict]) -> list[dict]:
    try:
        data = json.loads(_text(_FEEDS[sport], 12))
    except Exception:
        return []
    rows = []
    for art in (data.get("articles") or [])[:30]:
        title = str(art.get("headline") or "").strip()
        detail = str(art.get("description") or "").strip()
        if detail == title:
            detail = ""
        published = str(art.get("published") or "")
        link = str((((art.get("links") or {}).get("web") or {}).get("href")) or "")
        for club in _clubs_in(f"{title} {detail}", clubs):
            rows.append({
                "title": title[:240],
                "detail": detail[:400],
                "source": "ESPN",
                "url": link,
                "published": published,
                "club": club,
            })
    return rows


_ACTION_NICK = {"rams", "bears", "jets", "bills"}


def _nick_is_verb(text: str, nick: str) -> bool:
    """'Zane Smith Rams Carson Hocevar' is a verb, not the Los Angeles Rams."""
    want = (nick or "").casefold()
    if want not in _ACTION_NICK:
        return False
    if re.search(rf"\bthe {re.escape(want)}\b", text or "", re.I):
        return False
    return bool(re.search(rf"\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+)+\s+{re.escape(nick)}\s+[A-Z][a-z]+\b", text or ""))


def _clubs_in(text: str, clubs: list[dict]) -> list[dict]:
    blob = (text or "").casefold()
    found = []
    for club in clubs:
        nick = str(club.get("nick") or "")
        team = str(club.get("team") or "").casefold()
        if nick and re.search(rf"\b{re.escape(nick)}\b", blob, re.I) and not _nick_is_verb(text, nick):
            found.append(club)
        elif team and team in blob:
            found.append(club)
    lead = re.search(r"\b([A-Za-z]+)\s+proceeding\b", text or "")
    if lead and len(found) > 1:
        want = lead.group(1).casefold()
        kept = [club for club in found if str(club.get("nick") or "").casefold() == want]
        if kept:
            return kept
    return found


def _breaks(hits: list[dict]) -> list[dict]:
    out = []
    for hit in hits:
        title = str(hit.get("title") or "").strip()
        body = f"{title} {hit.get('detail') or ''}".strip()
        published = str(hit.get("published") or "")
        club = hit.get("club") or {}
        if not title or not published or not _fresh({"published": published}) or _NOISE.search(body):
            continue
        if _COLUMN.search(title) and not _AVAIL.search(title):
            continue
        voice = voice_for(body) or voice_for(str(hit.get("source") or ""))
        nick = str(club.get("nick") or "")
        foe = _opponent(body)
        if foe and foe.casefold() == nick.casefold():
            continue
        for status, player in _notes(body, nick):
            if _other_club(body, player, nick):
                continue
            for match in club.get("matches") or []:
                if foe and not _foe_in_match(foe, match):
                    continue
                out.append({
                    "player": player,
                    "team": club.get("team") or "",
                    "nick": nick,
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


def _notes(text: str, nick: str) -> list[tuple[str, str]]:
    spans = []
    for pat, status in _STATUS:
        spans.extend((found.start(), found.end(), status) for found in pat.finditer(text or ""))
    spans.sort()
    picked = []
    last = 0
    seen = set()
    for start, end, status in spans:
        if start < last:
            continue
        if status == "weather" and not re.search(r"\b(forecast|snow|gusts?|mph|weather)\b", text or "", re.I):
            last = end
            continue
        if status == "waived" and re.search(r"\bclaim(?:s|ed|ing)?\b[^.]{0,48}$", (text or "")[:end], re.I):
            last = end
            continue
        if status == "out":
            window = (text or "")[max(0, start - 16):end + 8]
            if _PHRASE_OUT.search(window) or re.search(r"\bout\s+(about|there)\b", window, re.I):
                last = end
                continue
        player = "Weather" if status == "weather" else _player_near(text, start, end, nick, last)
        if not player or (status, player.casefold()) in seen:
            last = end
            continue
        seen.add((status, player.casefold()))
        picked.append((status, player))
        last = end
        if len(picked) >= 3:
            break
    return picked


def _player_near(text: str, start: int, end: int, nick: str, floor: int) -> str:
    before = _names(text[max(floor, start - 48):start], nick)
    player = before[-1] if before else ""
    if not player:
        after = _names(text[end:end + 48], nick)
        player = after[0] if after else ""
    if not player:
        earlier = _names(text[floor:start], nick)
        player = earlier[-1] if earlier else ""
    if player and " " not in player:
        longer = next((name for name in _names(text, nick) if name.casefold().endswith(" " + player.casefold())), "")
        if longer:
            return longer
    return player


def _opponent(text: str) -> str:
    hit = re.search(r"\b(?:against|vs\.?|versus|@)\s+(?:the\s+)?([A-Za-z0-9]+)", text or "", re.I)
    return hit.group(1) if hit else ""


def _foe_in_match(foe: str, match: str) -> bool:
    want = (foe or "").casefold()
    if not want:
        return True
    return any(want in side.casefold() or side.casefold().split()[-1:] == [want] for side in re.split(r"\s+@\s+", match or "") if side)


def _still(row: dict) -> bool:
    title = str(row.get("title") or "")
    if not _fresh(row) or _NOISE.search(title):
        return False
    foe = _opponent(title)
    nick = str(row.get("nick") or "")
    if _nick_is_verb(title, nick):
        return False
    if foe and foe.casefold() == nick.casefold():
        return False
    if foe and not _foe_in_match(foe, str(row.get("match") or "")):
        return False
    players = {player.casefold() for _, player in _notes(title, nick)}
    return str(row.get("player") or "").casefold() in players


def _names(text: str, nick: str) -> list[str]:
    found = []
    nick_fold = (nick or "").casefold()
    clean = text or ""
    for word in _STOP | _VOICE_LAST:
        clean = re.sub(rf"\b{re.escape(word)}\b", " ", clean)
    clean = re.sub(r"\b(?:NFC|AFC)\s+(?:East|West|North|South)\b", " ", clean)
    for pat in (_INITIAL, _SHORT, _NAME):
        for hit in pat.findall(clean):
            parts = [part for part in hit.split() if part not in _TEAM_WORDS and part not in _STOP and part not in _VOICE_LAST and part not in {"The", "A", "An"}]
            if len(parts) < 2:
                continue
            hit = " ".join(parts[:3])
            first = parts[0].rstrip(".")
            if first in _POS or first in {"The", "A", "An", "Sources"}:
                continue
            if hit in _NOT_PLAYER or hit.endswith("'s"):
                continue
            fold = hit.casefold()
            if nick_fold and (fold == nick_fold or fold.endswith(" " + nick_fold)):
                continue
            if hit not in found:
                found.append(hit)
    if found:
        return found
    for hit in _ONE.findall(clean):
        if hit in _SKIP_ONE or hit in _POS or hit in _NOT_PLAYER or hit in _TEAM_WORDS or hit in _VOICE_LAST or hit in _STOP:
            continue
        if nick_fold and hit.casefold() == nick_fold:
            continue
        if hit not in found:
            found.append(hit)
    return found


def _other_club(title: str, player: str, nick: str) -> bool:
    owned = _OWNED.search(title or "")
    if not owned:
        return False
    who = owned.group(2).casefold()
    named = (player or "").casefold()
    if who not in named and named not in who:
        return False
    return owned.group(1).casefold() != (nick or "").casefold()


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
    values = list(best.values())
    drop = set()
    for row in values:
        player = str(row.get("player") or "").casefold()
        for other in values:
            if other is row or row.get("status") != other.get("status") or str(row.get("match") or "").casefold() != str(other.get("match") or "").casefold():
                continue
            name = str(other.get("player") or "").casefold()
            if name != player and name.endswith(player) and len(name) > len(player):
                drop.add(id(row))
    return sorted((row for row in values if id(row) not in drop), key=lambda row: str(row.get("published") or ""), reverse=True)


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
