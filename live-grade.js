/** Grades recommended picks once their game is final and keeps the record in Supabase for the live tracker's Today and All time counts. */

const { json, boxOf } = require("./live-api");
const { kv, recsList } = require("./live-recs");
const { gradeParlay } = require("./parlay-grade");
const { betKind, betCash } = require("./bet-kind");
const SPORT = { "basketball/nba": "NBA", "hockey/nhl": "NHL", "football/nfl": "NFL" };

const BASE = "https://site.api.espn.com/apis/site/v2/sports";
const PATHS = ["basketball/nba", "hockey/nhl", "football/nfl"];
const KEY = "bets/live-recs-graded/";
const NBA = { points: ["PTS"], rebounds: ["REB"], assists: ["AST"], threes: ["3PT"], "made threes": ["3PT"], steals: ["STL"], blocks: ["BLK"], "pts + reb": ["PTS", "REB"], "pts + ast": ["PTS", "AST"], "reb + ast": ["REB", "AST"], "pts + reb + ast": ["PTS", "REB", "AST"] };
const NHL = { points: ["G", "A"], goals: ["G"], assists: ["A"], "shots on goal": ["S"], "blocked shots": ["BS"], saves: ["SV"] };
const NFL = {
  "receiving yards": [/receiv/i, ["YDS"]],
  "rushing yards": [/rush/i, ["YDS"]],
  "passing yards": [/pass/i, ["YDS"]],
  receptions: [/receiv/i, ["REC"]],
  "rushing attempts": [/rush/i, ["CAR"]],
  "passing touchdowns": [/pass/i, ["TD"]],
  "rushing touchdowns": [/rush/i, ["TD"]],
  "receiving touchdowns": [/receiv/i, ["TD"]],
};
let tickAt = 0, done = null, doneAt = 0;

function fold(name) {
  return String(name || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z ]/g, "").replace(/\b(jr|sr|ii|iii|iv)\b/g, "").replace(/\s+/g, " ").trim();
}

function keep(pick) {
  const out = { label: pick.label, market: pick.market, odds: pick.odds, kind: pick.kind || betKind(pick.odds), basis: pick.basis || "", tier: pick.tier || "", drop: pick.drop || "", hits: pick.hits, n: pick.n, need: pick.need };
  if (pick.cushion === true || pick.cushion === false) out.cushion = pick.cushion === true;
  if (pick.role === "solid" || pick.role === "thin" || pick.role === "") out.role = pick.role === "solid" || pick.role === "thin" ? pick.role : "";
  if (pick.flow) out.flow = true;
  if (pick.weather) out.weather = true;
  if (pick.pace) out.pace = true;
  if (pick.usage) out.usage = true;
  return out;
}

function tagKey(match, label, market) {
  return `${fold(match)}|${label}|${market || ""}`;
}

async function gradeTagFill(list) {
  const have = await graded();
  const by = new Map();
  (list || []).forEach((pick) => { if (pick && pick.label) by.set(tagKey(pick.match, pick.label, pick.market), pick); });
  for (const row of have.values()) {
    let dirty = false;
    (row.picks || []).forEach((pick) => {
      if (pick.cushion === true || pick.cushion === false) return;
      const src = by.get(tagKey(row.match, pick.label, pick.market));
      if (!src || (src.cushion !== true && src.cushion !== false)) return;
      pick.cushion = src.cushion === true;
      pick.role = src.role === "solid" || src.role === "thin" ? src.role : "";
      dirty = true;
    });
    if (!dirty) continue;
    await kv("", { method: "POST", prefer: "resolution=merge-duplicates,return=minimal", body: { k: KEY + row.id, v: row } });
  }
}

function dayOf(when) {
  return new Date(new Date(when).getTime() - 6 * 3600000).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
}

function gradeAnytime(teams, who) {
  let seen = false, tds = 0;
  for (const team of teams) for (const group of team.groups || []) {
    const row = (group.rows || []).find((one) => fold(one.name) === who);
    if (!row) continue;
    seen = true;
    (group.labels || []).forEach((key, i) => {
      if (!/^td$/i.test(String(key || ""))) return;
      tds += Number(String((row.stats || [])[i] || "0").split("-")[0]) || 0;
    });
  }
  if (!seen) return { result: "void", note: "Did not play" };
  return tds >= 1 ? { result: "won", got: tds } : { result: "lost", got: 0 };
}

function statKey(text) {
  const name = statName(String(text || "")).replace(/^(total|alt|player)\s+/, "");
  return NBA[name] || NFL[name] || NHL[name] ? name : "";
}

