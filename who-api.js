/** Player names on the slate Build a bet is using. */

const GOLF_ON = false; // Same switch as GOLF_ON in index.html. The golf card stays in pga-script.js.

function who(leg) {
  return String(leg.runner || leg.label || "").split(/\d/)[0].replace(/\s+(over|under)\b.*$/i, "").replace(/[\s\-–—:]+$/, "").trim().toLowerCase();
}

function playerNames(pools) {
  const names = new Map();
  const skip = /\b(and|or|the|each|half|to|record|score|in|a|an|both|teams)\b/i;
  (pools || []).forEach((row) => {
    (row[1] || []).forEach((leg) => {
      const key = who(leg);
      const words = key.split(" ").filter(Boolean);
      if (words.length < 2 || words.length > 3 || skip.test(key) || names.has(key)) return;
      const shown = String(leg.runner || leg.label || "").split(/\d/)[0].replace(/\s+(over|under)\b.*$/i, "").replace(/[\s\-–—:]+$/, "").trim();
      names.set(key, shown || key);
    });
  });
  return { players: [...names].map(([key, name]) => ({ key, name })).sort((a, b) => a.name.localeCompare(b.name)) };
}

function rank(odds) {
  const n = Number(odds);
  if (!Number.isFinite(n) || !n) return -1;
  return n > 0 ? n / 100 : 100 / Math.abs(n);
}

function statOf(bet) {
  return String(bet.market || "").toLowerCase().replace(/\b(alt|alternate)\b/g, " ").replace(/[^a-z0-9+ ]/g, " ").replace(/\s+/g, " ").trim();
}

function lineOf(bet) {
  const hit = String(bet.label || "").match(/(\d+(?:\.\d+)?)/);
  return hit ? Number(hit[1]) : 0;
}

function keepBets(bets) {
  const mainLine = (bet) => /^(spread|moneyline|total)$/i.test(String(bet.market || "").trim());
  const mains = bets.filter(mainLine);
  const groups = new Map();
  bets.filter((bet) => !mainLine(bet)).forEach((bet) => {
    const key = `${statOf(bet)}|${/\bunder\b/i.test(bet.label || "") ? "under" : "over"}`;
    const list = groups.get(key) || [];
    list.push(bet);
    groups.set(key, list);
  });
  const bags = [];
  groups.forEach((list) => {
    const even = list.slice().sort((a, b) => Math.abs(rank(a.odds) - 1) - Math.abs(rank(b.odds) - 1))[0];
    const at = lineOf(even);
    list.sort((a, b) => Math.abs(lineOf(a) - at) - Math.abs(lineOf(b) - at) || Math.abs(rank(a.odds) - 1) - Math.abs(rank(b.odds) - 1));
    bags.push({ even, list: list.slice(0, 32) });
  });
  let picked = bags.flatMap((bag) => bag.list);
  if (picked.length > 160) {
    const extra = [];
    bags.forEach((bag) => bag.list.forEach((bet) => { if (bet !== bag.even) extra.push({ bet, far: Math.abs(lineOf(bet) - lineOf(bag.even)) }); }));
    extra.sort((a, b) => b.far - a.far);
    const drop = new Set(extra.slice(0, picked.length - 160).map((row) => row.bet));
    bags.forEach((bag) => { bag.list = bag.list.filter((bet) => !drop.has(bet)); });
    picked = bags.flatMap((bag) => bag.list);
  }
  return mains.concat(picked);
}

