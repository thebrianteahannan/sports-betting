/** Fantasy Start/Sit: Sleeper roster in, prop-desk score out. NFL only. Roster is not saved. */

const SLEEPER = "https://api.sleeper.app/v1";
const FAN_POS = new Set(["QB", "RB", "WR", "TE", "K", "DEF", "DL", "LB", "DB"]);
const BENCH = new Set(["BN", "IR", "TAXI", "RESERVE"]);
const FLEX = {
  FLEX: ["RB", "WR", "TE"],
  WRRB_FLEX: ["RB", "WR"],
  REC_FLEX: ["WR", "TE"],
  SUPER_FLEX: ["QB", "RB", "WR", "TE"],
  IDP_FLEX: ["DL", "LB", "DB"],
};
const { projectPlayer, suggestSwaps, pickSameScale, statKit, rate, statAmount, returnKeys } = require("./fantasy-score");

let playerMap = null;
let playerAt = 0;
const rosterCache = new Map();
const takenCache = new Map();
let weekCache = { week: 0, at: 0, data: null };
let projCache = { key: "", at: 0, data: null };
let statsCache = { key: "", at: 0, data: null };
let ownCache = { key: "", at: 0, data: null };

const TEAM_NORM = {
  WAS: "WSH", WSH: "WSH", JAC: "JAX", JAX: "JAX", LAR: "LAR", LA: "LAR",
  STL: "LAR", SD: "LAC", LAC: "LAC", OAK: "LV", LV: "LV", ARZ: "ARI",
};

const DST_NAME = {
  ARI: "Cardinals D/ST", ATL: "Falcons D/ST", BAL: "Ravens D/ST", BUF: "Bills D/ST",
  CAR: "Panthers D/ST", CHI: "Bears D/ST", CIN: "Bengals D/ST", CLE: "Browns D/ST",
  DAL: "Cowboys D/ST", DEN: "Broncos D/ST", DET: "Lions D/ST", GB: "Packers D/ST",
  HOU: "Texans D/ST", IND: "Colts D/ST", JAX: "Jaguars D/ST", KC: "Chiefs D/ST",
  LAC: "Chargers D/ST", LAR: "Rams D/ST", LV: "Raiders D/ST", MIA: "Dolphins D/ST",
  MIN: "Vikings D/ST", NE: "Patriots D/ST", NO: "Saints D/ST", NYG: "Giants D/ST",
  NYJ: "Jets D/ST", PHI: "Eagles D/ST", PIT: "Steelers D/ST", SEA: "Seahawks D/ST",
  SF: "49ers D/ST", TB: "Buccaneers D/ST", TEN: "Titans D/ST", WSH: "Commanders D/ST",
};

function seasonOn(status) {
  return status === "in_season" || status === "post_season";
}

function teamKey(team) {
  const raw = String(team || "").toUpperCase();
  return TEAM_NORM[raw] || raw;
}

function words(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter((part) => part && !["jr", "sr", "ii", "iii", "iv"].includes(part));
}

function samePlayer(a, b) {
  const left = words(a);
  const right = words(b);
  if (!left.length || !right.length) return false;
  // Exact token match (Jr/Sr already stripped by words()).
  if (left.join(" ") === right.join(" ")) return true;
  // Full first + last — not just an initial. Stops "Josh Allen" → "Jonathan Allen"
  // and rejects extra middles like "Josh Hines Allen".
  if (left.length !== right.length) return false;
  return left[0] === right[0] && left[left.length - 1] === right[right.length - 1];
}

function findPerson(people, name) {
  const want = words(name).join(" ");
  if (!want) return null;
  const rows = people || [];
  const exact = rows.find((p) => words(p.name).join(" ") === want);
  if (exact) return exact;
  return rows.find((p) => samePlayer(p.name, name)) || null;
}