function readLine(pick) {
  const label = String(pick.label || ""), market = String(pick.market || "");
  const plus = market.match(/^(\d+)\+\s+(.+)$/);
  const named = market.match(/\s-\s(?:Alt\s+)?(.+)$/);
  const line = label.match(/\b(Over|Under)\s+(\d+(?:\.\d+)?)/i);
  const plusLabel = !plus && label.match(/(\d+(?:\.\d+)?)\s*\+/);
  const tails = [
    (label.match(/\b(?:Over|Under)\s+\d+(?:\.\d+)?\s+(.+)$/i) || [])[1],
    (label.match(/\d+(?:\.\d+)?\s*\+\s+(.+)$/) || [])[1],
    plus && plus[2],
    named && named[1],
    market,
  ];
  return {
    stat: tails.map(statKey).find(Boolean) || "",
    need: plus ? Number(plus[1]) : plusLabel ? Number(plusLabel[1]) : line ? Number(line[2]) : null,
    isPlus: !!(plus || plusLabel),
    line,
  };
}

function grade(teams, pick) {
  const label = String(pick.label || ""), market = String(pick.market || "");
  const who = fold(label.split(/\s+(?=\d+\+|Over\b|Under\b)/)[0].replace(/\s+-$/, ""));
  if (/anytime|any time/.test(`${market} ${label}`.toLowerCase()) && /touchdown/.test(`${market} ${label}`.toLowerCase())) return gradeAnytime(teams, who);
  const { stat, need, isPlus, line } = readLine(pick);
  if (need === null || !stat) return { result: "void", tried: true };
  let seen = false;
  for (const team of teams) for (const group of team.groups) {
    const row = group.rows.find((one) => fold(one.name) === who);
    if (!row) continue;
    seen = true;
    const nfl = NFL[stat];
    let keys = null;
    if (nfl) {
      if (!nfl[0].test(group.name || "")) continue;
      if (!nfl[1].every((key) => group.labels.includes(key))) continue;
      keys = nfl[1];
    } else {
      keys = [NBA[stat], NHL[stat]].find((set) => set && set.every((key) => group.labels.includes(key)));
      if (!keys) continue;
    }
    const now = keys.reduce((sum, key) => sum + (Number(String(row.stats[group.labels.indexOf(key)] || "0").split("-")[0]) || 0), 0);
    if (!isPlus && now === need) return { result: "push", got: now };
    const under = line && /under/i.test(line[1]), bar = isPlus ? need : under ? Math.ceil(need) - 1 : Math.floor(need) + 1, short = under ? now - bar : bar - now;
    const out = { got: now, bar, under: !!under };
    if (short <= 0) return { ...out, result: "won" };
    return { ...out, result: "lost", short, close: short <= (keys.includes("PTS") || keys.includes("YDS") ? 2 : 1) && (under || now >= 1) };
  }
  if (!seen) return { result: "void", note: "Did not play" };
  return { result: "void", tried: true };
}

function statName(stat) {
  return String(stat || "").toLowerCase().replace(/\byds\b/g, "yards").replace(/\brec\b/g, "receptions").replace(/\btds\b/g, "touchdowns").replace(/\btd\b/g, "touchdowns").replace(/\s+/g, " ").trim();
}

async function graded() {
  if (done && Date.now() - doneAt < 120000) return done;
  const rows = await kv(`?k=like.${encodeURIComponent(KEY)}*&select=v`);
  done = new Map((rows || []).filter((row) => row && row.v && row.v.id).map((row) => [row.v.id, row.v]));
  doneAt = Date.now();
  return done;
}

async function eventFor(match, kickoff) {
  const tail = (name) => fold(name).split(" ").pop(), sides = String(match).split(/ @ | v /).map(tail), kick = Date.parse(kickoff);
  const day = new Date(kick).toLocaleDateString("en-CA", { timeZone: "America/New_York" }).replace(/-/g, "");
  for (const path of PATHS) {
    const data = await json(`${BASE}/${path}/scoreboard?dates=${day}`).catch(() => ({}));
    for (const ev of data.events || []) {
      const comp = (ev.competitions || [])[0] || {}, names = (comp.competitors || []).map((one) => tail((one.team || {}).displayName));
      if (sides.every((side) => names.includes(side)) && Math.abs(Date.parse(ev.date) - kick) < 12 * 3600000) return { id: String(ev.id), path, when: ev.date, state: ((comp.status || ev.status || {}).type || {}).state };
    }
  }
  return null;
}