async function bookOf(pools) {
  const people = new Map();
  const skip = /\b(and|or|the|each|half|to|record|score|in|a|an|both|teams)\b/i;
  const pause = () => new Promise((resolve) => setImmediate(resolve));
  function put(key, name, kind, bet) {
    if (!key || !name || !bet || !Number.isFinite(Number(bet.odds)) || Number(bet.odds) === 0) return;
    const row = people.get(key) || { key, name, kind, bets: [], seen: new Set() };
    const id = `${bet.label}|${bet.odds}|${bet.match}`;
    if (row.seen.has(id)) return;
    row.seen.add(id);
    row.bets.push({ label: String(bet.label), odds: Number(bet.odds), market: String(bet.market || ""), match: String(bet.match || ""), sport: String(bet.sport || ""), kickoff: String(bet.kickoff || "") });
    people.set(key, row);
  }
  const list = pools || [];
  for (let gi = 0; gi < list.length; gi += 1) {
    const [game, legs] = list[gi];
    const away = String(game.awayName || (game.match || "").split(" @ ")[0] || "").trim();
    const home = String(game.homeName || (game.match || "").split(" @ ")[1] || "").trim();
    const teams = [away, home].filter(Boolean).map((name) => ({ key: `team:${name.toLowerCase()}`, name }));
    const where = { match: game.match || [away, home].filter(Boolean).join(" @ "), sport: game.sport || "", kickoff: game.kickoff || "" };
    const spread = game.spread || {};
    const money = game.moneyline || {};
    const total = game.total || {};
    function side(name, line, odds, market) {
      if (odds == null || odds === "") return;
      const shown = line === "" || line == null ? `${name} ${market}` : `${name} ${line}`;
      put(`team:${name.toLowerCase()}`, name, "team", { ...where, label: shown, odds, market });
    }
    if (away) { if (spread.awayLine != null) side(away, Number(spread.awayLine) > 0 ? `+${spread.awayLine}` : spread.awayLine, spread.awayOdds, "Spread"); side(away, "", money.awayOdds, "Moneyline"); }
    if (home) { if (spread.homeLine != null) side(home, Number(spread.homeLine) > 0 ? `+${spread.homeLine}` : spread.homeLine, spread.homeOdds, "Spread"); side(home, "", money.homeOdds, "Moneyline"); }
    const tot = Number(total.line);
    if (Number.isFinite(tot)) {
      teams.forEach((team) => {
        if (total.overOdds != null) put(team.key, team.name, "team", { ...where, label: `Over ${tot}`, odds: total.overOdds, market: "Total" });
        if (total.underOdds != null) put(team.key, team.name, "team", { ...where, label: `Under ${tot}`, odds: total.underOdds, market: "Total" });
      });
    } else {
      const main = /^(total points|total runs|total goals|total points inc overtime|total goals \(60 min\))$/i;
      const priced = (legs || []).filter((leg) => main.test(String(leg.market || "").trim()));
      const over = priced.find((leg) => /^over\b/i.test(`${leg.runner || ""} ${leg.label || ""}`));
      const under = priced.find((leg) => /^under\b/i.test(`${leg.runner || ""} ${leg.label || ""}`));
      const line = over && Number((String(over.runner || over.label || "").match(/(\d+(?:\.\d+)?)/) || [])[1]);
      if (over && under && Number.isFinite(line)) teams.forEach((team) => { put(team.key, team.name, "team", { ...where, label: `Over ${line}`, odds: over.odds, market: "Total" }); put(team.key, team.name, "team", { ...where, label: `Under ${line}`, odds: under.odds, market: "Total" }); });
    }
    let stepped = 0;
    for (const leg of legs || []) {
      const market = String(leg.market || "").trim();
      // Alternate totals were copied onto both teams (~90 lines each) and froze Build a bet.
      if (/^alternate total\b/i.test(market)) continue;
      const blob = `${leg.runner || ""} ${leg.label || ""} ${market}`;
      const team = teams.find((item) => { const name = item.name.toLowerCase(); const nick = name.split(/\s+/).pop().replace(/[^a-z]/g, ""); return blob.toLowerCase().includes(name) || (nick.length > 3 && blob.toLowerCase().includes(nick)); });
      const bet = { ...where, label: String(leg.label || leg.runner || ""), odds: leg.odds, market };
      if (team) { put(team.key, team.name, "team", bet); continue; }
      if (/\bto\b/i.test(`${leg.runner || ""} ${leg.label || ""}`)) continue;
      const key = who(leg).replace(/\s+to\b.*$/, "").trim();
      const words = key.split(" ").filter(Boolean);
      const shown = String(leg.runner || leg.label || "").split(/\d/)[0].replace(/\s+(over|under)\b.*$/i, "").replace(/\s+to\b.*$/i, "").replace(/[\s\-–—:]+$/, "").trim();
      if (words.length < 2 || words.length > 3 || skip.test(key) || /^(over|under)\b/i.test(key) || /[()]/.test(shown)) continue;
      put(key, shown || key, "player", bet);
      stepped += 1;
      if (stepped % 800 === 0) await pause();
    }
    if (gi % 2 === 1) await pause();
  }
  const rows = [...people.values()].map((row) => {
    row.bets = keepBets(row.bets);
    return row;
  }).filter((row) => row.bets.length).sort((a, b) => a.name.localeCompare(b.name));
  // Compact wire shape: shared game list, short bet tuples. Cuts the Build a bet freeze.
  const games = [];
  const gameAt = new Map();
  const gameId = (bet) => {
    const key = `${bet.match || ""}|${bet.kickoff || ""}|${bet.sport || ""}`;
    if (gameAt.has(key)) return gameAt.get(key);
    const at = games.length;
    gameAt.set(key, at);
    games.push([bet.match || "", bet.sport || "", bet.kickoff || ""]);
    return at;
  };
  return {
    pack: 1,
    games,
    people: rows.map((row) => ({
      key: row.key,
      name: row.name,
      kind: row.kind,
      bets: row.bets.map((bet) => [bet.label, bet.odds, gameId(bet), bet.market || ""]),
    })),
  };
}