async function sleeperGet(path, opts = {}) {
  const bust = opts.fresh ? `${path.includes("?") ? "&" : "?"}t=${Date.now()}` : "";
  const res = await fetch(`${SLEEPER}${path}${bust}`, {
    headers: {
      Accept: "application/json",
      "User-Agent": "ParlayOfTheDay/1.0",
      ...(opts.fresh ? { "Cache-Control": "no-cache", Pragma: "no-cache" } : {}),
    },
    signal: AbortSignal.timeout(20000),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Sleeper ${res.status}`);
  return res.json();
}

async function nflState() {
  return (await sleeperGet("/state/nfl")) || {};
}

function fantasyWeek(state) {
  const coming = Number(state && (state.leg || state.week));
  const shown = Number(state && state.display_week);
  // Sleeper leaves display_week on the week that just ended until waivers run.
  if (Number.isFinite(coming) && Number.isFinite(shown) && coming === shown + 1) return coming;
  return Number(shown || coming) || null;
}

async function loadPlayers() {
  if (playerMap && Date.now() - playerAt < 24 * 3600000) return playerMap;
  const raw = await sleeperGet("/players/nfl");
  if (!raw || typeof raw !== "object") throw new Error("Could not load Sleeper players.");
  playerMap = raw;
  playerAt = Date.now();
  return playerMap;
}

function playerRow(id, map) {
  if (!id || id === "0") return null;
  if (/^[A-Z]{2,3}$/.test(id)) {
    return { id, name: id, pos: "DEF", team: id, status: "", injury: "", fantasy: ["DEF"] };
  }
  const row = map[id];
  if (!row) return { id, name: id, pos: "", team: "", status: "", injury: "", fantasy: [] };
  const name = [row.first_name, row.last_name].filter(Boolean).join(" ").trim() || String(row.full_name || id);
  const fantasy = Array.isArray(row.fantasy_positions) ? row.fantasy_positions.filter((p) => FAN_POS.has(p)) : [];
  return {
    id: String(id),
    name,
    pos: String(row.position || fantasy[0] || ""),
    team: String(row.team || ""),
    status: String(row.status || ""),
    injury: String(row.injury_status || ""),
    years: Number.isFinite(Number(row.years_exp)) ? Number(row.years_exp) : null,
    rank: Number(row.search_rank) || null,
    fantasy: fantasy.length ? fantasy : (row.position ? [row.position] : []),
  };
}

function sleeperPts(proj, scoring) {
  if (!proj || typeof proj !== "object") return null;
  let total = 0;
  let used = false;
  Object.entries(scoring || {}).forEach(([key, rateVal]) => {
    if (/^pts_|^adp_|^pos_adp|^gp$/i.test(key)) return;
    const n = statAmount(proj, key);
    const r = Number(rateVal);
    if (!Number.isFinite(n) || !Number.isFinite(r) || !r) return;
    total += n * r;
    used = true;
  });
  if (used) return +total.toFixed(1);
  const fallback = Number(proj.pts_ppr ?? proj.pts_half_ppr ?? proj.pts_std);
  return Number.isFinite(fallback) ? +fallback.toFixed(1) : null;
}

function returnLabel(key) {
  if (/kr_td|def_kr_td/.test(key)) return ["KRTD", "Kick return TDs"];
  if (/pr_td|def_pr_td/.test(key)) return ["PRTD", "Punt return TDs"];
  if (/pr_yd|def_pr_yd/.test(key)) return ["PR", "Punt return yards"];
  return ["KR", "Kick return yards"];
}

function foldReturnStats(stats, proj, scoring) {
  const keys = returnKeys(scoring);
  if (!keys.length || !proj) return { stats, returnPts: 0, why: [] };
  const rows = [...(stats || [])];
  const why = [];
  let returnPts = 0;
  const seen = new Set();
  keys.forEach((key) => {
    const amount = statAmount(proj, key);
    if (!Number.isFinite(amount) || amount <= 0) return;
    const pts = amount * rate(scoring, key, 0);
    if (!Number.isFinite(pts) || Math.abs(pts) < 0.05) return;
    const [short, label] = returnLabel(key);
    // League may score both kr_yd and def_kr_yd — only count once.
    const stamp = `${short}:${Math.round(amount * 10)}`;
    if (seen.has(stamp)) return;
    seen.add(stamp);
    returnPts += pts;
    const idx = rows.findIndex((row) => row && (row.key === key || row.short === short));
    const next = {
      key,
      short,
      label,
      amount: +amount.toFixed(2),
      pts: +pts.toFixed(2),
      odds: null,
      have: true,
      from: "sleeper",
    };
    if (idx >= 0) rows[idx] = { ...rows[idx], ...next };
    else rows.push(next);
    why.push(`${label} ~${amount.toFixed(1)} → ${pts.toFixed(1)} fantasy pts`);
  });
  return { stats: rows, returnPts: +returnPts.toFixed(1), why };
}

async function loadProjections(season, week) {
  const key = `${season}:${week}`;
  if (projCache.data && projCache.key === key && Date.now() - projCache.at < 30 * 60000) return projCache.data;
  const path = `/projections/nfl/regular/${encodeURIComponent(season)}/${encodeURIComponent(week)}`;
  const raw = await sleeperGet(path);
  const data = raw && typeof raw === "object" ? raw : {};
  projCache = { key, at: Date.now(), data };
  return data;
}

async function loadWeekStats(season, week) {
  const key = `${season}:${week}`;
  if (statsCache.data && statsCache.key === key && Date.now() - statsCache.at < 5 * 60000) return statsCache.data;
  const path = `/stats/nfl/regular/${encodeURIComponent(season)}/${encodeURIComponent(week)}`;
  const raw = await sleeperGet(path);
  const data = raw && typeof raw === "object" ? raw : {};
  statsCache = { key, at: Date.now(), data };
  return data;
}

function hasPlayed(stat) {
  if (!stat || typeof stat !== "object") return false;
  if (Number(stat.gp) > 0 || Number(stat.gms_active) > 0) return true;
  return ["pass_yd", "pass_td", "rush_yd", "rush_td", "rec", "rec_yd", "rec_td", "fgm", "xpm", "sack", "int", "fum_rec", "def_td"]
    .some((key) => Number(stat[key]) > 0);
}

function statsFromActual(stat, pos, scoring) {
  if (!stat) return null;
  const kit = statKit(pos, scoring);
  if (!kit.length) return null;
  const rows = kit.map(([key, short, label]) => {
    const amount = statAmount(stat, key);
    const have = Number.isFinite(amount);
    const pts = have ? amount * rate(scoring, key, key.endsWith("_td") ? 6 : key === "rec" ? 1 : key.includes("yd") ? 0.1 : 0) : null;
    return {
      key,
      short,
      label,
      amount: have ? +amount.toFixed(2) : null,
      pts: pts == null ? null : +Number(pts).toFixed(2),
      odds: null,
      have,
    };
  });
  return rows.some((row) => row.have) ? rows : null;
}

function kickLabel(ms) {
  if (!Number.isFinite(ms)) return "";
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).formatToParts(new Date(ms));
  const get = (type) => (parts.find((p) => p.type === type) || {}).value || "";
  const day = get("weekday");
  const hour = get("hour");
  const minute = get("minute");
  const dayPeriod = get("dayPeriod").replace(/\./g, "").toLowerCase().replace(/m$/, "");
  if (!day || !hour) return "";
  const time = minute === "00" ? `${hour}${dayPeriod}` : `${hour}:${minute}${dayPeriod}`;
  return `${day} ${time}`;
}

function rootWindow(ms) {
  if (!Number.isFinite(ms)) return "";
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    weekday: "short",
    hour: "numeric",
    hour12: true,
  }).formatToParts(new Date(ms));
  const get = (type) => (parts.find((p) => p.type === type) || {}).value || "";
  const day = get("weekday");
  const hour = get("hour");
  const dayPeriod = get("dayPeriod").replace(/\./g, "").toLowerCase().replace(/m$/, "");
  if (!day || !hour) return "";
  return `${day} ${hour}${dayPeriod}`;
}

async function loadNflWeek(week) {
  const w = Number(week) || 0;
  if (weekCache.data && weekCache.week === w && Date.now() - weekCache.at < 10 * 60000) return weekCache.data;
  const url = `https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?seasontype=2&week=${encodeURIComponent(w || "")}`;
  const res = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`NFL week ${res.status}`);
  const data = await res.json();
  const playing = new Set();
  const kick = new Map();
  const matchup = new Map();
  const lockedTeams = new Set();
  const now = Date.now();
  (data.events || []).forEach((ev) => {
    const comp = (ev.competitions || [])[0] || {};
    const when = Date.parse(comp.date || ev.date || "");
    const state = String((comp.status && comp.status.type && (comp.status.type.name || comp.status.type.state)) || "").toLowerCase();
    const started = (Number.isFinite(when) && when <= now) || /in|live|halftime|end|final|status_in_progress|status_halftime|status_final/.test(state);
    const sides = (comp.competitors || []).map((side) => ({
      ab: teamKey((side.team || {}).abbreviation),
      home: String(side.homeAway || "").toLowerCase() === "home",
    })).filter((side) => side.ab);
    sides.forEach((side) => {
      playing.add(side.ab);
      if (Number.isFinite(when)) kick.set(side.ab, when);
      if (started) lockedTeams.add(side.ab);
      const opp = sides.find((other) => other.ab !== side.ab);
      if (!opp) return;
      const label = kickLabel(when);
      matchup.set(side.ab, {
        opp: opp.ab,
        home: side.home,
        kick: Number.isFinite(when) ? when : null,
        text: `${side.home ? "vs" : "@"} ${opp.ab}${label ? ` · ${label}` : ""}`,
      });
    });
  });
  // NFL has 32 teams; anything not on this week's board is on bye.
  const all = ["ARI", "ATL", "BAL", "BUF", "CAR", "CHI", "CIN", "CLE", "DAL", "DEN", "DET", "GB", "HOU", "IND", "JAX", "KC", "LAC", "LAR", "LV", "MIA", "MIN", "NE", "NO", "NYG", "NYJ", "PHI", "PIT", "SEA", "SF", "TB", "TEN", "WSH"];
  const bye = new Set(all.filter((team) => !playing.has(team)));
  const pack = { week: w, playing, kick, matchup, lockedTeams, bye };
  weekCache = { week: w, at: Date.now(), data: pack };
  return pack;
}

async function loadOwnership(season, week) {
  const key = `${season}:${week}`;
  if (ownCache.data && ownCache.key === key && Date.now() - ownCache.at < 30 * 60000) return ownCache.data;
  const filter = JSON.stringify({
    players: {
      filterStatsForCurrentSeasonScoringPeriodId: { value: [Number(week) || 0] },
      sortPercOwned: { sortPriority: 1, sortAsc: false },
      limit: 1000,
    },
  });
  const url = `https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/${encodeURIComponent(season)}/segments/0/leaguedefaults/3?view=kona_player_info&scoringPeriodId=${encodeURIComponent(week || "")}`;
  const res = await fetch(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": "Mozilla/5.0",
      "X-Fantasy-Filter": filter,
    },
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`ESPN ownership ${res.status}`);
  const data = await res.json();
  const byName = new Map();
  (data.players || []).forEach((row) => {
    const player = row.player || {};
    const name = String(player.fullName || "").trim();
    if (!name) return;
    const own = player.ownership || {};
    const pack = {
      ownPct: Number.isFinite(Number(own.percentOwned)) ? +Number(own.percentOwned).toFixed(1) : null,
      startPct: Number.isFinite(Number(own.percentStarted)) ? +Number(own.percentStarted).toFixed(1) : null,
      injury: String(player.injuryStatus || ""),
    };
    byName.set(words(name).join(" "), pack);
    byName.set(name.toLowerCase(), pack);
  });
  ownCache = { key, at: Date.now(), data: byName };
  return byName;
}

function ownershipFor(row, byName) {
  if (!byName || !byName.size) return { ownPct: null, startPct: null };
  const team = teamKey(row.team);
  if ((row.pos === "DEF" || (row.fantasy || []).includes("DEF")) && team && DST_NAME[team]) {
    const dst = byName.get(words(DST_NAME[team]).join(" ")) || byName.get(DST_NAME[team].toLowerCase());
    if (dst) return dst;
  }
  const want = words(row.name).join(" ");
  if (byName.has(want)) return byName.get(want);
  const hit = [...byName.entries()].find(([key]) => samePlayer(key, row.name));
  return hit ? hit[1] : { ownPct: null, startPct: null };
}

function starterSlots(positions) {
  return (positions || []).filter((slot) => !BENCH.has(String(slot || "").toUpperCase()));
}

function slotEligible(slot, fantasy) {
  const key = String(slot || "").toUpperCase();
  const have = (fantasy || []).map((p) => String(p).toUpperCase());
  if (FLEX[key]) return FLEX[key].some((p) => have.includes(p));
  if (FAN_POS.has(key)) return have.includes(key);
  return have.includes(key);
}

function markStatus(row, reserveIds, weekInfo) {
  const injury = String(row.injury || "");
  const status = String(row.status || "");
  const blob = `${injury} ${status}`;
  const onReserve = (reserveIds || []).includes(String(row.id));
  const ir = onReserve || /\bir\b|injured reserve|pup|nfi/i.test(blob);
  const questionable = !ir && /^questionable$/i.test(injury.trim());
  const out = !ir && !questionable && (
    /^(out|doubtful)$/i.test(injury.trim())
    || (/\bout\b|\bdoubtful\b|suspended/i.test(blob) && !/questionable|probable/i.test(injury))
  );
  const team = teamKey(row.team);
  const bye = !!(team && weekInfo && weekInfo.bye && weekInfo.bye.has(team));
  const locked = !!(team && weekInfo && weekInfo.lockedTeams && weekInfo.lockedTeams.has(team));
  const game = team && weekInfo && weekInfo.matchup ? weekInfo.matchup.get(team) : null;
  return {
    ...row,
    ir: !!ir,
    out: !!out,
    questionable: !!questionable,
    bye: !!bye,
    gameLocked: !!locked,
    opp: game ? game.opp : "",
    kick: game && game.kick != null ? game.kick : null,
    matchup: bye ? "Bye" : (game ? game.text : ""),
  };
}

function fillLineup(players, slots, opts = {}) {
  const byId = new Map((players || []).map((row) => [row.id, row]));
  const current = (opts.currentStarters || []).map(String);
  // "all" = mirror Sleeper. "locked" = hold locked starters only, then optimize. "none" = pure optimize.
  const keep = opts.keep || (opts.keepCurrent === false ? "none" : opts.keepCurrent === "locked" ? "locked" : "all");
  const allowBye = opts.allowBye !== false;
  const used = new Set();
  const start = slots.map((slot, i) => {
    if (keep === "none") return null;
    const id = current[i];
    if (!id || id === "0") return null;
    const row = byId.get(id);
    if (!row) return null;
    const locked = !!(row.gameLocked && !row.ir);
    if (keep === "locked" && !locked) return null;
    used.add(row.id);
    return { slot, ...row, start: true, locked };
  });

  // Locked bench stays on the bench — kickoff already passed, they cannot enter a slot.
  const pool = (players || [])
    .filter((row) => !used.has(row.id) && !row.ir && !row.out && !row.taxi && !row.gameLocked && (allowBye || !row.bye));
  const open = allowBye
    ? pool.filter((row) => !row.bye).concat(pool.filter((row) => row.bye))
    : pool;

  start.forEach((held, i) => {
    if (held) return;
    const slot = slots[i];
    // Mirror mode: leave Sleeper empties empty. Do not pull bench into the lineup.
    if (keep === "all") {
      start[i] = { slot, empty: true };
      return;
    }
    const eligible = open.filter((row) => !used.has(row.id) && slotEligible(slot, row.fantasy));
    const active = eligible.filter((row) => !row.bye);
    const pick = pickSameScale(active.length ? active : eligible);
    if (!pick) {
      start[i] = { slot, empty: true };
      return;
    }
    used.add(pick.id);
    start[i] = { slot, ...pick, start: true, locked: false };
  });

  const rest = (players || []).filter((row) => !used.has(row.id));
  const taxi = rest.filter((row) => row.taxi).sort((a, b) => a.name.localeCompare(b.name))
    .map((row) => ({ ...row, start: false }));
  const active = rest.filter((row) => !row.taxi);
  const sit = active.filter((row) => !row.out && !row.ir).sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .map((row) => ({ ...row, start: false }));
  const out = active.filter((row) => row.out && !row.ir).sort((a, b) => a.name.localeCompare(b.name))
    .map((row) => ({ ...row, start: false }));
  const ir = active.filter((row) => row.ir).sort((a, b) => a.name.localeCompare(b.name))
    .map((row) => ({ ...row, start: false }));
  return { start, sit, out, taxi, ir };
}

async function resolveUser(username) {
  const name = String(username || "").trim().replace(/^@/, "");
  if (!name) throw new Error("Enter a Sleeper username.");
  const user = await sleeperGet(`/user/${encodeURIComponent(name)}`);
  if (!user || !user.user_id) throw new Error("No Sleeper user with that name.");
  return { user_id: String(user.user_id), username: String(user.username || user.display_name || name), display_name: String(user.display_name || user.username || name) };
}

async function leaguesFor(userId, season) {
  const rows = await sleeperGet(`/user/${encodeURIComponent(userId)}/leagues/nfl/${encodeURIComponent(season)}`);
  return (rows || []).map((row) => ({
    league_id: String(row.league_id),
    name: String(row.name || "League"),
    status: String(row.status || ""),
    season: String(row.season || season),
    total_rosters: Number(row.total_rosters) || 0,
  }));
}

async function packRoster(leagueId, ownerId, opts = {}) {
  const key = `${leagueId}:${ownerId}`;
  const hit = rosterCache.get(key);
  // League sweep can reuse a roster for a few seconds. A lineup view always asks again.
  if (!opts.fresh && hit && Date.now() - hit.at < 20 * 1000) return hit.data;

  const [league, users, rosters, map] = await Promise.all([
    sleeperGet(`/league/${encodeURIComponent(leagueId)}`),
    sleeperGet(`/league/${encodeURIComponent(leagueId)}/users`),
    sleeperGet(`/league/${encodeURIComponent(leagueId)}/rosters`, { fresh: !!opts.fresh }),
    loadPlayers(),
  ]);
  if (!league) throw new Error("League not found.");
  const roster = (rosters || []).find((row) => String(row.owner_id) === String(ownerId));
  if (!roster) throw new Error("That user is not on this league roster.");
  const owner = (users || []).find((row) => String(row.user_id) === String(ownerId));
  const slots = starterSlots(league.roster_positions);
  const ids = [...new Set([...(roster.players || []), ...(roster.starters || []), ...(roster.reserve || []), ...(roster.taxi || [])].filter(Boolean))];
  const players = ids.map((id) => playerRow(id, map)).filter(Boolean);
  const taken = new Set();
  (rosters || []).forEach((row) => {
    [...(row.players || []), ...(row.reserve || []), ...(row.starters || []), ...(row.taxi || [])].forEach((id) => {
      if (id && id !== "0") taken.add(String(id));
    });
  });
  const data = {
    league: {
      league_id: String(league.league_id),
      name: String(league.name || "League"),
      season: String(league.season || ""),
      status: String(league.status || ""),
      roster_positions: league.roster_positions || [],
      scoring_settings: league.scoring_settings || {},
      dynasty: Number(league.settings && league.settings.type) === 2,
      taxiYears: Number(league.settings && league.settings.taxi_years) || 0,
      reserve: {
        out: Number(league.settings && league.settings.reserve_allow_out) === 1,
        doubtful: Number(league.settings && league.settings.reserve_allow_doubtful) === 1,
        sus: Number(league.settings && league.settings.reserve_allow_sus) === 1,
        na: Number(league.settings && league.settings.reserve_allow_na) === 1,
        dnr: Number(league.settings && league.settings.reserve_allow_dnr) === 1,
        cov: Number(league.settings && league.settings.reserve_allow_cov) === 1,
      },
      slots,
    },
    owner: {
      user_id: String(ownerId),
      display_name: String((owner && (owner.display_name || owner.username)) || ownerId),
      team_name: String((owner && owner.metadata && owner.metadata.team_name) || ""),
    },
    roster: {
      roster_id: roster.roster_id,
      starters: (roster.starters || []).filter(Boolean).map(String),
      reserve: (roster.reserve || []).filter(Boolean).map(String),
      taxi: (roster.taxi || []).filter(Boolean).map(String),
      players,
      taken: [...taken],
    },
    note: "Roster is not saved. Pull again anytime.",
  };
  rosterCache.set(key, { at: Date.now(), data });
  return data;
}

async function sleeper(query) {
  const state = await nflState();
  const season = String(query.season || state.league_season || state.season || new Date().getFullYear());
  const week = fantasyWeek(state) || null;
  const user = await resolveUser(query.user || query.username);
  const leagues = await leaguesFor(user.user_id, season);
  if (!query.league && !query.leagueId) {
    return { sport: "NFL", season, week, user, leagues, note: "Roster is not saved." };
  }
  const leagueId = String(query.league || query.leagueId || "");
  if (!leagues.some((row) => row.league_id === leagueId) && !query.ownerId) {
    // Still allow direct league id if they pasted one and own a roster there.
  }
  const packed = await packRoster(leagueId, query.ownerId || user.user_id, { fresh: !!query.fresh });
  return { sport: "NFL", season, week, user, leagues, ...packed };
}

function clearCaches() {
  rosterCache.clear();
  takenCache.clear();
  weekCache = { week: 0, at: 0, data: null };
  projCache = { key: "", at: 0, data: null };
  statsCache = { key: "", at: 0, data: null };
  ownCache = { key: "", at: 0, data: null };
  vegasPeopleCache = { at: 0, people: null };
}

function benchCanFill(slot, holder, scored, startIds) {
  return (scored || []).some((row) => {
    if (!row || !row.id || startIds.has(String(row.id))) return false;
    if (holder && String(row.id) === String(holder.id)) return false;
    if (row.ir || row.out || row.bye || row.taxi || row.gameLocked) return false;
    return slotEligible(slot, row.fantasy);
  });
}

function pickupHoles(lineupStart, slots, scored) {
  const startIds = new Set((lineupStart || []).filter((row) => row && row.id && !row.empty).map((row) => String(row.id)));
  const holes = [];
  const seen = new Set();
  (slots || []).forEach((slot, i) => {
    const row = (lineupStart || [])[i];
    const empty = !row || row.empty;
    const dead = row && !row.empty && (row.bye || (row.out && !row.gameLocked));
    if (!empty && !dead) return;
    if (benchCanFill(slot, dead ? row : null, scored, startIds)) return;
    if (seen.has(slot)) return;
    seen.add(slot);
    const who = dead ? row.name : "";
    const why = empty
      ? `Your ${slot} slot is empty and nobody on your bench can fill it.`
      : `${who} is ${row.bye ? "on bye" : "out"} at ${slot}, and nobody on your bench can fill it.`;
    holes.push({ slot, why, holding: who || null });
  });
  return holes;
}

function pickupOptions(slot, map, taken, scoring, projections, weekInfo, limit = 8) {
  const takenSet = taken instanceof Set ? taken : new Set(taken || []);
  const bye = (weekInfo && weekInfo.bye) || new Set();
  const rows = [];
  Object.keys(projections || {}).forEach((id) => {
    if (takenSet.has(String(id))) return;
    const base = playerRow(id, map);
    if (!base || !slotEligible(slot, base.fantasy)) return;
    const team = teamKey(base.team);
    if (team && bye.has(team)) return;
    if (base.injury && /^(out|ir|pup|suspended)$/i.test(String(base.injury).trim())) return;
    const pts = sleeperPts(projections[id], scoring);
    if (pts == null || pts < 0.5) return;
    rows.push({
      id: base.id,
      name: base.name,
      pos: base.pos || (base.fantasy || [])[0] || "",
      team: base.team || "",
      sleeperPts: pts,
    });
  });
  return rows.sort((a, b) => b.sleeperPts - a.sleeperPts || a.name.localeCompare(b.name)).slice(0, limit);
}

async function loadLineupContext(season, week, board) {
  const weekInfo = await loadNflWeek(week).catch(() => ({ bye: new Set(), lockedTeams: new Set(), playing: new Set(), matchup: new Map() }));
  const [projections, weekStats, ownership, peopleBook, map] = await Promise.all([
    loadProjections(season, week).catch(() => ({})),
    loadWeekStats(season, week).catch(() => ({})),
    loadOwnership(season, week).catch(() => new Map()),
    require("./choose-api").chooseBet({ list: "lookup", when: "slate", sports: ["NFL"] }, board).catch(() => ({ people: [] })),
    loadPlayers().catch(() => ({})),
  ]);
  const games = peopleBook && peopleBook.pack === 1 && Array.isArray(peopleBook.games) ? peopleBook.games : null;
  const people = ((peopleBook && peopleBook.people) || []).filter((person) => person.kind === "player").map((person) => ({
    ...person,
    bets: (person.bets || []).map((bet) => {
      if (!games || !Array.isArray(bet)) return bet;
      const game = games[bet[2]] || ["", "", ""];
      return { label: bet[0], odds: bet[1], match: game[0], sport: game[1], kickoff: game[2], market: bet[3] || "" };
    }),
  }));
  return { weekInfo, projections, weekStats, ownership, people, map };
}

function tagLabel(word, count) {
  return count > 1 ? `${word} ${count}` : word;
}

function etDay(ms) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(ms);
}

function kickSoon(kick, now) {
  const at = Number(kick);
  if (!Number.isFinite(at)) return "";
  if (at > now) {
    if (at - now <= 60 * 60 * 1000) return "now";
    return etDay(at) === etDay(now) ? "today" : "";
  }
  if (now - at <= 4 * 60 * 60 * 1000 && etDay(at) === etDay(now)) return "now";
  return "";
}

function gameName(row) {
  const team = String((row && row.team) || "").toUpperCase();
  const match = String((row && row.matchup) || "");
  const hit = match.match(/^(vs|@)\s+([A-Z]{2,3})/);
  if (!team || !hit) return "";
  return hit[1] === "vs" ? `${hit[2]} @ ${team}` : `${team} @ ${hit[2]}`;
}

function playingGames(rows, when, now) {
  return [...new Set((rows || []).filter((row) => kickSoon(row && row.kick, now) === when).map(gameName).filter(Boolean))];
}

function irEligible(row, allow) {
  const inj = String((row && row.injury) || "").toLowerCase();
  const status = String((row && row.status) || "").toLowerCase();
  const blob = `${inj} ${status}`;
  if (/\bir\b|pup|nfi/.test(blob)) return true;
  const ok = allow || {};
  if (ok.out && inj === "out") return true;
  if (ok.doubtful && inj === "doubtful") return true;
  if (ok.sus && /susp/.test(blob)) return true;
  if (ok.na && (status === "inactive" || status === "na" || inj === "na")) return true;
  if (ok.dnr && /dnr/.test(blob)) return true;
  if (ok.cov && /cov/.test(blob)) return true;
  return false;
}

function countsOnRoster(row, pack) {
  const id = String(row && row.id || "");
  if (!id) return false;
  const reserve = new Set(((pack.roster && pack.roster.reserve) || []).map(String));
  const taxi = new Set(((pack.roster && pack.roster.taxi) || []).map(String));
  const taxiYears = Number(pack.league && pack.league.taxiYears) || 0;
  if (taxi.has(id) && (row.years == null || row.years <= taxiYears)) return false;
  if (reserve.has(id) && irEligible(row, pack.league && pack.league.reserve)) return false;
  return true;
}

function rosterDrops(pack, players, protectIds) {
  const positions = (pack.league && pack.league.roster_positions) || [];
  const spots = positions.filter((slot) => !/^(IR|TAXI)$/i.test(String(slot || ""))).length;
  if (!spots) return [];
  const active = (players || []).filter((row) => row && row.id && countsOnRoster(row, pack));
  const over = active.length - spots;
  if (over <= 0) return [];
  // This week's points are not a dynasty cut. A zero projection is how Drake Maye got named.
  if (pack.league && pack.league.dynasty) return [{ dynasty: true, over }];
  const protect = protectIds || new Set();
  const pts = (row) => {
    const n = Number(row.rankScore != null ? row.rankScore : row.sleeperPts != null ? row.sleeperPts : row.pts);
    return Number.isFinite(n) ? n : 0;
  };
  // A bye scores 0 this week. That is not a reason to cut the player.
  let pool = active.filter((row) => !protect.has(String(row.id)) && !row.bye);
  if (pool.length < over) pool = active.filter((row) => !protect.has(String(row.id)));
  if (pool.length < over) pool = active.filter((row) => !row.bye);
  if (pool.length < over) pool = active;
  pool.sort((a, b) => pts(a) - pts(b) || String(a.name).localeCompare(String(b.name)));
  return pool.slice(0, over).map((row) => ({
    id: String(row.id),
    name: row.name,
    pos: row.pos || "",
    pts: +pts(row).toFixed(1),
  }));
}

function actionTags(result) {
  const tags = [];
  if ((result.drops || []).length) tags.push({ id: "drop", label: result.drops.length > 1 ? `Drop ${result.drops.length}` : "Drop" });
  const active = [...(result.start || []), ...(result.sit || [])].filter((row) => row && row.id && !row.empty && !row.bye && !row.ir && !row.out);
  const sits = (result.start || []).filter((row) => row && row.id && !row.empty && row.shouldStart === false && !(row.locked || row.gameLocked));
  const starts = (result.sit || []).filter((row) => row && row.id && row.shouldStart === true);
  const nowMs = Date.now();
  const soon = [...sits, ...starts].map((row) => kickSoon(row.kick, nowMs));
  const nowCount = soon.filter((id) => id === "now").length;
  const todayCount = soon.filter((id) => id === "today").length;
  const games = playingGames(active, "now", nowMs);
  const later = playingGames(active, "today", nowMs);
  if (!nowCount) games.forEach((label) => tags.push({ id: "game", label }));
  if (!todayCount && !games.length) later.forEach((label) => tags.push({ id: "later", label }));
  const pickupCount = (result.pickups || []).length;
  if (starts.length || sits.length) tags.push({ id: "change", label: "Change" });
  if (pickupCount) tags.push({ id: "pickup", label: tagLabel("Pickup", pickupCount) });
  return tags;
}

function buildLineup(pack, ctx) {
  const weekInfo = ctx.weekInfo;
  const projections = ctx.projections || {};
  const weekStats = ctx.weekStats || {};
  const ownership = ctx.ownership || new Map();
  const people = ctx.people || [];
  const scoring = (pack.league && pack.league.scoring_settings) || {};
  const reserveIds = ((pack.roster && pack.roster.reserve) || []).map(String);
  const taxiIds = new Set(((pack.roster && pack.roster.taxi) || []).map(String));

  const scored = ((pack.roster && pack.roster.players) || []).map((row) => {
    const person = findPerson(people, row.name) || { name: row.name, bets: [] };
    const pos = row.pos || (row.fantasy || [])[0];
    const marked = projectPlayer({ ...person, name: row.name }, scoring, pos);
    const status = markStatus({ ...row, taxi: taxiIds.has(String(row.id)) }, reserveIds, weekInfo);
    const owned = ownershipFor(row, ownership);
    const teamId = teamKey(row.team);
    // Week stats keyed by team are the defense. A skill player with no line did not play.
    const defense = row.pos === "DEF" || (row.fantasy || []).includes("DEF");
    const proj = projections[row.id] || (defense ? projections[teamId] : null) || null;
    const played = weekStats[row.id] || weekStats[String(row.id)] || (defense ? weekStats[teamId] : null) || null;
    let sleeperScore = sleeperPts(proj, scoring);
    let livePts = hasPlayed(played) ? sleeperPts(played, scoring) : null;
    let score = marked.score;
    let stats = marked.stats;
    const why = [...(marked.why || [])];
    // Vegas does not price return yards. Fold Sleeper KR/PR into the card when the league scores them.
    let returnPts = 0;
    if (livePts == null && !status.bye && !status.ir) {
      const folded = foldReturnStats(stats, proj, scoring);
      stats = folded.stats;
      returnPts = folded.returnPts;
      if (returnPts) {
        score = +(score + returnPts).toFixed(1);
        why.push(...folded.why);
      }
    }
    // Locked / already in the box score: show real fantasy points, not a cut projection.
    if (livePts != null) {
      const liveStats = statsFromActual(played, pos, scoring);
      if (liveStats) stats = liveStats;
      why.unshift(`Live: ${livePts} fantasy pts`);
    } else if (status.bye) {
      score = 0;
      sleeperScore = sleeperScore == null ? null : 0;
      livePts = null;
      why.unshift("Bye week");
    } else if (status.ir) {
      score = 0;
      sleeperScore = sleeperScore == null ? null : 0;
      why.unshift(`${row.injury || "IR"} — no play`);
    } else if (status.out) {
      score = Math.min(score, 1.5);
      if (sleeperScore != null) sleeperScore = Math.min(sleeperScore, 1.5);
      why.unshift(`${row.injury || row.status || "Out"} — projection cut`);
    }
    const vegasReady = (stats || []).some((stat) => stat && stat.have && stat.from !== "sleeper");
    // Thin Vegas (no props) was ranking studs like Moore near 0 and sitting them. Use Sleeper then.
    // rankFrom marks that fill so a Sleeper number is not later subtracted from a Vegas number.
    let rankScore = score;
    let rankFrom = "vegas";
    if (status.bye || status.ir) rankScore = 0;
    else if (livePts != null) { rankScore = livePts; rankFrom = "live"; }
    else if (!vegasReady && sleeperScore != null) { rankScore = sleeperScore; rankFrom = "sleeper"; }
    else if (vegasReady && sleeperScore != null && score < sleeperScore * 0.35 && sleeperScore >= 6) { rankScore = sleeperScore; rankFrom = "sleeper"; }
    else if (returnPts && sleeperScore != null && sleeperScore > score) { rankScore = sleeperScore; rankFrom = "sleeper"; }
    return {
      ...row,
      ...marked,
      ...status,
      stats,
      score,
      rankScore,
      rankFrom,
      sleeperPts: sleeperScore,
      livePts,
      ownPct: owned.ownPct,
      startPct: owned.startPct,
      why: why.slice(0, 6),
    };
  });

  const slots = pack.league.slots || [];
  const currentIds = pack.roster.starters || [];
  // Columns never move: exact Sleeper lineup + bench.
  const lineup = fillLineup(scored, slots, { currentStarters: currentIds, keep: "all" });
  // Recommendation keeps locked starters put, then fills the rest (no bye starts).
  const optimal = fillLineup(scored, slots, { currentStarters: currentIds, keep: "locked", allowBye: false });
  const swaps = suggestSwaps(optimal.start, currentIds, scored);
  const recommendIds = new Set(
    (optimal.start || [])
      .filter((row) => row && row.id && !row.empty && !row.bye)
      .map((row) => String(row.id))
  );
  const currentStartSet = new Set((currentIds || []).filter((id) => id && id !== "0").map(String));
  const markRec = (row) => {
    if (!row || !row.id) return row;
    let shouldStart = recommendIds.has(String(row.id));
    if (row.bye || row.ir || row.taxi) shouldStart = false;
    if (row.out && !(row.locked || row.gameLocked)) shouldStart = false;
    // Already locked on the bench — cannot start them now.
    if (row.gameLocked && !currentStartSet.has(String(row.id))) shouldStart = false;
    return { ...row, shouldStart };
  };
  const holes = pickupHoles(lineup.start, slots, scored);
  const map = ctx.map || {};
  const taken = new Set((pack.roster && pack.roster.taken) || []);
  const pickups = holes.map((hole) => ({
    slot: hole.slot,
    why: hole.why,
    holding: hole.holding,
    options: pickupOptions(hole.slot, map, taken, scoring, projections, weekInfo, 8),
  })).filter((row) => row.options.length || row.why);
  return {
    players: scored.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name)),
    start: (lineup.start || []).map(markRec),
    sit: (lineup.sit || []).map(markRec),
    out: (lineup.out || []).map(markRec),
    taxi: (lineup.taxi || []).map(markRec),
    ir: (lineup.ir || []).map(markRec),
    swaps,
    pickups,
    drops: rosterDrops(pack, scored, recommendIds),
  };
}

async function startSit(body, board) {
  const pack = await sleeper({
    user: body.user || body.username,
    league: body.league || body.leagueId,
    ownerId: body.ownerId,
    season: body.season,
    fresh: true,
  });
  const received = new Date().toISOString();
  const lineup = buildLineup(pack, await loadLineupContext(pack.season, pack.week, board));
  return {
    sport: pack.sport || "NFL",
    season: pack.season,
    week: pack.week,
    user: pack.user,
    league: pack.league,
    owner: pack.owner,
    note: pack.note,
    received,
    method: "Your Sleeper lineup stays put. Red Sit / green Start tags tell you what to change.",
    ...lineup,
  };
}

async function mapPool(items, limit, fn) {
  const out = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const i = cursor;
      cursor += 1;
      out[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return out;
}

async function leagueCheck(body, board) {
  if (body && (body.refresh || body.reload)) clearCaches();
  const state = await nflState();
  const season = String((body && body.season) || state.league_season || state.season || new Date().getFullYear());
  const week = fantasyWeek(state) || null;
  const user = await resolveUser((body && (body.user || body.username)) || "");
  const leagues = await leaguesFor(user.user_id, season);
  const live = leagues.some((row) => seasonOn(row.status));
  const ctx = live ? await loadLineupContext(season, week, board) : null;
  const only = String((body && body.leagueId) || "");
  const list = only ? leagues.filter((row) => row.league_id === only) : leagues;
  const rows = await mapPool(list, 3, async (league) => {
    if (!seasonOn(league.status)) {
      return { league_id: league.league_id, name: league.name, ok: true, skip: true, tags: [], status: league.status };
    }
    try {
      const pack = await packRoster(league.league_id, user.user_id, { fresh: true });
      const tags = actionTags(buildLineup(pack, ctx));
      return { league_id: league.league_id, name: league.name, ok: tags.length === 0, tags, status: league.status };
    } catch (error) {
      return {
        league_id: league.league_id,
        name: league.name,
        ok: false,
        tags: [{ id: "miss", label: "Check failed" }],
        error: String((error && error.message) || error),
        status: league.status,
      };
    }
  });
  return { user, season, week, leagues: rows };
}

function teamName(user) {
  const named = user && user.metadata && String(user.metadata.team_name || "").trim();
  return named || (user && user.display_name) || "Opponent";
}

function erf(x) {
  const sign = Math.sign(x);
  const a = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * a);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a);
  return sign * y;
}

function winPct(mine, opp) {
  if (!Number.isFinite(mine) || !Number.isFinite(opp)) return null;
  const z = (mine - opp) / 18;
  const p = 0.5 * (1 + erf(z / Math.SQRT2));
  return Math.round(Math.min(99, Math.max(1, p * 100)));
}

function sideScore(matchup, scoring, projections, stats) {
  const starters = (matchup && matchup.starters) || [];
  const got = (matchup && matchup.starters_points) || [];
  let now = Number(matchup && matchup.points);
  if (!Number.isFinite(now)) now = got.reduce((sum, n) => sum + (Number(n) || 0), 0);
  let proj = 0;
  let used = false;
  const byId = (matchup && matchup.players_points) || {};
  starters.forEach((id, i) => {
    if (!id || id === "0") return;
    used = true;
    const actual = byId[id] != null ? Number(byId[id]) : Number(got[i]);
    if (hasPlayed(stats && stats[id]) && Number.isFinite(actual)) proj += actual;
    else {
      const p = sleeperPts(projections && projections[id], scoring);
      proj += Number.isFinite(p) ? p : (Number.isFinite(actual) ? actual : 0);
    }
  });
  if (!used) proj = now;
  return { pts: +now.toFixed(1), proj: +proj.toFixed(1) };
}

function rosterPoints(settings) {
  const whole = Number(settings && settings.fpts) || 0;
  const dec = Number(settings && settings.fpts_decimal) || 0;
  return whole + (dec > 0 && dec < 1 ? dec : dec / 100);
}

function playoffOdds(rosters, mineId, league) {
  const spots = Number(league && league.settings && league.settings.playoff_teams) || 0;
  const start = Number(league && league.settings && league.settings.playoff_week_start) || 0;
  // A median league records a second win or loss each week. Points are still once a week.
  const perWeek = Number(league && league.settings && league.settings.league_average_match) === 1 ? 2 : 1;
  const season = start > 1 ? (start - 1) * perWeek : 0;
  const teams = (rosters || []).map((row) => {
    const bag = row.settings || {};
    const wins = Number(bag.wins) || 0;
    const losses = Number(bag.losses) || 0;
    const ties = Number(bag.ties) || 0;
    const played = wins + losses + ties;
    const pf = rosterPoints(bag);
    const weeks = perWeek > 1 ? played / perWeek : played;
    const left = season ? Math.max(0, season - played) : 0;
    return { id: row.roster_id, wins, losses, ties, pf, played, left, ppg: weeks ? pf / weeks : 0 };
  });
  const mine = teams.find((row) => row.id === mineId);
  if (!mine) return null;
  const record = mine.ties ? `${mine.wins}-${mine.losses}-${mine.ties}` : `${mine.wins}-${mine.losses}`;
  if (!spots) return { record, playoff: null };
  if (!mine.left && teams.every((row) => !row.left)) {
    const ranked = teams.slice().sort((a, b) => b.wins - a.wins || b.ties - a.ties || b.pf - a.pf);
    const place = ranked.findIndex((row) => row.id === mineId);
    return { record, playoff: place >= 0 && place < spots ? 99 : 1 };
  }
  const avg = teams.reduce((sum, row) => sum + row.ppg, 0) / (teams.length || 1);
  teams.forEach((row) => {
    const z = (row.ppg - avg) / (18 * Math.SQRT2);
    const p = 0.5 * (1 + erf(z));
    row.p = Math.min(0.82, Math.max(0.18, p));
  });
  const trials = 600;
  let made = 0;
  for (let n = 0; n < trials; n += 1) {
    const table = teams.map((row) => {
      let extra = 0;
      for (let g = 0; g < row.left; g += 1) if (Math.random() < row.p) extra += 1;
      return { id: row.id, wins: row.wins + extra, pf: row.pf };
    });
    table.sort((a, b) => b.wins - a.wins || b.pf - a.pf);
    if (table.findIndex((row) => row.id === mineId) < spots) made += 1;
  }
  return { record, playoff: Math.round(Math.min(99, Math.max(1, (made / trials) * 100))) };
}

const LINE_SCORE = { pass_yd: 0.04, pass_td: 4, rush_yd: 0.1, rush_td: 6, rec: 1, rec_yd: 0.1, rec_td: 6 };
let vegasPeopleCache = { at: 0, people: null };

function vegasLine(person, pos) {
  const marked = projectPlayer(person || { bets: [] }, LINE_SCORE, pos);
  return (marked.stats || [])
    .filter((row) => row && row.have && Number(row.amount) > 0.04)
    .map((row) => ({ key: row.key, amount: row.amount }));
}

function stampLines(list, people) {
  (list || []).forEach((player) => {
    const person = findPerson(people, player.name);
    if (!person) return;
    const lines = vegasLine(person, player.pos);
    if (lines.length) player.lines = lines;
  });
}

async function loadVegasPeople(board) {
  if (vegasPeopleCache.people && Date.now() - vegasPeopleCache.at < 5 * 60 * 1000) return vegasPeopleCache.people;
  const peopleBook = await require("./choose-api").chooseBet({ list: "lookup", when: "slate", sports: ["NFL"] }, board || {}).catch(() => null);
  const games = peopleBook && peopleBook.pack === 1 && Array.isArray(peopleBook.games) ? peopleBook.games : null;
  const people = ((peopleBook && peopleBook.people) || []).filter((person) => person.kind === "player").map((person) => ({
    name: person.name,
    bets: (person.bets || []).map((bet) => {
      if (!games || !Array.isArray(bet)) return bet;
      const game = games[bet[2]] || ["", "", ""];
      return { label: bet[0], odds: bet[1], match: game[0], sport: game[1], kickoff: game[2], market: bet[3] || "" };
    }),
  }));
  if (people.length) vegasPeopleCache = { at: Date.now(), people };
  return people;
}

function sideNames(ids, map, kicks) {
  const seen = new Set();
  const out = [];
  (ids || []).forEach((id) => {
    const key = String(id || "");
    if (!key || key === "0" || seen.has(key)) return;
    seen.add(key);
    const row = playerRow(key, map);
    const team = teamKey(row.team);
    const defense = row.pos === "DEF" || (row.fantasy || []).includes("DEF");
    const dst = defense && DST_NAME[team] ? DST_NAME[team].replace(/ D\/ST$/, "") : "";
    const injury = String(row.injury || "");
    const kick = kicks && team ? kicks.get(team) : null;
    out.push({
      id: key,
      name: dst || row.name,
      pos: row.pos || "",
      team,
      kick: Number.isFinite(kick) ? kick : null,
      when: Number.isFinite(kick) ? rootWindow(kick) : "",
      out: /^(out|doubtful|ir|pup|suspended)$/i.test(injury.trim()),
    });
  });
  return out;
}

let matchupCache = { key: "", at: 0, data: null };

async function matchups(body, board) {
  const state = await nflState();
  const season = String((body && body.season) || state.league_season || state.season || new Date().getFullYear());
  const week = fantasyWeek(state) || null;
  const user = await resolveUser((body && (body.user || body.username)) || "");
  const key = `kick|${user.user_id}:${season}:${week}`;
  const only = String((body && body.leagueId) || "");
  const fresh = !!(body && (body.fresh || only));
  if (!fresh && matchupCache.data && matchupCache.key === key && Date.now() - matchupCache.at < 90 * 1000) return matchupCache.data;
  const leagues = await leaguesFor(user.user_id, season);
  const live = week && leagues.some((row) => seasonOn(row.status));
  const projections = live ? await loadProjections(season, week).catch(() => ({})) : {};
  const stats = live ? await loadWeekStats(season, week).catch(() => ({})) : {};
  const names = live ? await loadPlayers().catch(() => ({})) : {};
  const weekInfo = live ? await loadNflWeek(week).catch(() => null) : null;
  const kicks = weekInfo && weekInfo.kick;
  const people = live ? await loadVegasPeople(board) : [];
  const list = only ? leagues.filter((row) => row.league_id === only) : leagues;
  const rows = await mapPool(list, 3, async (league) => {
    if ((league.status !== "in_season" && league.status !== "post_season") || !week) {
      return { league_id: league.league_id, name: league.name, skip: true };
    }
    try {
      const [settings, users, rosters, games] = await Promise.all([
        sleeperGet(`/league/${encodeURIComponent(league.league_id)}`),
        sleeperGet(`/league/${encodeURIComponent(league.league_id)}/users`),
        sleeperGet(`/league/${encodeURIComponent(league.league_id)}/rosters`, { fresh }),
        sleeperGet(`/league/${encodeURIComponent(league.league_id)}/matchups/${week}`, { fresh }),
      ]);
      const mine = (rosters || []).find((row) => String(row.owner_id) === String(user.user_id));
      const mineGame = mine && (games || []).find((row) => row.roster_id === mine.roster_id);
      const oppGame = mineGame && mineGame.matchup_id != null
        ? (games || []).find((row) => row.matchup_id === mineGame.matchup_id && row.roster_id !== mine.roster_id)
        : null;
      const standing = playoffOdds(rosters, mine && mine.roster_id, settings);
      const season = { record: standing && standing.record, playoff: standing && standing.playoff };
      const startWeek = Number(settings && settings.settings && settings.settings.playoff_week_start) || 0;
      if (!mineGame || !oppGame) return { league_id: league.league_id, name: league.name, bye: true, playoffBye: !!(startWeek && week >= startWeek), ...season };
      const oppRoster = (rosters || []).find((row) => row.roster_id === oppGame.roster_id);
      const oppUser = oppRoster && (users || []).find((row) => String(row.user_id) === String(oppRoster.owner_id));
      const scoring = (settings && settings.scoring_settings) || {};
      const starters = (mine.starters || []).filter((id) => id && id !== "0").map(String);
      const mineLine = starters.length ? { ...mineGame, starters } : mineGame;
      const me = sideScore(mineLine, scoring, projections, stats);
      const them = sideScore(oppGame, scoring, projections, stats);
      const rootFor = sideNames(mineLine.starters, names, kicks);
      const rootAgainst = sideNames(oppGame.starters, names, kicks);
      stampLines(rootFor, people);
      stampLines(rootAgainst, people);
      return {
        league_id: league.league_id,
        name: league.name,
        opponent: teamName(oppUser),
        pts: me.pts,
        proj: me.proj,
        oppPts: them.pts,
        oppProj: them.proj,
        win: winPct(me.proj, them.proj),
        rootFor,
        rootAgainst,
        ...season,
      };
    } catch (error) {
      return { league_id: league.league_id, name: league.name, error: String((error && error.message) || error) };
    }
  });
  const data = { user, season, week, leagues: rows };
  if (only && matchupCache.data && matchupCache.key === key) {
    const rest = (matchupCache.data.leagues || []).filter((row) => row.league_id !== only);
    matchupCache = { key, at: Date.now(), data: { ...matchupCache.data, leagues: rest.concat(rows) } };
  } else if (!only) matchupCache = { key, at: Date.now(), data };
  return data;
}

function playerHits(map, query) {
  const q = words(query).join(" ");
  if (q.length < 2) return [];
  const hits = [];
  Object.entries(map || {}).forEach(([id, row]) => {
    if (!row || typeof row !== "object") return;
    const positions = Array.isArray(row.fantasy_positions) ? row.fantasy_positions : [];
    const pos = positions.find((item) => FAN_POS.has(item)) || (FAN_POS.has(row.position) ? row.position : "");
    if (!pos) return;
    const full = words(row.full_name || `${row.first_name || ""} ${row.last_name || ""}`).join(" ");
    const first = words(row.first_name).join(" ");
    const last = words(row.last_name).join(" ");
    if (!full) return;
    let rank = 4;
    if (full === q) rank = 0;
    else if (q.includes(" ")) rank = full.startsWith(q) ? 1 : 4;
    else if (last === q) rank = 1;
    else if (first === q) rank = 2;
    else if (full.startsWith(q)) rank = 3;
    if (rank === 4) return;
    hits.push({
      id: String(id),
      name: [row.first_name, row.last_name].filter(Boolean).join(" ").trim() || String(row.full_name || id),
      pos,
      team: String(row.team || ""),
      rank,
      onTeam: row.team ? 0 : 1,
      search: Number(row.search_rank) || 99999,
    });
  });
  hits.sort((a, b) => a.rank - b.rank || a.onTeam - b.onTeam || a.search - b.search || a.name.localeCompare(b.name));
  const exact = hits.filter((row) => row.rank === 0);
  const teamed = exact.filter((row) => row.onTeam === 0);
  const picked = teamed.length === 1 ? teamed : exact.length === 1 ? exact : hits.length === 1 ? hits : hits.slice(0, 6);
  return picked.map((row) => ({ id: row.id, name: row.name, pos: row.pos, team: row.team }));
}

async function takenIds(leagueId) {
  const hit = takenCache.get(leagueId);
  if (hit && Date.now() - hit.at < 60000) return hit.ids;
  const rosters = await sleeperGet(`/league/${encodeURIComponent(leagueId)}/rosters`);
  const ids = new Set();
  (rosters || []).forEach((row) => {
    [...(row.players || []), ...(row.reserve || []), ...(row.taxi || [])].forEach((id) => {
      if (id && id !== "0") ids.add(String(id));
    });
  });
  takenCache.set(leagueId, { at: Date.now(), ids });
  return ids;
}

async function playerFree(query) {
  const name = String((query && query.name) || "").trim();
  const user = await resolveUser(query && (query.user || query.username));
  const state = await nflState();
  const season = String(state.league_season || state.season || new Date().getFullYear());
  const leagues = await leaguesFor(user.user_id, season);
  const map = await loadPlayers();
  let id = String((query && query.id) || "");
  if (!id) {
    const matches = playerHits(map, name);
    if (matches.length !== 1) return { player: null, matches, leagues: [] };
    id = matches[0].id;
  }
  const player = playerRow(id, map);
  if (!player || !map[id]) throw new Error("No player with that name.");
  const rows = await Promise.all(leagues.map(async (league) => {
    const ids = await takenIds(league.league_id);
    return { league_id: league.league_id, available: !ids.has(String(id)) };
  }));
  return {
    player: { id: player.id, name: player.name, pos: player.pos, team: player.team },
    matches: [],
    leagues: rows.filter((row) => row.available),
  };
}

function wireFamily(pos) {
  const key = String(pos || "").toUpperCase();
  if (["RB", "WR", "TE"].includes(key)) return "FLEX";
  return key;
}

function wireRank(row) {
  const n = Number(row && row.rank);
  return Number.isFinite(n) && n > 0 && n < 9000 ? n : null;
}

function wireDrop(add, mine, used, dynasty) {
  const family = wireFamily(add.pos);
  const cap = dynasty && dynasty.taxiYears > 0 ? dynasty.taxiYears : 2;
  const pool = mine.filter((row) => {
    if (used.has(row.id) || row.ir || row.taxi || row.bye || (row.starter && row.locked)) return false;
    if (row.pts == null || wireFamily(row.pos) !== family) return false;
    if (!dynasty) return true;
    if (row.starter) return false;
    if (row.years != null && row.years <= cap) return false;
    if (add.years != null && row.years != null && add.years > row.years) return false;
    const dropRank = wireRank(row);
    const addRank = wireRank(add);
    if (dropRank != null && addRank != null && dropRank + 150 < addRank) return false;
    return true;
  });
  pool.sort((a, b) => a.pts - b.pts || Number(a.starter) - Number(b.starter));
  return pool[0] || null;
}

function wireMoves(pack, projections, weekInfo, map) {
  const scoring = (pack.league && pack.league.scoring_settings) || {};
  const dynasty = pack.league && pack.league.dynasty ? { taxiYears: Number(pack.league.taxiYears) || 0 } : null;
  const bye = (weekInfo && weekInfo.bye) || new Set();
  const lockedTeams = (weekInfo && weekInfo.lockedTeams) || new Set();
  const starters = new Set((pack.roster.starters || []).filter((id) => id && id !== "0").map(String));
  const reserve = new Set((pack.roster.reserve || []).map(String));
  const taxi = new Set((pack.roster.taxi || []).map(String));
  const taken = new Set((pack.roster.taken || []).map(String));
  const spots = (pack.league.roster_positions || []).filter((slot) => !/^(IR|TAXI)$/i.test(String(slot || "")));
  const held = (pack.roster.players || []).filter((row) => row && row.id && !reserve.has(String(row.id)) && !taxi.has(String(row.id)));
  let room = Math.max(0, spots.length - held.length);
  const mine = held.map((row) => {
    const team = teamKey(row.team);
    const defense = row.pos === "DEF" || (row.fantasy || []).includes("DEF");
    const proj = projections[row.id] || (defense ? projections[team] : null);
    return {
      id: String(row.id),
      name: row.name,
      pos: row.pos || (row.fantasy || [])[0] || "",
      team: row.team || "",
      pts: sleeperPts(proj, scoring),
      bye: !!(team && bye.has(team)),
      starter: starters.has(String(row.id)),
      locked: !!(team && lockedTeams.has(team)),
      years: row.years,
      rank: row.rank,
      ir: false,
      taxi: false,
    };
  });
  const adds = [];
  Object.keys(projections || {}).forEach((id) => {
    if (taken.has(String(id))) return;
    const base = playerRow(id, map);
    if (!base || !base.pos) return;
    if (!base.team && base.pos !== "DEF") return;
    if (!(pack.league.slots || []).some((slot) => slotEligible(slot, base.fantasy.length ? base.fantasy : [base.pos]))) return;
    const team = teamKey(base.team);
    if (team && bye.has(team)) return;
    if (/^(out|doubtful|ir|pup|suspended)$/i.test(String(base.injury || "").trim())) return;
    const pts = sleeperPts(projections[id], scoring);
    if (pts == null || pts < 4) return;
    adds.push({ id: base.id, name: base.name, pos: base.pos, team: base.team || "", pts, years: base.years, rank: base.rank });
  });
  const ranked = adds.map((add) => {
    const drop = wireDrop(add, mine, new Set(), dynasty);
    if (!drop) return null;
    const gain = add.pts - drop.pts;
    if (gain < 3 || (drop.starter && gain < 6)) return null;
    return { add, gain };
  }).filter(Boolean).sort((a, b) => b.gain - a.gain || b.add.pts - a.add.pts);
  const used = new Set();
  const moves = [];
  ranked.forEach((row) => {
    if (moves.length >= 4) return;
    const drop = wireDrop(row.add, mine, used, dynasty);
    if (!drop) return;
    const gain = +(row.add.pts - drop.pts).toFixed(1);
    if (gain < 3 || (drop.starter && gain < 6)) return;
    const add = { ...row.add, pts: +row.add.pts.toFixed(1) };
    if (room > 0) {
      room -= 1;
      moves.push({ add, drop: null, gain, open: true });
      return;
    }
    used.add(drop.id);
    moves.push({
      add,
      drop: { id: drop.id, name: drop.name, pos: drop.pos, team: drop.team, pts: +drop.pts.toFixed(1) },
      gain,
      open: false,
    });
  });
  return moves;
}

async function wireCheck(body) {
  const state = await nflState();
  const season = String((body && body.season) || state.league_season || state.season || new Date().getFullYear());
  const week = fantasyWeek(state) || null;
  const user = await resolveUser((body && (body.user || body.username)) || "");
  const leagues = await leaguesFor(user.user_id, season);
  const only = String((body && (body.leagueId || body.league)) || "");
  const list = (only ? leagues.filter((row) => row.league_id === only) : leagues).filter((row) => row.status === "in_season" || row.status === "post_season");
  const [projections, weekInfo, map] = await Promise.all([
    week ? loadProjections(season, week).catch(() => ({})) : {},
    week ? loadNflWeek(week).catch(() => ({ bye: new Set(), lockedTeams: new Set() })) : { bye: new Set(), lockedTeams: new Set() },
    loadPlayers().catch(() => ({})),
  ]);
  const rows = await mapPool(list, 3, async (league) => {
    try {
      const pack = await packRoster(league.league_id, user.user_id, { fresh: true });
      const moves = wireMoves(pack, projections, weekInfo, map);
      const byeTeams = (weekInfo && weekInfo.bye) || new Set();
      const reserveIds = new Set((pack.roster.reserve || []).map(String));
      const taxiIds = new Set((pack.roster.taxi || []).map(String));
      const scored = (pack.roster.players || []).map((row) => {
        const defense = row.pos === "DEF" || (row.fantasy || []).includes("DEF");
        const proj = projections[row.id] || (defense ? projections[teamKey(row.team)] : null);
        const pts = sleeperPts(proj, (pack.league && pack.league.scoring_settings) || {});
        const n = pts == null ? 0 : pts;
        const ir = reserveIds.has(String(row.id)) || irEligible(row, pack.league && pack.league.reserve);
        const out = !ir && /^(out|doubtful)$/i.test(String(row.injury || "").trim());
        const team = teamKey(row.team);
        return { ...row, pts: n, rankScore: n, score: n, ir, out, taxi: taxiIds.has(String(row.id)), bye: !!(team && byeTeams.has(team)), gameLocked: false };
      });
      const optimal = fillLineup(scored, pack.league.slots || [], { currentStarters: pack.roster.starters, keep: "none", allowBye: false });
      const protect = new Set((optimal.start || []).filter((row) => row && row.id && !row.empty).map((row) => String(row.id)));
      return { league_id: league.league_id, name: league.name, dynasty: !!(pack.league && pack.league.dynasty), drops: rosterDrops(pack, scored, protect), moves };
    } catch (error) {
      return { league_id: league.league_id, name: league.name, error: String((error && error.message) || error), moves: [] };
    }
  });
  return { user, season, week, leagues: rows };
}

module.exports = { sleeper, startSit, leagueCheck, matchups, samePlayer, fillLineup, playerFree, wireCheck };