async function gradeTick() {
  if (Date.now() - tickAt < 120000) return;
  tickAt = Date.now();
  const have = await graded(), games = new Map(), found = new Map();
  const listed = await recsList();
  listed.filter((pick) => Date.now() - Date.parse(pick.kickoff) > 2 * 3600000).forEach((pick) => {
    const key = `${pick.match}|${pick.kickoff}`;
    if (!games.has(key)) games.set(key, []);
    games.get(key).push(pick);
  });
  for (const picks of games.values()) {
    const ev = await eventFor(picks[0].match, picks[0].kickoff);
    if (!ev || ev.state !== "post" || have.has(ev.id)) continue;
    if (!found.has(ev.id)) found.set(ev.id, { ev, picks: [] });
    found.get(ev.id).picks.push(...picks);
  }
  for (const { ev, picks } of found.values()) {
    const teams = boxOf(await json(`${BASE}/${ev.path}/summary?event=${ev.id}`)), seen = new Set();
    const out = picks.filter((pick) => { const id = `${pick.label}|${pick.market}`; if (seen.has(id)) return false; seen.add(id); return true; }).map((pick) => ({ ...keep(pick), ...grade(teams, pick) }));
    const row = { id: ev.id, match: picks[0].match, kickoff: ev.when, day: dayOf(ev.when), sport: SPORT[ev.path] || "", at: Date.now(), picks: out };
    await kv("", { method: "POST", prefer: "resolution=merge-duplicates,return=minimal", body: { k: KEY + ev.id, v: row } });
    have.set(ev.id, row);
  }
  await gradeFill().catch((error) => console.error("live recs fill failed:", error));
  await gradeTagFill(listed).catch((error) => console.error("live recs tags failed:", error));
  await require("./golden-log").settle().catch((error) => console.error("golden grade failed:", error));
  await require("./parlay-log").settle().catch((error) => console.error("parlay grade failed:", error));
  await require("./td-log").settle().catch((error) => console.error("td grade failed:", error));
}

async function gradeFill() {
  const have = await graded(), stale = [...have.values()].filter((row) => !row.explained || (row.picks || []).some((pick) => (pick.result !== "void" && pick.bar === undefined) || (pick.result === "void" && !pick.note && !pick.tried))).slice(0, 3);
  for (const row of stale) {
    for (const path of PATHS) {
      const teams = boxOf(await json(`${BASE}/${path}/summary?event=${row.id}`).catch(() => ({})));
      if (!teams.some((team) => team.groups.some((group) => group.rows.length))) continue;
      row.picks = row.picks.map((pick) => ({ ...keep(pick), ...grade(teams, pick) }));
      await explain(row, SPORT[path]).catch((error) => console.error("live recs explain failed:", row.match, error && error.message));
      row.explained = Date.now();
      await kv("", { method: "POST", prefer: "resolution=merge-duplicates,return=minimal", body: { k: KEY + row.id, v: row } });
      break;
    }
  }
}

async function explain(row, sport) {
  const legs = row.picks.map((pick) => ({ label: pick.label, market: pick.market, odds: pick.odds, match: row.match, kickoff: row.kickoff, sport }));
  const done = await gradeParlay({ id: row.id, legs });
  if (!done) return;
  const review = Object.values(done.reviews || {})[0];
  if (review) { const { players, ...lean } = review; row.review = lean; }
  row.picks = row.picks.map((pick, at) => ({ ...pick, why: ((done.legs || [])[at] || {}).why || "" }));
}

async function gradeTally() {
  const rows = [...(await graded().catch(() => new Map())).values()], today = dayOf(Date.now());
  const count = (list) => { const results = list.flatMap((row) => (row.picks || []).filter((pick) => pick.tier !== "good").map((pick) => pick.result)); return { won: results.filter((one) => one === "won").length, lost: results.filter((one) => one === "lost").length }; };
  const kinds = (list) => {
    const out = {};
    list.flatMap((row) => row.picks || []).forEach((pick) => {
      if (pick.result !== "won" && pick.result !== "lost") return;
      const box = out[pick.tier === "good" ? "good" : pick.kind || betKind(pick.odds)] ||= { won: 0, lost: 0, cash: 0 };
      box[pick.result] += 1; box.cash = Math.round((box.cash + betCash(pick.odds, pick.result)) * 100) / 100;
    });
    return out;
  };
  const history = rows.slice().sort((a, b) => Date.parse(b.kickoff) - Date.parse(a.kickoff)).map((row) => ({ id: row.id, match: row.match, kickoff: row.kickoff, sport: row.sport || "", picks: row.picks || [], review: row.review || null }));
  const mine = rows.filter((row) => row.day === today);
  const empty = { won: 0, lost: 0, history: [] };
  const metals = await require("./golden-log").metals().catch(() => ({ golden: empty, silver: empty, bronze: empty }));
  const parlays = await require("./parlay-log").metals().catch(() => ({ golden: empty, silver: empty, bronze: empty }));
  const td = await require("./td-log").metals().catch(() => ({ singles: empty, parlays: empty }));
  return { today: count(mine), all: count(rows), kinds: { today: kinds(mine), all: kinds(rows) }, history, golden: metals.golden, silver: metals.silver, bronze: metals.bronze, parlayGolden: parlays.golden, parlaySilver: parlays.silver, parlayBronze: parlays.bronze, tdSingles: td.singles, tdParlays: td.parlays };
}

module.exports = { gradeTick, gradeTally, gradeSaved, gradeTagFill };

async function gradeSaved(pick) {
  const ev = await eventFor(pick.match, pick.kickoff);
  if (!ev || ev.state !== "post") return null;
  const teams = boxOf(await json(`${BASE}/${ev.path}/summary?event=${ev.id}`));
  if (!teams.some((team) => team.groups.some((group) => group.rows.length))) return null;
  return grade(teams, pick);
}