const bookCache = new Map();
const bookWait = new Map();
const BOOK_CACHE_MAX = 12;
const CLUB_CACHE_MAX = 80;
const ROSTER_CACHE_MAX = 64;

function trimCache(map, max, ttlMs) {
  const now = Date.now();
  if (ttlMs) {
    for (const [key, row] of map) {
      if (!row || (row.at != null && now - row.at > ttlMs)) map.delete(key);
    }
  }
  while (map.size > max) {
    const first = map.keys().next().value;
    if (first == null) break;
    map.delete(first);
  }
}

function cacheStats() {
  return { bookCache: bookCache.size, clubCache: clubCache.size, rosterCache: rosterCache.size, depthCache: depthCache.size };
}

function etDay(ms) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(ms);
}

function inSpan(game, span) {
  const kick = Date.parse(game.kickoff || "");
  const day = Number.isFinite(kick) ? etDay(kick) : "";
  const today = etDay(Date.now());
  if (span === "slate") return Number.isFinite(kick) && kick > Date.now() - 18 * 60 * 60 * 1000 && day <= etDay(Date.now() + 8 * 24 * 60 * 60 * 1000);
  const recent = Number.isFinite(kick) && (day === today || kick > Date.now() - 18 * 60 * 60 * 1000);
  if (!GOLF_ON && game.sport === "PGA") return false;
  if (!Number.isFinite(kick) || (!recent && !game.kept && !(GOLF_ON && game.sport === "PGA" && kick > Date.now() - 5 * 24 * 60 * 60 * 1000))) return false;
  if (GOLF_ON && game.sport === "PGA" && kick > Date.now() - 5 * 24 * 60 * 60 * 1000) return true;
  if (span === "open") return true;
  if (span !== "today" && span !== "week") return true;
  if (span === "today") return day === today || kick <= Date.now();
  return kick > Date.now() && day > today && day <= etDay(Date.now() + 14 * 24 * 60 * 60 * 1000);
}

function bookMissingProps(book, open, now) {
  const players = new Set();
  for (const person of (book && book.people) || []) {
    if (!person || person.kind !== "player") continue;
    for (const bet of person.bets || []) {
      const game = ((book && book.games) || [])[bet[2]] || [];
      players.add(`${game[0] || ""}|${game[2] || ""}`);
    }
  }
  return (open || []).some((game) => {
    const kick = Date.parse(game.kickoff || "");
    if (!Number.isFinite(kick) || kick <= now) return false;
    return !players.has(`${game.match || ""}|${game.kickoff || ""}`);
  });
}

async function nameBook(games, offerLegs, span) {
  const now = Date.now();
  const open = (games || []).filter((game) => inSpan(game, span));
  const key = `${span || "all"}:${open.map((game) => String(game.id || "")).sort().join(",")}`;
  const saved = bookCache.get(key);
  const started = open.some((game) => Date.parse(game.kickoff || "") <= now);
  const ttl = saved && saved.ttl ? saved.ttl : (started ? 3 : 30) * 60 * 1000;
  if (saved && now - saved.at < ttl) return saved.book;
  const pending = bookWait.get(key);
  if (pending) return pending;
  const job = nameBookBuild(open, offerLegs, key, now);
  bookWait.set(key, job);
  job.finally(() => { if (bookWait.get(key) === job) bookWait.delete(key); });
  return job;
}

