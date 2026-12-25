/** NFL and NHL box scores behind the game script: each team's recent games, the recent meetings, and a baseline from every team-game pulled. */

const MEM = new Map();
const HOUR = 6 * 60 * 60 * 1000;
const PATHS = { NFL: "football/nfl", NHL: "hockey/nhl" };
const LAST = { NFL: 10, NHL: 10 };

async function json(url) {
  const hit = MEM.get(url);
  if (hit && Date.now() - hit.at < HOUR) return hit.data;
  const res = await fetch(url, { headers: { Accept: "application/json", Referer: "https://www.espn.com/", "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(String(res.status));
  const data = await res.json();
  if (url.includes("/summary?")) return data;
  MEM.set(url, { at: Date.now(), data });
  if (MEM.size > 80) MEM.delete(MEM.keys().next().value);
  return data;
}

const site = (sport) => `https://site.api.espn.com/apis/site/v2/sports/${PATHS[sport]}`;
const web = (sport) => `https://site.web.api.espn.com/apis/site/v2/sports/${PATHS[sport]}`;
function fold(name) { return String(name || "").toLowerCase().replace(/[^a-z0-9 ]/g, "").trim(); }
function num(value) { const n = Number(String(value == null ? "" : value).replace(/,/g, "")); return Number.isFinite(n) ? n : 0; }
function pair(text) { const [a, b] = String(text || "").split(/[-/]/).map(Number); return [a || 0, b || 0]; }
function clock(text) { const [m, s] = String(text || "").split(":").map(Number); return (m || 0) + (s || 0) / 60; }
function avg(rows, pick) { const nums = rows.map(pick).filter(Number.isFinite); return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null; }

async function teamId(sport, name) {
  const data = await json(`${site(sport)}/teams?limit=50`);
  const rows = ((((data.sports || [])[0] || {}).leagues || [])[0] || {}).teams || [];
  const want = fold(name);
  const hit = rows.map((row) => row.team || row).find((team) => fold(team.displayName) === want || fold(team.name) === want || want.endsWith(fold(team.name)));
  return hit ? String(hit.id) : "";
}

async function played(sport, id, season) {
  const data = await json(`${site(sport)}/teams/${id}/schedule${season ? `?season=${season}` : ""}`);
  return (data.events || []).filter((ev) => (((((ev.competitions || [])[0] || {}).status || {}).type || {}).completed)).map((ev) => {
    const comp = (ev.competitions || [])[0] || {};
    const foe = (comp.competitors || []).find((side) => String((side.team || {}).id) !== String(id)) || {};
    return { id: String(ev.id), when: Date.parse(ev.date || ""), foe: String((foe.team || {}).id || "") };
  }).sort((a, b) => b.when - a.when);
}

function sheetOf(block) {
  const out = new Map();
  (block.statistics || []).forEach((cat) => {
    const keys = cat.keys || [];
    (cat.athletes || []).forEach((row) => {
      const ath = row.athlete || {};
      if (!ath.id || !(row.stats || []).length) return;
      const one = out.get(String(ath.id)) || { id: String(ath.id), name: ath.displayName || "", pos: (ath.position || {}).abbreviation || "", cats: {} };
      const bag = {};
      keys.forEach((key, at) => { bag[key] = (row.stats || [])[at]; });
      one.cats[cat.name] = bag;
      out.set(one.id, one);
    });
  });
  return [...out.values()];
}

function footPerson(one) {
  const pass = one.cats.passing || {}, rush = one.cats.rushing || {}, rec = one.cats.receiving || {};
  const [, passAtt] = pair(pass["completions/passingAttempts"]);
  return { id: one.id, name: one.name, pos: one.pos, passAtt, passYds: num(pass.passingYards), passTd: num(pass.passingTouchdowns), int: num(pass.interceptions), rushAtt: num(rush.rushingAttempts), rushYds: num(rush.rushingYards), rushTd: num(rush.rushingTouchdowns), rec: num(rec.receptions), recYds: num(rec.receivingYards), recTd: num(rec.receivingTouchdowns), tgt: num(rec.receivingTargets) };
}

function icePerson(one) {
  const goalie = one.cats.goalies;
  if (goalie) return { id: one.id, name: one.name, pos: "G", toi: clock(goalie.timeOnIce), sa: num(goalie.shotsAgainst), sv: num(goalie.saves), ga: num(goalie.goalsAgainst) };
  const s = one.cats.forwards || one.cats.defenses || one.cats.skaters || {};
  return { id: one.id, name: one.name, pos: one.pos, toi: clock(s.timeOnIce), pptoi: clock(s.powerPlayTimeOnIce), shots: num(s.shotsTotal), goals: num(s.goals), ast: num(s.assists), blk: num(s.blockedShots), hits: num(s.hits), pim: num(s.penaltyMinutes) };
}

function readSport(sport, doc, eventId) {
  const comps = ((((doc.header || {}).competitions || [])[0] || {}).competitors) || [];
  const box = doc.boxscore || {};
  const teams = (box.teams || []).map((side) => {
    const id = String((side.team || {}).id || "");
    const bag = {};
    (side.statistics || []).forEach((row) => { if (!(row.name in bag)) bag[row.name] = row.displayValue; });
    const comp = comps.find((row) => String((row.team || {}).id) === id) || {};
    const block = (box.players || []).find((row) => String((row.team || {}).id) === id) || {};
    const base = { id, name: (side.team || {}).displayName || "", abbr: (side.team || {}).abbreviation || "", homeAway: comp.homeAway || "", pts: num(comp.score), periods: (comp.linescores || []).map((row) => num(row.displayValue)) };
    if (sport === "NFL") {
      const [, passAtt] = pair(bag.completionAttempts), [sacks] = pair(bag.sacksYardsLost), rz = pair(bag.redZoneAttempts), third = pair(bag.thirdDownEff);
      return { ...base, plays: num(bag.totalOffensivePlays), yards: num(bag.totalYards), passAtt, sacks, passYds: num(bag.netPassingYards), rushAtt: num(bag.rushingAttempts), rushYds: num(bag.rushingYards), to: num(bag.turnovers), drives: num(bag.totalDrives), top: clock(bag.possessionTime), rz, third, people: sheetOf(block).map(footPerson) };
    }
    const people = sheetOf(block).map(icePerson);
    return { ...base, shots: num(bag.shotsTotal), ppg: num(bag.powerPlayGoals), ppo: num(bag.powerPlayOpportunities), pen: num(bag.penalties), pim: num(bag.penaltyMinutes), hits: num(bag.hits), blk: num(bag.blockedShots), people: people.filter((one) => one.pos !== "G"), goalies: people.filter((one) => one.pos === "G" && one.toi > 0) };
  });
  if (teams.length !== 2 || !teams.every((team) => (sport === "NFL" ? team.plays : team.shots))) return null;
  const venue = (doc.gameInfo || {}).venue || {}, place = venue.address || {};
  return { id: eventId, sport, teams, when: Date.parse(((((doc.header || {}).competitions || [])[0] || {}).date) || ""), venue: { id: venue.id || "", indoor: venue.indoor, city: place.city || "", state: place.state || "", zip: place.zipCode || "" } };
}

async function boxOf(sport, eventId) {
  try { return readSport(sport, await json(`${web(sport)}/summary?event=${eventId}`), eventId); } catch (err) { return null; }
}

function sideRows(boxes) { return boxes.flatMap((box) => box.teams.map((team) => ({ box, team, foe: box.teams.find((row) => row !== team) }))); }

function iceGroup(pos) { return /^D$/.test(String(pos || "").toUpperCase()) ? "D" : "F"; }
function footGroup(pos) { const p = String(pos || "").toUpperCase(); return p === "FB" ? "RB" : ["WR", "TE", "RB", "QB"].includes(p) ? p : ""; }

function profile(sport, rows) {
  const n = rows.length;
  const base = { games: n, pts: avg(rows, (row) => row.team.pts), allow: avg(rows, (row) => row.foe.pts) };
  if (sport === "NFL") {
    const slots = {};
    ["WR", "TE", "RB"].forEach((key) => {
      const per = rows.map((row) => row.foe.people.filter((one) => footGroup(one.pos) === key));
      slots[key] = { recYds: avg(per, (list) => list.reduce((s, one) => s + one.recYds, 0)), rec: avg(per, (list) => list.reduce((s, one) => s + one.rec, 0)), rushYds: avg(per, (list) => list.reduce((s, one) => s + one.rushYds, 0)), n: per.filter((list) => list.length).length };
    });
    return { ...base, plays: avg(rows, (row) => row.team.plays), oppPlays: avg(rows, (row) => row.foe.plays), passAtt: avg(rows, (row) => row.team.passAtt), rushAtt: avg(rows, (row) => row.team.rushAtt), passRate: avg(rows, (row) => (row.team.passAtt + row.team.sacks) / Math.max(1, row.team.passAtt + row.team.sacks + row.team.rushAtt)), passYds: avg(rows, (row) => row.team.passYds), rushYds: avg(rows, (row) => row.team.rushYds), oppPassYds: avg(rows, (row) => row.foe.passYds), oppRushYds: avg(rows, (row) => row.foe.rushYds), sacked: avg(rows, (row) => row.team.sacks), sacks: avg(rows, (row) => row.foe.sacks), to: avg(rows, (row) => row.team.to), takes: avg(rows, (row) => row.foe.to), top: avg(rows, (row) => row.team.top), slots };
  }
  const slots = {};
  ["F", "D"].forEach((key) => { slots[key] = { shots: avg(rows, (row) => row.foe.people.filter((one) => iceGroup(one.pos) === key).reduce((s, one) => s + one.shots, 0)), n }; });
  const ppo = rows.reduce((s, row) => s + row.team.ppo, 0), ppg = rows.reduce((s, row) => s + row.team.ppg, 0), pko = rows.reduce((s, row) => s + row.foe.ppo, 0), pkg = rows.reduce((s, row) => s + row.foe.ppg, 0);
  return { ...base, shots: avg(rows, (row) => row.team.shots), oppShots: avg(rows, (row) => row.foe.shots), ppo: avg(rows, (row) => row.team.ppo), pp: ppo ? ppg / ppo : null, pen: avg(rows, (row) => row.foe.ppo), pk: pko ? 1 - pkg / pko : null, hits: avg(rows, (row) => row.team.hits), slots };
}

function playerBook(sport, rows) {
  const book = new Map();
  rows.forEach((row) => row.team.people.forEach((one) => { const list = book.get(one.name) || []; list.push(one); book.set(one.name, list); }));
  const out = {};
  const keys = sport === "NFL" ? ["passAtt", "passYds", "passTd", "rushAtt", "rushYds", "rushTd", "tgt", "rec", "recYds", "recTd"] : ["toi", "pptoi", "shots", "goals", "ast", "blk", "hits"];
  book.forEach((list, name) => { const row = { games: list.length, pos: list[0].pos, log: list }; keys.forEach((key) => { row[key] = avg(list, (one) => one[key]); }); out[name] = row; });
  return out;
}

function goalieBook(rows) {
  const book = new Map();
  rows.forEach((row) => (row.team.goalies || []).filter((one) => one.toi >= 40).forEach((one) => { const g = book.get(one.name) || { name: one.name, starts: 0, sa: 0, sv: 0 }; g.starts += 1; g.sa += one.sa; g.sv += one.sv; book.set(one.name, g); }));
  return [...book.values()].map((g) => ({ ...g, pct: g.sa ? g.sv / g.sa : null })).sort((a, b) => b.starts - a.starts);
}

async function positions(sport, boxes) {
  if (sport !== "NFL") return;
  const ids = new Set(boxes.flatMap((box) => box.teams.map((team) => team.id)));
  const map = new Map();
  await Promise.all([...ids].map(async (id) => {
    const data = await json(`${site(sport)}/teams/${id}/roster`).catch(() => ({}));
    (data.athletes || []).forEach((group) => (group.items || []).forEach((one) => map.set(String(one.id), (one.position || {}).abbreviation || "")));
  }));
  boxes.forEach((box) => (box.teams || []).forEach((team) => (team.people || []).forEach((one) => { if (!one.pos) one.pos = map.get(one.id) || ""; })));
}

async function lastBoxes(sport, id, before) {
  const early = (ev) => !before || ev.when < before;
  const now = (await played(sport, id).catch(() => [])).filter(early);
  const year = new Date(before || Date.now()).getFullYear();
  const back = sport === "NHL" ? year : year - 1;
  const rows = now.length >= Math.min(4, LAST[sport]) ? now : now.concat(await played(sport, id, back).catch(() => []).then((more) => more.filter((ev) => early(ev) && !now.some((row) => row.id === ev.id))));
  const boxes = (await Promise.all(rows.slice(0, LAST[sport]).map(async (ev) => { const box = await boxOf(sport, ev.id); return box ? { ...box, when: ev.when || box.when } : null; }))).filter(Boolean);
  return { boxes, lastAt: (rows[0] || {}).when || null };
}

function scoreOf(side) {
  const raw = side && side.score;
  if (raw && typeof raw === "object") return num(raw.value != null ? raw.value : raw.displayValue);
  return num(raw);
}

async function meetSchedule(sport, id, season) {
  const data = await json(`${site(sport)}/teams/${id}/schedule?season=${season}`);
  return (data.events || []).filter((ev) => (((((ev.competitions || [])[0] || {}).status || {}).type || {}).completed)).map((ev) => {
    const comp = (ev.competitions || [])[0] || {};
    const sides = comp.competitors || [];
    const mine = sides.find((side) => String((side.team || {}).id) === String(id)) || {};
    const foe = sides.find((side) => String((side.team || {}).id) !== String(id)) || {};
    return { id: String(ev.id), when: Date.parse(ev.date || ""), foe: String((foe.team || {}).id || ""), mine: { id: String(id), name: (mine.team || {}).displayName || "", homeAway: mine.homeAway || "", pts: scoreOf(mine) }, other: { id: String((foe.team || {}).id || ""), name: (foe.team || {}).displayName || "", homeAway: foe.homeAway || "", pts: scoreOf(foe) } };
  });
}

async function loadMeets(sport, rows) {
  const out = [];
  for (let at = 0; at < rows.length; at += 6) {
    const chunk = await Promise.all(rows.slice(at, at + 6).map(async (ev) => {
      const box = await boxOf(sport, ev.id);
      if (box) return { ...box, when: ev.when };
      if (!Number.isFinite(ev.mine.pts) || !Number.isFinite(ev.other.pts)) return null;
      return { id: ev.id, when: ev.when, teams: [ev.mine, ev.other] };
    }));
    out.push(...chunk.filter(Boolean));
  }
  return out;
}

async function meetBoxes(sport, awayId, homeId, before) {
  const year = new Date(before || Date.now()).getFullYear();
  const seasons = [];
  for (let season = year; season >= 1970; season--) seasons.push(season);
  const lists = await Promise.all(seasons.map((season) => meetSchedule(sport, awayId, season).catch(() => [])));
  const seen = new Set();
  const rows = lists.flat().filter((ev) => ev.foe === String(homeId) && (!before || ev.when < before) && !seen.has(ev.id) && seen.add(ev.id)).sort((a, b) => b.when - a.when);
  return loadMeets(sport, rows);
}

async function venueIndoor(sport, venue) {
  if (venue && (venue.indoor === true || venue.indoor === false)) return venue.indoor;
  if (!venue || !venue.id || !PATHS[sport]) return null;
  const [kind, league] = PATHS[sport].split("/");
  const data = await json(`https://sports.core.api.espn.com/v2/sports/${kind}/leagues/${league}/venues/${venue.id}?lang=en&region=us`).catch(() => ({}));
  return data.indoor === true || data.indoor === false ? data.indoor : null;
}

async function placePoint(city, state, zip) {
  if (!city) return null;
  const key = `geo|${city}|${state || ""}|${zip || ""}`;
  const hit = MEM.get(key);
  if (hit && Date.now() - hit.at < HOUR) return hit.data;
  const data = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=8&country=US`, { signal: AbortSignal.timeout(8000) }).then((res) => res.json()).catch(() => ({}));
  const rows = data.results || [];
  const row = rows.find((one) => zip && (one.postcodes || []).includes(String(zip))) || rows.find((one) => state && String(one.admin1 || "").toLowerCase() === String(state).toLowerCase()) || rows[0];
  const point = row && Number.isFinite(row.latitude) ? { lat: row.latitude, lon: row.longitude } : null;
  MEM.set(key, { at: Date.now(), data: point });
  return point;
}

async function skyAt(lat, lon, when) {
  const day = new Date(when).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  const hour = new Date(when).toLocaleString("sv-SE", { timeZone: "America/New_York" }).slice(0, 13).replace(" ", "T");
  const key = `sky|${lat}|${lon}|${day}`;
  const hit = MEM.get(key);
  let data = hit && Date.now() - hit.at < HOUR ? hit.data : null;
  if (!data) {
    const old = Date.now() - when > 6 * 86400000;
    const url = old
      ? `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lon}&start_date=${day}&end_date=${day}&hourly=temperature_2m,precipitation,wind_speed_10m,wind_gusts_10m&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch&timezone=America%2FNew_York`
      : `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=temperature_2m,precipitation,wind_speed_10m,wind_gusts_10m&past_days=16&forecast_days=1&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch&timezone=America%2FNew_York`;
    data = await fetch(url, { signal: AbortSignal.timeout(8000) }).then((res) => res.json()).catch(() => null);
    if (!data || !data.hourly) data = await fetch(url, { signal: AbortSignal.timeout(8000) }).then((res) => res.json()).catch(() => null);
    if (data && data.hourly) MEM.set(key, { at: Date.now(), data });
  }
  const times = (data && data.hourly && data.hourly.time) || [];
  const at = times.findIndex((stamp) => String(stamp).startsWith(hour));
  if (at < 0) return null;
  const precip = [0, 1, 2, 3].reduce((sum, add) => sum + (Number(data.hourly.precipitation[at + add]) || 0), 0);
  const wind = Math.max(Number(data.hourly.wind_speed_10m[at]) || 0, Number(data.hourly.wind_gusts_10m[at]) || 0);
  const temp = Number(data.hourly.temperature_2m[at]);
  return Number.isFinite(temp) ? { temp, wind, precip } : null;
}

async function fillSky(sport, boxes) {
  if (sport !== "NFL") return;
  const rows = (boxes || []).filter(Boolean);
  await Promise.all(rows.map(async (box) => { box.indoor = await venueIndoor(sport, box.venue); }));
  const outdoor = rows.filter((box) => box.indoor === false && box.when && box.venue && box.venue.city);
  const points = new Map();
  for (const box of outdoor) {
    const key = `${box.venue.city}|${box.venue.state || ""}|${box.venue.zip || ""}`;
    if (!points.has(key)) points.set(key, await placePoint(box.venue.city, box.venue.state, box.venue.zip));
  }
  await Promise.all(outdoor.map(async (box) => {
    const point = points.get(`${box.venue.city}|${box.venue.state || ""}|${box.venue.zip || ""}`);
    if (!point) return;
    box.sky = await skyAt(point.lat, point.lon, box.when);
    if (!box.sky) box.sky = await skyAt(point.lat, point.lon, box.when);
  }));
}

async function depthQbs(teamId) {
  const data = await json(`${site("NFL")}/teams/${teamId}/depthcharts`).catch(() => ({}));
  const chart = (data.depthchart || []).find((row) => ((row.positions || {}).qb));
  return ((((chart || {}).positions || {}).qb || {}).athletes || []).map((ath) => ({ id: String(ath.id || ""), name: ath.displayName || "" })).filter((ath) => ath.id && ath.name);
}

function lastQbs(boxes, teamId) {
  const seen = new Map();
  (boxes || []).forEach((box) => {
    const team = ((box && box.teams) || []).find((row) => String(row.id) === String(teamId));
    ((team && team.people) || []).filter((one) => Number(one.passAtt) > 0).sort((a, b) => b.passAtt - a.passAtt).forEach((one) => {
      if (one.id && one.name && !seen.has(String(one.id))) seen.set(String(one.id), { id: String(one.id), name: one.name });
    });
  });
  return [...seen.values()];
}

async function qbEvents(id) {
  const year = new Date().getFullYear();
  const ids = new Set();
  let empty = 0;
  for (let season = year; season >= 2000 && empty < 2; season--) {
    const data = await json(`https://site.web.api.espn.com/apis/common/v3/sports/football/nfl/athletes/${id}/gamelog?season=${season}`).catch(() => ({}));
    const keys = Object.keys(data.events || {});
    if (!keys.length) { empty += 1; continue; }
    empty = 0;
    keys.forEach((key) => ids.add(String(key)));
  }
  return ids;
}

function starterQb(list, outs) {
  const gone = new Set((outs || []).filter((row) => /^(out|doubtful|injured reserve)$/i.test(row.status || "")).map((row) => row.name));
  return (list || []).find((row) => !gone.has(row.name)) || (list || [])[0] || null;
}

async function qbMeet(boxes, outs) {
  if (!boxes || boxes.sport !== "NFL") return [];
  const away = starterQb(boxes.qbs && boxes.qbs.away, outs && outs.away);
  const home = starterQb(boxes.qbs && boxes.qbs.home, outs && outs.home);
  if (!away || !home) return [];
  const [awayGames, homeGames] = await Promise.all([qbEvents(away.id), qbEvents(home.id)]);
  const ids = [...awayGames].filter((id) => homeGames.has(id));
  const rows = [];
  for (let at = 0; at < ids.length; at += 6) {
    const chunk = await Promise.all(ids.slice(at, at + 6).map(async (id) => {
      const box = await boxOf("NFL", id);
      if (!box) return null;
      const threw = (qb) => (box.teams || []).some((team) => (team.people || []).some((one) => String(one.id) === String(qb.id) && Number(one.passAtt) > 0));
      return threw(away) && threw(home) ? { ...box, qb: true } : null;
    }));
    rows.push(...chunk.filter(Boolean));
  }
  return rows;
}

async function sportBoxes(sport, awayName, homeName, kickoff, before) {
  if (!PATHS[sport]) return null;
  const key = `${sport}|${awayName}|${homeName}|${before || ""}`;
  const hit = MEM.get(key);
  if (hit && Date.now() - hit.at < HOUR) return hit.data;
  const [awayId, homeId] = await Promise.all([teamId(sport, awayName), teamId(sport, homeName)]);
  if (!awayId || !homeId) return null;
  const [awayLast, homeLast, meet, awayQbs, homeQbs] = await Promise.all([lastBoxes(sport, awayId, before), lastBoxes(sport, homeId, before), meetBoxes(sport, awayId, homeId, before), sport === "NFL" ? depthQbs(awayId) : Promise.resolve([]), sport === "NFL" ? depthQbs(homeId) : Promise.resolve([])]);
  if (!awayLast.boxes.length || !homeLast.boxes.length) return null;
  const all = new Map();
  awayLast.boxes.concat(homeLast.boxes, meet).forEach((box) => all.set(box.id, box));
  await positions(sport, [...all.values()]);
  await fillSky(sport, [...all.values()]);
  const mine = (boxes, id) => sideRows(boxes).filter((row) => row.team.id === String(id));
  const start = Date.parse(kickoff || "") || before || Date.now();
  const side = (id, name, last) => ({ id, name, ...profile(sport, mine(last.boxes, id)), players: playerBook(sport, mine(last.boxes, id)), goalies: sport === "NHL" ? goalieBook(mine(last.boxes, id)) : [], scores: mine(last.boxes, id).map((row) => ({ id: row.box.id, foe: row.foe.id, pts: row.team.pts, allow: row.foe.pts, pace: sport === "NFL" ? row.team.plays + row.foe.plays : row.team.shots + row.foe.shots, home: row.team.homeAway === "home", indoor: row.box.indoor, sky: row.box.sky || null })), rest: last.lastAt ? (start - last.lastAt) / 86400000 : null });
  const data = { sport, away: side(awayId, awayName, awayLast), home: side(homeId, homeName, homeLast), base: profile(sport, sideRows(awayLast.boxes.concat(homeLast.boxes).filter((box, at, list) => list.findIndex((one) => one.id === box.id) === at))), meet, qbs: { away: awayQbs.length ? awayQbs : lastQbs(awayLast.boxes, awayId), home: homeQbs.length ? homeQbs : lastQbs(homeLast.boxes, homeId) } };
  MEM.set(key, { at: Date.now(), data });
  return data;
}

module.exports = { sportBoxes, readSport, iceGroup, footGroup, PATHS, qbMeet, fillSky };
