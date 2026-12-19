/** Live tracker: every game in progress on ESPN with each player's box score line, plus the games starting next. */

const BASE = "https://site.api.espn.com/apis/site/v2/sports";
const LEAGUES = [["NBA", "basketball/nba"], ["NFL", "football/nfl"], ["NHL", "hockey/nhl"], ["MLB", "baseball/mlb"]];
const KEEP = 15000;
const MEM = new Map();

function json(url, keep = KEEP) {
  const hit = MEM.get(url);
  if (hit && Date.now() - hit.at < keep) return hit.promise;
  const promise = fetch(url, { headers: { Accept: "application/json", Referer: "https://www.espn.com/", "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(10000) })
    .then((res) => { if (!res.ok) throw new Error(String(res.status)); return res.json(); });
  promise.catch(() => MEM.delete(url));
  MEM.set(url, { at: Date.now(), promise });
  if (MEM.size > 200) MEM.delete(MEM.keys().next().value);
  return promise;
}

function savedMark(name) {
  const logos = teamLogos() || {};
  if (!name) return "";
  if (logos[name]) return logos[name];
  const flat = (text) => String(text || "").toLowerCase().replace(/^los angeles\b/, "la").replace(/[^a-z0-9]/g, "");
  const keys = Object.keys(logos).filter((key) => key && !key.includes("|"));
  const exact = keys.find((key) => flat(key) === flat(name));
  if (exact) return logos[exact];
  const word = ` ${String(name).split(/\s+/).pop()}`;
  const near = keys.filter((key) => key.endsWith(word));
  return near.length === 1 ? logos[near[0]] : "";
}

function stampGame(game) {
  if (!game) return;
  ["away", "home"].forEach((slot) => {
    const team = game[slot];
    if (!team || typeof team !== "object") return;
    const saved = savedMark(team.name || game[`${slot}Name`] || "");
    if (saved) team.logo = saved;
  });
}

function side(comp, where) {
  const row = (comp.competitors || []).find((item) => item.homeAway === where) || {}, team = row.team || {};
  const name = team.displayName || "";
  return { name, short: team.abbreviation || "", logo: savedMark(name) || team.logo || ((team.logos || [])[0] || {}).href || "", color: team.color ? `#${team.color}` : "", score: row.score == null ? "" : String(row.score) };
}

function boxOf(data) {
  return ((data.boxscore || {}).players || []).map((team) => {
    const sat = [], seen = new Set();
    for (const group of team.statistics || []) for (const one of group.athletes || []) {
      if (!one.didNotPlay) continue;
      const name = (one.athlete || {}).displayName || "";
      if (!name || seen.has(name)) continue;
      seen.add(name);
      sat.push(name);
    }
    return {
      name: (team.team || {}).displayName || "",
      short: (team.team || {}).abbreviation || "",
      out: sat,
      groups: (team.statistics || []).map((group) => ({
        name: group.text || group.name || "",
        labels: group.labels || [],
        rows: (group.athletes || []).filter((one) => !one.didNotPlay && (one.stats || []).length).map((one) => ({
          id: String((one.athlete || {}).id || ""),
          name: (one.athlete || {}).displayName || "",
          pos: ((one.athlete || {}).position || {}).abbreviation || "",
          starter: !!one.starter,
          on: !!one.active,
          stats: one.stats || [],
        })),
      })).filter((group) => group.rows.length),
    };
  });
}

const LIVE_LEN = { NBA: [4, 720], WNBA: [4, 600], NFL: [4, 900], NHL: [3, 1200] };
const LIVE_OT = { NBA: 300, WNBA: 300, NFL: 600, NHL: 300 };

function playedAt(sport, period, left) {
  const reg = LIVE_LEN[sport];
  if (!reg || !period || left == null || left < 0) return null;
  const [count, secs] = reg;
  if (period <= count) return (period - 1) * secs + (secs - Math.min(secs, left));
  const ot = LIVE_OT[sport] || 300;
  return count * secs + (period - count - 1) * ot + (ot - Math.min(ot, left));
}

function clockLeft(clock) {
  const text = clock && (clock.displayValue || clock);
  const hit = String(text || "").match(/(\d+):(\d{2})/);
  return hit ? Number(hit[1]) * 60 + Number(hit[2]) : null;
}

function markOff(sport, data, teams, period, left) {
  const now = playedAt(sport, period, left);
  if (now == null) return;
  const seen = new Map();
  (data.plays || []).forEach((play) => {
    const at = playedAt(sport, Number((play.period || {}).number) || 0, clockLeft(play.clock));
    if (at == null) return;
    (play.participants || []).forEach((one) => {
      const id = String((one.athlete || {}).id || "");
      if (!id) return;
      const prev = seen.get(id);
      if (prev == null || at > prev) seen.set(id, at);
    });
  });
  teams.forEach((team) => team.groups.forEach((group) => group.rows.forEach((row) => {
    if (row.on || !row.id) return;
    const at = seen.get(row.id);
    if (at == null || now < at) return;
    const mins = Math.round((now - at) / 60);
    if (mins >= 1) row.off = mins;
  })));
}

function inPlay(data, teams) {
  const rows = teams.flatMap((team) => team.groups.flatMap((group) => group.rows));
  if (rows.some((row) => row.on)) return;
  const plays = (data.plays || ((data.drives || {}).current || {}).plays || []).filter((play) => (play.participants || []).length && Date.parse(play.wallclock || ""));
  const last = Math.max(0, ...plays.map((play) => Date.parse(play.wallclock))), seen = new Set();
  plays.filter((play) => last - Date.parse(play.wallclock) <= 180000).forEach((play) => play.participants.forEach((one) => { const who = one.athlete || {}; if (who.id) seen.add(String(who.id)); if (who.displayName) seen.add(who.displayName); }));
  rows.forEach((row) => { row.on = seen.has(row.id) || seen.has(row.name); });
}

function hurtOf(data, when) {
  const tip = Date.parse(when || ""), heads = ((data.news || {}).articles || []).map((one) => String(one.headline || ""));
  const end = Math.max(tip, ...(data.plays || []).map((play) => Date.parse(play.wallclock || "") || 0)) + 15 * 60000;
  return (data.injuries || []).flatMap((team) => (team.injuries || []).filter((one) => Date.parse(one.date || "") > tip && Date.parse(one.date || "") <= end).map((one) => {
    const name = (one.athlete || {}).displayName || "", last = name.replace(/\s+(Jr\.?|Sr\.?|II|III|IV)$/, "").split(" ").pop(), info = one.details || {};
    const head = heads.find((text) => last && text.includes(last) && /exit|injur|ruled out|leaves|return/i.test(text)) || "";
    return { name, team: (team.team || {}).abbreviation || "", status: one.status || "", part: [info.type, info.detail].filter((text) => text && text !== "Not Specified").join(" "), out: /ruled out|won't return|will not return/i.test(head), head };
  }));
}

function lastPlay(data) {
  const plays = data.plays || [], drive = ((data.drives || {}).current || {}).plays || [];
  const play = plays[plays.length - 1] || drive[drive.length - 1];
  return play ? String(play.text || "") : "";
}

const SNAP = "bets/live-board.json";
let snapMem = { at: 0, value: null }, listMem = { at: 0, value: null }, pulling = null, pullingList = null, liveWantedAt = 0;

function liveWant() { liveWantedAt = Date.now(); }
function liveWanted() { return Date.now() - liveWantedAt < 45000; }

function boardHasBox(board) {
  return [...((board && board.live) || []), ...((board && board.done) || [])].some((game) => Array.isArray(game.teams) && game.teams.length);
}

function stripBox(board) {
  const drop = (list) => (list || []).map((game) => {
    const { teams, hurt, ...rest } = game;
    return rest;
  });
  return { ...board, live: drop(board.live), next: board.next || [], ...(board.done ? { done: drop(board.done) } : {}) };
}

function sawGames(board) {
  return ((board && board.live) || []).length + ((board && board.next) || []).length + ((board && board.done) || []).length;
}

function shapeSnap(saved, all) {
  const board = { at: saved.at, live: saved.live || [], next: saved.next || [], ...(all ? { done: saved.done || [] } : {}) };
  ["live", "next", "done"].forEach((key) => (board[key] || []).forEach(stampGame));
  return board;
}

async function readSnap() {
  if (snapMem.value && Date.now() - snapMem.at < 15000) return snapMem.value;
  const { kv } = require("./live-recs");
  const rows = await kv(`?k=eq.${encodeURIComponent(SNAP)}&select=v`);
  const value = rows && rows[0] && rows[0].v;
  if (value && value.at) snapMem = { at: Date.now(), value };
  return value || null;
}

let saving = null;
async function writeSnap(board) {
  if (!sawGames(board) || saving) return;
  const prev = snapMem.value;
  const value = { at: board.at, live: board.live || [], next: board.next || [], done: board.done || (prev && prev.done) || [] };
  snapMem = { at: Date.now(), value };
  const { kv } = require("./live-recs");
  saving = kv("", { method: "POST", prefer: "resolution=merge-duplicates,return=minimal", body: { k: SNAP, v: value } }).catch((error) => console.error("live board save failed:", error)).finally(() => { saving = null; });
  await saving;
}

async function pullBoard(all, track) {
  if (track) {
    if (pulling) return pulling;
    pulling = pullBoardNow(all, true).finally(() => { pulling = null; });
    return pulling;
  }
  if (pulling) return pulling.then((board) => stripBox(board));
  if (pullingList) return pullingList;
  pullingList = pullBoardNow(all, false).finally(() => { pullingList = null; });
  return pullingList;
}

async function pullBoardNow(all, track) {
  const now = Date.now(), live = [], next = [], done = [];
  const boards = await Promise.all(LEAGUES.map(([sport, path]) => json(`${BASE}/${path}/scoreboard`).then((data) => ({ sport, path, data })).catch(() => ({ sport, path, data: {} }))));
  boards.forEach(({ sport, path, data }) => (data.events || []).forEach((ev) => {
    const comp = (ev.competitions || [])[0] || {}, status = comp.status || ev.status || {}, type = status.type || {};
    const row = { id: String(ev.id), sport, path, when: ev.date || "", clock: type.shortDetail || type.detail || "", period: Number(status.period) || 0, left: Number(status.clock) || 0, away: side(comp, "away"), home: side(comp, "home"), last: ((comp.situation || {}).lastPlay || {}).text || "" };
    if (type.state === "in") live.push(row);
    else if (all && type.state === "post" && now - Date.parse(ev.date || "") < 24 * 3600000) { row.final = true; done.push(row); }
    else if (type.state === "pre" && Date.parse(ev.date || "") - now < 12 * 3600000) next.push(row);
  }));
  if (track) await Promise.all([...live, ...done].map(async (row) => {
    try { const data = await json(`${BASE}/${row.path}/summary?event=${row.id}`, row.final ? 600000 : KEEP); row.teams = boxOf(data); if (!row.final) { inPlay(data, row.teams); markOff(row.sport, data, row.teams, row.period, row.left); } row.hurt = hurtOf(data, row.when); if (!row.last) row.last = lastPlay(data); } catch (error) { row.teams = []; }
  }));
  [...live, ...next, ...done].forEach((row) => { delete row.path; });
  [next, done].forEach((list) => list.sort((a, b) => Date.parse(a.when) - Date.parse(b.when)));
  return { at: now, live, next: next.slice(0, 8), ...(all ? { done } : {}) };
}

function snapAge(board) {
  return board && board.at ? Date.now() - Number(board.at) : Infinity;
}

function newerSnap(a, b) {
  if (!a) return b || null;
  if (!b) return a;
  return Number(a.at) >= Number(b.at) ? a : b;
}

async function readSnapSoon() {
  return Promise.race([
    readSnap().catch(() => null),
    new Promise((resolve) => setTimeout(() => resolve(null), 3000)),
  ]);
}

async function liveList(all) {
  const mem = snapMem.value;
  if (snapAge(mem) < 15000) return stripBox(shapeSnap(mem, all));
  if (listMem.value && snapAge(listMem.value) < 15000) return shapeSnap(listMem.value, all);
  const saved = await readSnapSoon();
  const best = newerSnap(saved, mem);
  if (snapAge(best) < 15000) return stripBox(shapeSnap(best, all));
  const board = await pullBoard(all, false);
  listMem = { at: Date.now(), value: board };
  return board;
}

async function liveBoard(all, opts) {
  const track = !(opts && opts.track === false);
  if (!track) return liveList(all);
  const force = !!(opts && opts.refresh);
  const mem = snapMem.value;
  if (!force && snapAge(mem) < 15000 && boardHasBox(mem)) return shapeSnap(mem, all);
  const saved = force ? null : await readSnapSoon();
  const best = newerSnap(saved, mem);
  if (!force && snapAge(best) < 10 * 60000 && boardHasBox(best)) return shapeSnap(best, all);
  const board = await pullBoard(all, true);
  if (!(board.live || []).length && (best && (best.live || []).length) && snapAge(best) < 2 * 60000 && boardHasBox(best)) return shapeSnap(best, all);
  if (sawGames(board)) writeSnap(board).catch(() => {});
  else if (snapAge(best) < 10 * 60000 && boardHasBox(best)) return shapeSnap(best, all);
  return board;
}

let weekMem = { at: 0, games: [] };
let weekWait = null;

function liveWeek(board) {
  if (Date.now() - weekMem.at < 5 * 60000) return lineWeek(weekMem.games);
  if (weekWait) return weekWait;
  const job = liveWeekBuild(board).finally(() => { if (weekWait === job) weekWait = null; });
  weekWait = job;
  return job;
}

async function liveWeekBuild(board) {
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
  const today = fmt.format(Date.now()), end = fmt.format(Date.now() + 14 * 24 * 3600000);
  const games = ((await board()).games || []).filter((game) => { const kick = Date.parse(game.kickoff || ""); const sport = game.sport || ""; return /^(NFL|NBA|MLB|NHL|WNBA)$/.test(sport) && fmt.format(kick) <= end && kick > Date.now(); })
    .map((game) => ({ sport: game.sport, match: game.match, kickoff: game.kickoff, awayName: game.awayName || "", homeName: game.homeName || "", total: (game.total && game.total.line) || null })).sort((a, b) => Date.parse(a.kickoff) - Date.parse(b.kickoff));
  const tail = (name) => String(name || "").toLowerCase().trim().split(/\s+/).pop(), slate = [];
  const days = [...new Set(games.map((game) => `${game.sport}|${fmt.format(Date.parse(game.kickoff)).replace(/-/g, "")}`))];
  await Promise.all(LEAGUES.flatMap(([sport, path]) => days.filter((day) => day.startsWith(`${sport}|`)).map((day) => [sport, path, day.split("|")[1]])).map(([sport, path, day]) => json(`${BASE}/${path}/scoreboard?dates=${day}`).then((data) => (data.events || []).forEach((ev) => { const comp = (ev.competitions || [])[0] || {}; slate.push({ sport, when: ev.date, away: side(comp, "away"), home: side(comp, "home") }); })).catch(() => null)));
  games.forEach((game) => {
    const [away, home] = game.match.split(" @ "), hit = slate.find((ev) => ev.sport === game.sport && tail(ev.away.name) === tail(game.awayName || away) && tail(ev.home.name) === tail(game.homeName || home) && Math.abs(Date.parse(ev.when) - Date.parse(game.kickoff)) < 12 * 3600000);
    game.away = hit ? { ...hit.away, score: "" } : { name: game.awayName || away || "" };
    game.home = hit ? { ...hit.home, score: "" } : { name: game.homeName || home || "" };
    stampGame(game);
  });
  weekMem = { at: Date.now(), games };
  return lineWeek(games);
}

async function lineWeek(games) {
  const clock = require("./line-clock");
  const ready = clock.ready().then(() => true).catch(() => false);
  const beat = await Promise.race([ready, new Promise((resolve) => setTimeout(() => resolve(false), 300))]);
  if (!beat) return games;
  return games.map((game) => ({ ...game, lines: clock.lineSay(game) }));
}

const savedMarks = require("./nfl_bets/static/team-marks");

function teamLogos() {
  return savedMarks;
}

function homeSlate(games) {
  const now = Date.now();
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
  const today = fmt.format(now), next = fmt.format(now + 24 * 60 * 60 * 1000);
  const rows = (games || []).filter((game) => { const kick = Date.parse(game.kickoff || ""); return /^(NFL|NBA|MLB|NHL|WNBA)$/.test(game.sport || "") && kick > now - 6 * 60 * 60 * 1000; });
  const day = (game) => fmt.format(Date.parse(game.kickoff));
  const pick = (game) => ({ sport: game.sport || "", match: game.match || "", kickoff: game.kickoff || "" });
  const sort = (a, b) => Date.parse(a.kickoff) - Date.parse(b.kickoff);
  return {
    today: rows.filter((game) => day(game) === today || Date.parse(game.kickoff) <= now).map(pick).sort(sort),
    tomorrow: rows.filter((game) => day(game) === next).map(pick).sort(sort),
  };
}

const TABLE_PATH = { NFL: "football/nfl", NBA: "basketball/nba", NHL: "hockey/nhl", MLB: "baseball/mlb", WNBA: "basketball/wnba" };
const NFL_SPLIT = {
  BUF: ["AFC", "East", 0, 0], MIA: ["AFC", "East", 0, 0], NE: ["AFC", "East", 0, 0], NYJ: ["AFC", "East", 0, 0],
  BAL: ["AFC", "North", 0, 1], CIN: ["AFC", "North", 0, 1], CLE: ["AFC", "North", 0, 1], PIT: ["AFC", "North", 0, 1],
  HOU: ["AFC", "South", 0, 2], IND: ["AFC", "South", 0, 2], JAX: ["AFC", "South", 0, 2], TEN: ["AFC", "South", 0, 2],
  DEN: ["AFC", "West", 0, 3], KC: ["AFC", "West", 0, 3], LV: ["AFC", "West", 0, 3], LAC: ["AFC", "West", 0, 3],
  DAL: ["NFC", "East", 1, 0], NYG: ["NFC", "East", 1, 0], PHI: ["NFC", "East", 1, 0], WSH: ["NFC", "East", 1, 0], WAS: ["NFC", "East", 1, 0],
  CHI: ["NFC", "North", 1, 1], DET: ["NFC", "North", 1, 1], GB: ["NFC", "North", 1, 1], MIN: ["NFC", "North", 1, 1],
  ATL: ["NFC", "South", 1, 2], CAR: ["NFC", "South", 1, 2], NO: ["NFC", "South", 1, 2], TB: ["NFC", "South", 1, 2],
  ARI: ["NFC", "West", 1, 3], LAR: ["NFC", "West", 1, 3], LA: ["NFC", "West", 1, 3], SF: ["NFC", "West", 1, 3], SEA: ["NFC", "West", 1, 3]
};

function nflSplit(sport, short) {
  const row = sport === "NFL" ? NFL_SPLIT[short] : null;
  if (!row) return null;
  return { conference: row[0], conferenceName: row[0], division: `${row[0]} ${row[1]}`, confOrder: row[2], divOrder: row[3] };
}
const tableMem = new Map();

function tableNum(value) {
  const n = Number(String(value == null ? "" : value).replace(/[^\d.-]/g, ""));
  return Number.isFinite(n) ? n : 0;
}

function tableRecord(sport, bag) {
  if (sport === "NHL") {
    const wins = bag.wins, losses = bag.losses, extra = bag.otLosses != null ? bag.otLosses : bag.overtimeLosses;
    if (wins != null && losses != null && extra != null) return `${wins}-${losses}-${extra}`;
  }
  const overall = String(bag.overall || "");
  if (overall && !/pts/i.test(overall)) return overall.split(",")[0].trim();
  if (bag.wins == null || bag.losses == null) return "";
  const ties = tableNum(bag.ties);
  return ties ? `${bag.wins}-${bag.losses}-${ties}` : `${bag.wins}-${bag.losses}`;
}

function tableRank(sport, bag) {
  if (sport === "NHL") return tableNum(bag.points) * 1000 + tableNum(bag.wins);
  return tableNum(bag.winPercent) * 10000 + tableNum(bag.wins) * 10 + tableNum(bag.pointDifferential != null ? bag.pointDifferential : bag.differential) / 1000;
}

async function leagueTable(sport) {
  const path = TABLE_PATH[String(sport || "").toUpperCase()];
  if (!path) return [];
  const key = String(sport || "").toUpperCase();
  const hit = tableMem.get(key);
  if (hit && Date.now() - hit.at < 30 * 60 * 1000) return hit.teams;
  const keep = 30 * 60 * 1000;
  const [groups, stand] = await Promise.all([
    json(`https://site.web.api.espn.com/apis/site/v2/sports/${path}/groups`, keep).catch(() => ({})),
    json(`https://site.web.api.espn.com/apis/v2/sports/${path}/standings`, keep).catch(() => ({})),
  ]);
  const place = new Map();
  (groups.groups || []).forEach((conf, ci) => {
    const kids = (conf.children || []).filter((row) => (row.teams || []).length);
    const rows = kids.length ? kids : [{ name: "", teams: conf.teams || [] }];
    rows.forEach((div, di) => {
      (div.teams || []).forEach((team) => {
        place.set(String(team.abbreviation || "").toUpperCase(), {
          conference: conf.abbreviation || conf.name || "",
          conferenceName: conf.name || "",
          division: kids.length ? String(div.name || "").replace(/\s+Division$/, "") : "",
          confOrder: ci,
          divOrder: di,
        });
      });
    });
  });
  const teams = [];
  (stand.children || []).forEach((conf, ci) => {
    (((conf.standings || {}).entries) || []).forEach((entry) => {
      const team = entry.team || {};
      const short = String(team.abbreviation || "").toUpperCase();
      if (!short) return;
      const bag = {};
      (entry.stats || []).forEach((row) => { bag[row.name] = row.displayValue != null ? row.displayValue : row.value; });
      const spot = place.get(short) || nflSplit(key, short) || { conference: conf.abbreviation || conf.name || "", conferenceName: conf.name || "", division: "", confOrder: ci, divOrder: 50 };
      teams.push({ short, name: team.displayName || short, conference: spot.conference, conferenceName: spot.conferenceName, division: spot.division, confOrder: spot.confOrder, divOrder: spot.divOrder, record: tableRecord(key, bag), rank: tableRank(key, bag) });
    });
  });
  if (teams.length && teams.some((row) => row.division)) tableMem.set(key, { at: Date.now(), teams });
  return teams;
}

module.exports = { liveBoard, liveWeek, liveWant, liveWanted, teamLogos, homeSlate, json, boxOf, leagueTable };