async function nameBookBuild(open, offerLegs, key, now) {
  const pools = [];
  const one = async (game) => {
    try {
      const offer = await Promise.race([
        offerLegs(game),
        new Promise((_, reject) => setTimeout(() => reject(new Error("offer timeout")), 8000)),
      ]);
      return [game, (offer && offer.rows) || []];
    } catch (error) {
      return [game, []];
    }
  };
  for (let i = 0; i < open.length; i += 8) {
    const chunk = await Promise.all(open.slice(i, i + 8).map(one));
    pools.push(...chunk);
  }
  const book = await bookOf(pools);
  book.checked = open.length;
  const started = open.some((game) => Date.parse(game.kickoff || "") <= now);
  const ttl = bookMissingProps(book, open, now) ? 60 * 1000 : (started ? 3 : 30) * 60 * 1000;
  bookCache.set(key, { at: now, book, ttl });
  trimCache(bookCache, BOOK_CACHE_MAX, 35 * 60 * 1000);
  return book;
}

const clubCache = new Map();
const OUT_PATHS = ["basketball/nba", "football/nfl", "baseball/mlb", "hockey/nhl"];
let outCache = { at: 0, rows: null };

function plainName(name) {
  return String(name || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z\s]/g, "").replace(/\s+/g, " ").trim();
}

function spotLine(text) {
  return String(text || "").split(/(?<=[.!?])\s+/).filter((line) => /replace|starting lineup|playing time|gets the start|will start|in his place|in her place|more minutes|uptick|increased/i.test(line)).slice(0, 2).join(" ").trim();
}

function nameHit(player, q) {
  const tokens = plainName(player).split(" ").filter(Boolean);
  const words = plainName(q).split(" ").filter(Boolean);
  return words.length > 0 && words.every((word) => tokens.some((token) => token === word || (word.length >= 4 && token.startsWith(word) && token.length - word.length <= 1)));
}

function heldOut(row) {
  return ["out", "doubtful", "questionable", "day-to-day"].includes(row.status) && !/not listed on|full participant|practiced fully|cleared to (play|return)|no injury designation|will play|expected to play/i.test(row.note || "");
}

async function injuryAll() {
  if (outCache.all && Date.now() - outCache.at < 10 * 60 * 1000) return outCache.all;
  const rows = [];
  await Promise.all(OUT_PATHS.map(async (path) => {
    try {
      const res = await fetch(`https://site.api.espn.com/apis/site/v2/sports/${path}/injuries`, { headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" } });
      if (!res.ok) return;
      const data = await res.json();
      for (const team of data.injuries || []) {
        for (const item of team.injuries || []) {
          const player = String((item.athlete || {}).displayName || "").trim();
          if (!player) continue;
          const status = String(item.status || "").toLowerCase();
          rows.push({ player, team: String(team.displayName || ""), status, note: String(item.shortComment || "").trim(), spot: status === "out" ? spotLine(item.longComment) : "", back: String((item.details || {}).returnDate || "").slice(0, 10), sport: path.split("/")[1] });
        }
      }
    } catch (error) { /* a league feed can miss */ }
  }));
  outCache = { at: Date.now(), rows: rows.filter(heldOut), all: rows };
  return rows;
}

async function outPlayers() {
  if (outCache.rows && Date.now() - outCache.at < 10 * 60 * 1000) return outCache.rows;
  await injuryAll();
  return outCache.rows || [];
}

async function playerClub(raw) {
  const q = String(raw || "").replace(/\s+/g, " ").trim();
  const want = q.toLowerCase();
  if (want.length < 3) return { clubs: [], out: [] };
  const words = want.split(" ");
  let clubs = [];
  if (clubCache.has(want)) clubs = clubCache.get(want).clubs;
  else {
    let data = {};
    try {
      const res = await fetch(`https://site.web.api.espn.com/apis/common/v3/search?query=${encodeURIComponent(q)}&limit=8&type=player`, { headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" } });
      if (res.ok) data = await res.json();
    } catch (error) { data = {}; }
    const pro = new Set(["nba", "nfl", "mlb", "nhl", "wnba"]);
    const seen = new Set();
    for (const item of data.items || []) {
      const name = String(item && item.displayName || "");
      const whole = words.length >= 2 && plainName(name).includes(plainName(want));
      if (!name || item.isActive === false || !pro.has(String(item.league || "")) || (!whole && !nameHit(name, want))) continue;
      const rel = ((item.teamRelationships || [])[0]) || {};
      const team = String(rel.displayName || "");
      const nick = String((rel.core || {}).shortDisplayName || "");
      const pos = String((item.position || {}).abbreviation || "");
      if (!team || seen.has(plainName(name))) continue;
      seen.add(plainName(name));
      clubs.push({ player: name, team, nick, pos, sport: String(item.league || "").toUpperCase() });
    }
    clubs.sort((a, b) => (plainName(a.player).startsWith(words[0]) ? 0 : 1) - (plainName(b.player).startsWith(words[0]) ? 0 : 1) || a.player.length - b.player.length);
    clubs = clubs.slice(0, 4);
    clubCache.set(want, { at: Date.now(), clubs });
    trimCache(clubCache, CLUB_CACHE_MAX, 60 * 60 * 1000);
  }
  let out = [];
  try { out = (await outPlayers()).filter((row) => (row.status === "out" || row.status === "doubtful") && nameHit(row.player, want)).sort((a, b) => a.player.length - b.player.length).slice(0, 3); } catch (error) { out = []; }
  return { clubs, out };
}

const rosterCache = new Map();
const LEAGUE = { mlb: "mlb", nfl: "nfl", nba: "nba", nhl: "nhl", wnba: "wnba", baseball: "mlb", football: "nfl", basketball: "nba", hockey: "nhl" };
const MARK_SPORT = { nfl: "football", nba: "basketball", nhl: "hockey", mlb: "baseball", wnba: "basketball" };

function rosterMark(want, league) {
  let marks = null;
  try { marks = require("./nfl_bets/static/team-marks"); } catch (error) { marks = null; }
  if (!marks) return null;
  const key = Object.keys(marks).find((name) => name.toLowerCase() === want);
  const hit = key && String(marks[key]).match(/\/marks\/([a-z]+)\/500\/([a-z0-9]+)\.png/);
  if (!hit || (league && hit[1] !== league)) return null;
  const sport = MARK_SPORT[hit[1]];
  if (!sport) return null;
  return { sport, league: hit[1], id: hit[2] };
}

async function teamRoster(raw, sport) {
  const want = String(raw || "").replace(/\s+/g, " ").trim().toLowerCase();
  const league = LEAGUE[String(sport || "").toLowerCase()] || "";
  const key = `${want}|${league}`;
  if (!want) return { players: [] };
  if (rosterCache.has(key)) return rosterCache.get(key);
  const found = { players: [] };
  try {
    let team = rosterMark(want, league);
    if (!team) {
      const nick = want.split(" ").pop();
      let items = [];
      for (const query of [want, nick]) {
        const res = await fetch(`https://site.web.api.espn.com/apis/common/v3/search?query=${encodeURIComponent(query)}&limit=5&type=team`, { headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" } });
        const data = res.ok ? await res.json() : {};
        items = data.items || [];
        if (items.length) break;
      }
      team = items.find((item) => String(item.displayName || "").toLowerCase() === want && (!league || String(item.league || "") === league)) || items.find((item) => String(item.displayName || "").toLowerCase().endsWith(` ${nick}`) && (!league || String(item.league || "") === league));
    }
    if (team) {
      const page = await fetch(`https://site.api.espn.com/apis/site/v2/sports/${team.sport}/${team.league}/teams/${team.id}/roster`, { headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" } });
      const roster = page.ok ? await page.json() : {};
      const linePos = new Set(["OT", "OG", "G", "C", "OL", "T", "LT", "RT", "LG", "RG"]);
      const defPos = new Set(["CB", "S", "FS", "SS", "DB", "LB", "ILB", "OLB", "MLB", "DT", "DE", "DL", "NT", "EDGE"]);
      const football = team.league === "nfl";
      const starters = new Set();
      if (team.sport === "basketball") {
        try {
          const chart = await fetch(`https://site.api.espn.com/apis/site/v2/sports/${team.sport}/${team.league}/teams/${team.id}/depthcharts`, { headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" } });
          const spots = chart.ok ? (((await chart.json()).depthchart || [{}])[0] || {}).positions || {} : {};
          for (const spot of ["pg", "sg", "sf", "pf", "c"]) { const first = ((spots[spot] || {}).athletes || []).map((ath) => String(ath.displayName || "")).find((who) => who && !starters.has(who)); if (first) starters.add(first); }
        } catch (error) { starters.clear(); }
      }
      for (const group of roster.athletes || []) {
        const spot = String(group.position || "");
        for (const item of group.items || (group.displayName ? [group] : [])) {
          const name = String(item.displayName || item.fullName || "").trim();
          const pos = String((item.position && item.position.abbreviation) || "");
          if (name && String((item.status && item.status.type) || "active") !== "inactive") found.players.push({ name, pos, fold: football && (spot === "defense" || linePos.has(pos) || defPos.has(pos)), def: football && (spot === "defense" || defPos.has(pos)), bench: starters.size >= 5 && !starters.has(name) });
        }
      }
    }
  } catch (error) { found.players = []; }
  if (found.players.length) {
    rosterCache.set(key, found);
    trimCache(rosterCache, ROSTER_CACHE_MAX);
  }
  return found;
}

async function outList() {
  const rows = (await outPlayers()).filter((row) => row.status === "out").map(({ player, team, note, spot, back }) => ({ player, team, note, spot, back }));
  rows.sort((a, b) => a.team.localeCompare(b.team) || a.player.localeCompare(b.player));
  return { out: rows };
}

async function hurtList(names, games) {
  const want = new Set((Array.isArray(names) ? names : []).slice(0, 40).map(plainName).filter(Boolean)), matches = (Array.isArray(games) ? games : []).slice(0, 20).map(String);
  let rows = [];
  try { rows = await outPlayers(); } catch (error) { rows = []; }
  const hurt = rows.filter((row) => want.has(plainName(row.player))).map(({ player, team, status, sport }) => ({ player, team, status, sport }));
  const gone = rows.filter((row) => row.status === "out" && row.spot && row.team && matches.some((match) => match.includes(row.team))).map(({ player, team, spot, sport }) => ({ player, team, spot, sport }));
  const teams = {};
  await Promise.all([...new Map([...hurt, ...gone].map((row) => [row.team, row.sport])).entries()].map(async ([team, sport]) => { teams[team] = ((await teamRoster(team, sport)).players || []).map((one) => one.name); }));
  return { hurt, gone, teams };
}

const depthCache = new Map();

async function depthChart(code) {
  const abbr = String(code || "").toLowerCase();
  if (!abbr || abbr.length > 3) return null;
  let chart = depthCache.get(abbr);
  if (!chart || Date.now() - chart.at > 30 * 60 * 1000) {
    let data = {};
    try {
      const res = await fetch(`https://site.api.espn.com/apis/site/v2/sports/football/nfl/teams/${abbr}/depthcharts`, { headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" } });
      data = res.ok ? await res.json() : {};
    } catch (error) { data = {}; }
    chart = { at: Date.now(), data };
    depthCache.set(abbr, chart);
  }
  return chart.data;
}

function depthLists(data) {
  const lists = [];
  for (const block of (data && data.depthchart) || []) {
    for (const [key, spot] of Object.entries(block.positions || {})) {
      const names = (spot.athletes || []).map((row) => String((row.athlete || row).displayName || "")).filter(Boolean);
      if (names.length) lists.push({ key, names });
    }
  }
  return lists;
}

async function depthRank(code, player) {
  const spot = await depthSpot(code, player);
  return spot ? spot.rank : 0;
}

async function depthCrew(code) {
  const lists = depthLists(await depthChart(code));
  const first = (key) => ((lists.find((row) => row.key === key) || {}).names || [])[0] || "";
  const lead = first("wr1") || first("wr");
  const next = first("wr2");
  return { qb: first("qb"), receivers: [lead, next].filter((name, at, all) => name && all.indexOf(name) === at) };
}

async function depthSpot(code, player) {
  if (!player) return null;
  const lists = depthLists(await depthChart(code));
  let best = null;
  lists.forEach((list) => {
    const at = list.names.findIndex((name) => nameHit(name, player) || nameHit(player, name));
    if (at < 0 || (best && best.rank <= at + 1)) return;
    best = { rank: at + 1, ahead: at > 0 ? list.names[at - 1] : "", spot: list.key };
  });
  return best;
}

module.exports = { playerNames, nameBook, playerClub, teamRoster, outList, hurtList, depthRank, depthSpot, depthCrew, nameHit, injuryAll, cacheStats };
