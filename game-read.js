/** A game write-up from the public log: weather, coaches, the series, who's out, playing time. */

const { askGame } = require("./bet-ask");

const PATHS = {
  NFL: "football/nfl", NCAAF: "football/college-football", Football: "football/college-football",
  WNBA: "basketball/wnba", NBA: "basketball/nba", NCAAB: "basketball/mens-college-basketball",
  Basketball: "basketball/nba", NHL: "hockey/nhl", Hockey: "hockey/nhl",
  MLB: "baseball/mlb", Baseball: "baseball/mlb",
};
const saved = new Map();
const SAVED_MAX = 40;
const SAVED_TTL = 10 * 60 * 1000;
let snapCache = { at: 0, book: new Map() };

function trimSaved() {
  const now = Date.now();
  for (const [url, hit] of saved) {
    if (!hit || now - hit.at > SAVED_TTL) saved.delete(url);
  }
  while (saved.size > SAVED_MAX) {
    const first = saved.keys().next().value;
    if (first == null) break;
    saved.delete(first);
  }
}

async function readJson(url) {
  const hit = saved.get(url);
  if (hit && Date.now() - hit.at < SAVED_TTL) return hit.data;
  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json", Referer: "https://www.espn.com/" },
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error("lookup failed");
  const data = await res.json();
  saved.set(url, { at: Date.now(), data });
  trimSaved();
  return data;
}

function boardRow(board, body) {
  const games = (board && board.games) || [];
  const want = String((body && body.match) || "");
  const kick = Date.parse((body && body.kickoff) || "");
  const nick = (name) => String(name || "").toLowerCase().replace(/[^a-z0-9 ]/g, "").trim().split(/\s+/).pop();
  const sides = (text) => String(text || "").split(/\s+@\s+/);
  const same = (row) => {
    if (!row || !want) return false;
    if (row.match === want) return true;
    const left = sides(row.match), right = sides(want);
    return left.length === 2 && right.length === 2 && nick(left[0]) === nick(right[0]) && nick(left[1]) === nick(right[1]);
  };
  const hits = games.filter(same);
  if (!hits.length) return null;
  if (Number.isFinite(kick)) {
    const near = hits.filter((row) => Math.abs(Date.parse(row.kickoff || "") - kick) < 36 * 3600000);
    if (near.length) return near.sort((a, b) => Math.abs(Date.parse(a.kickoff || "") - kick) - Math.abs(Date.parse(b.kickoff || "") - kick))[0];
  }
  return hits.slice().sort((a, b) => Date.parse(a.kickoff || "") - Date.parse(b.kickoff || ""))[0];
}

function boardGame(body, board) {
  const games = (board && board.games) || [];
  const id = String(body.espnId || "");
  const hit = id && games.find((game) => String(game.espnId || "") === id);
  return hit || boardRow(board, body) || games.find((game) => game.match === body.match && game.kickoff === body.kickoff) || { match: body.match, sport: body.sport, kickoff: body.kickoff, espnId: id };
}

async function espnId(path, game) {
  if (game.espnId) return String(game.espnId);
  const parts = String(game.match || "").split(/\s@\s|\sat\s/i).map((part) => part.toLowerCase().replace(/[^a-z0-9 ]/g, "").trim()).filter((part) => part.length > 2);
  const stamp = Date.parse(game.kickoff || "");
  if (parts.length < 2 || !Number.isFinite(stamp)) return "";
  const when = new Date(stamp);
  const et = new Date(when.getTime() - 4 * 3600000);
  const day = `${et.getUTCFullYear()}${String(et.getUTCMonth() + 1).padStart(2, "0")}${String(et.getUTCDate()).padStart(2, "0")}`;
  const data = await readJson(`https://site.web.api.espn.com/apis/site/v2/sports/${path}/scoreboard?dates=${day}`);
  const found = (data.events || []).find((event) => {
    const blob = `${event.name || ""} ${event.shortName || ""}`.toLowerCase();
    return parts.every((part) => part.split(" ").some((word) => word.length > 2 && blob.includes(word)));
  });
  return found ? String(found.id || "") : "";
}

function weather(data, sport) {
  if (/basketball|hockey|^(NBA|WNBA|NHL|NCAAB)$/i.test(String(sport || ""))) return "";
  const info = data.gameInfo || {};
  const venue = info.venue || {};
  const city = String((venue.address || {}).city || "");
  const place = [String(venue.fullName || ""), city].filter(Boolean).join(" in ");
  const sky = info.weather || {};
  const wind = sky.wind && typeof sky.wind === "object" && typeof sky.wind.speed === "number" ? sky.wind.speed : (typeof sky.wind === "number" ? sky.wind : null);
  const gust = typeof sky.gust === "number" ? sky.gust : null;
  const posted = typeof sky.temperature === "number" || typeof wind === "number" || typeof gust === "number" || typeof sky.precipitation === "number";
  const inside = venue.indoor === true || (/^(NBA|WNBA|NHL|NCAAB|Basketball|Hockey)$/.test(String(sport || "")) && !posted);
  const surface = inside ? "" : venue.grass === true ? "grass" : venue.grass === false ? "turf" : "";
  const where = inside ? "indoors" : ["outdoors", surface].filter(Boolean).join(" on ");
  const bits = [];
  if (typeof sky.temperature === "number") bits.push(`${Math.round(sky.temperature)} degrees`);
  if (!inside && typeof wind === "number") bits.push(`wind ${Math.round(wind)} mph`);
  else if (!inside && typeof gust === "number") bits.push(`gusts ${Math.round(gust)} mph`);
  if (!inside && typeof sky.precipitation === "number") bits.push(`${sky.precipitation}% chance of precipitation`);
  const setting = [place, where].filter(Boolean).join(", ");
  return [setting && `${setting}.`, bits.length && `${bits.join(", ")}.`].filter(Boolean).join(" ");
}

const SPOT = { qb: "quarterback", rb: "running back", fb: "fullback", wr: "receiver", te: "tight end", lt: "left tackle", lg: "left guard", c: "center", rg: "right guard", rt: "right tackle", fs: "free safety", ss: "strong safety", lcb: "corner", rcb: "corner", nb: "nickel", cb: "corner", mlb: "linebacker", wlb: "linebacker", slb: "linebacker", lilb: "linebacker", lolb: "linebacker", rolb: "linebacker", lde: "end", rde: "end", dt: "tackle", nt: "nose tackle", pg: "point guard", sg: "shooting guard", sf: "forward", pf: "forward", lw: "wing", rw: "wing", ld: "defenseman", rd: "defenseman", g: "goalie", pr: "punt returner", kr: "kick returner", ls: "long snapper", p: "punter", k: "kicker" };

function pack(name, cols, lines) {
  const bits = [];
  (cols || []).forEach((col) => bits.push([col.title, ...(col.lines || [])].filter(Boolean).join(", ")));
  (lines || []).forEach((line) => bits.push(line));
  const text = bits.filter(Boolean).join(" ");
  if (!text) return null;
  const section = { name, text };
  if (cols && cols.length) section.cols = cols;
  if (lines && lines.length) section.lines = lines;
  return section;
}

async function coachCard(path, team) {
  const data = await readJson(`https://site.api.espn.com/apis/site/v2/sports/${path}/teams/${team.id}/roster`);
  const coach = ((data && data.coach) || [])[0];
  if (!coach || !coach.lastName) return null;
  const name = [coach.firstName, coach.lastName].filter(Boolean).join(" ");
  const years = Number(coach.experience);
  const lines = [`${team.short || team.name}${Number.isFinite(years) && years > 0 ? `, year ${years}` : ""}`];
  let seasons = [];
  const [sportName, league] = path.split("/");
  try {
    const doc = await readJson(`https://sports.core.api.espn.com/v2/sports/${sportName}/leagues/${league}/coaches/${coach.id}?lang=en&region=us`);
    const ref = String((((doc.careerRecords || [])[0] || {}).$ref) || "").replace(/^http:/, "https:");
    if (ref) {
      const rec = await readJson(ref);
      const career = rec.displayValue || rec.summary || "";
      if (career) lines.push(`Career ${career}`);
    }
    const refs = (doc.coachSeasons || []).map((row) => String(row.$ref || "").replace(/^http:/, "https:")).filter(Boolean);
    const docs = await Promise.all(refs.map((url) => readJson(url).catch(() => null)));
    seasons = docs.filter(Boolean).map((row) => {
      const teamRef = String((row.team || {}).$ref || "");
      const season = (teamRef.match(/seasons\/(\d+)/) || [])[1];
      const teamId = (teamRef.match(/teams\/(\d+)/) || [])[1];
      return season && teamId ? { season, teamId } : null;
    }).filter(Boolean);
  } catch (err) { seasons = []; }
  return { name, teamId: String(team.id), lines, seasons };
}

async function coachVs(path, left, right) {
  if (!left || !right) return [];
  const foe = new Map(right.seasons.map((row) => [row.season, row.teamId]));
  const years = left.seasons.filter((row) => foe.get(row.season) && foe.get(row.season) !== row.teamId);
  const found = [];
  await Promise.all(years.map(async (row) => {
    let sched = {};
    try { sched = await readJson(`https://site.api.espn.com/apis/site/v2/sports/${path}/teams/${row.teamId}/schedule?season=${row.season}`); }
    catch (err) { return; }
    const other = foe.get(row.season);
    for (const ev of sched.events || []) {
      const comp = (ev.competitions || [])[0] || {};
      if (!((comp.status || {}).type || {}).completed) continue;
      const sides = (comp.competitors || []).map((side) => ({
        id: String((side.team || {}).id || ""),
        name: (side.team || {}).shortDisplayName || (side.team || {}).abbreviation || "",
        score: side.score && typeof side.score === "object" ? side.score.displayValue : side.score,
        where: side.homeAway || "",
      }));
      if (!sides.some((side) => side.id === other)) continue;
      const mine = sides.find((side) => side.id === row.teamId) || {};
      const opp = sides.find((side) => side.id === other) || {};
      found.push({ id: String(ev.id || ev.date || ""), when: Date.parse(ev.date || ""), win: Number(mine.score) > Number(opp.score) ? 1 : Number(mine.score) < Number(opp.score) ? -1 : 0, away: sides.find((side) => side.where === "away") || sides[0] || {}, home: sides.find((side) => side.where === "home") || sides[1] || {} });
    }
  }));
  const seen = new Set();
  return found.filter((game) => (seen.has(game.id) ? false : seen.add(game.id))).sort((a, b) => b.when - a.when);
}

function versus(left, right, games) {
  if (!left || !right || !games.length) return [];
  const wins = games.filter((game) => game.win === 1).length;
  const losses = games.filter((game) => game.win === -1).length;
  const ties = games.length - wins - losses;
  const when = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York" });
  const list = games.slice(0, 8).map((game) => {
    const date = Number.isFinite(game.when) ? when.format(game.when) : "";
    return `${game.away.name} ${game.away.score} at ${game.home.name} ${game.home.score}${date ? `, ${date}` : ""}`;
  });
  return [`${left.name.split(" ").pop()} is ${ties ? `${wins}-${losses}-${ties}` : `${wins}-${losses}`} against ${right.name.split(" ").pop()}.`, ...list];
}

function matchCols(data, teams, kickoff) {
  const when = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" });
  const start = Date.parse(kickoff || "");
  const comps = ((((data.header || {}).competitions || [])[0] || {}).competitors) || [];
  return teams.map((team) => {
    const row = comps.find((side) => String((side.team || {}).id || "") === team.id) || {};
    const total = (row.record || []).find((item) => item.type === "total");
    const place = (row.record || []).find((item) => item.type === (row.homeAway === "home" ? "home" : "road") || item.type === row.homeAway);
    const lines = [[total && total.summary, place && `${place.summary} ${row.homeAway === "home" ? "at home" : "on the road"}`].filter(Boolean).join(", ")].filter(Boolean);
    const recent = (data.lastFiveGames || []).find((side) => String((side.team || {}).id || "") === team.id) || {};
    const last = (recent.events || []).map((event) => Date.parse(event.gameDate || "")).filter((stamp) => Number.isFinite(stamp) && (!Number.isFinite(start) || stamp < start)).sort((a, b) => b - a)[0];
    if (Number.isFinite(last) && Number.isFinite(start)) {
      const days = Math.round((start - last) / 86400000);
      const word = days === 1 ? "day" : "days";
      lines.push(days >= 13 ? `Off a bye, ${days} ${word} since the last game` : `${days} ${word} since the last game`);
    }
    (recent.events || []).slice(0, 5).forEach((event) => {
      const foe = (event.opponent || {}).abbreviation || (event.opponent || {}).displayName || "";
      const day = Date.parse(event.gameDate || "");
      const stamp = Number.isFinite(day) ? when.format(day) : "";
      const text = `${event.gameResult || ""} ${event.score || ""} ${event.atVs || ""} ${foe}${stamp ? `, ${stamp}` : ""}`.replace(/\s+/g, " ").trim();
      if (text) lines.push(text);
    });
    return { title: team.short || team.name, lines };
  }).filter((col) => col.lines.length);
}

async function meetings(data, path) {
  const sides = teamsOf(data).map((team) => team.id);
  if (sides.length < 2) return [];
  const year = new Date().getFullYear();
  const found = [];
  for (const season of [year, year - 1, year - 2]) {
    let sched = {};
    try { sched = await readJson(`https://site.api.espn.com/apis/site/v2/sports/${path}/teams/${sides[0]}/schedule?season=${season}`); }
    catch (err) { continue; }
    for (const ev of sched.events || []) {
      const comp = (ev.competitions || [])[0] || {};
      if (!((comp.status || {}).type || {}).completed) continue;
      const rows = (comp.competitors || []).map((side) => ({
        id: String((side.team || {}).id || ""),
        name: (side.team || {}).shortDisplayName || (side.team || {}).abbreviation || "",
        score: side.score && typeof side.score === "object" ? side.score.displayValue : side.score,
        where: side.homeAway || "",
      }));
      if (!rows.some((row) => row.id === sides[1])) continue;
      found.push({ id: String(ev.id || ev.date || ""), when: Date.parse(ev.date || ""), rows });
    }
  }
  const seen = new Set();
  const games = found.filter((game) => (seen.has(game.id) ? false : seen.add(game.id))).sort((a, b) => b.when - a.when).slice(0, 4);
  if (!games.length) return [];
  const when = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York" });
  const lines = games.map((game) => {
    const away = game.rows.find((row) => row.where === "away") || game.rows[0] || {};
    const home = game.rows.find((row) => row.where === "home") || game.rows[1] || {};
    const date = Number.isFinite(game.when) ? when.format(game.when) : "";
    return `${away.name} ${away.score} at ${home.name} ${home.score}${date ? `, ${date}` : ""}`;
  });
  return ["Recent meetings", ...lines];
}

function slotsOf(doc) {
  const slots = [];
  for (const chart of doc.depthchart || []) {
    const positions = chart.positions || {};
    Object.keys(positions).forEach((key) => {
      const athletes = ((positions[key] || {}).athletes || []).map((ath) => ({ id: String(ath.id || ""), name: ath.displayName || "", spot: SPOT[key] || key, key })).filter((ath) => ath.id && ath.name);
      if (athletes.length) slots.push(athletes);
    });
  }
  return slots;
}

function nextName(person, doc, gone, football) {
  const hits = [];
  slotsOf(doc || {}).forEach((athletes) => { const at = athletes.findIndex((ath) => ath.id === person.id); if (at >= 0) hits.push({ athletes, at }); });
  if (football) {
    const pos = String(person.pos || "").toLowerCase();
    const rule = { wr: /^wr/, qb: /^qb/, rb: /^(rb|fb)/, fb: /^fb/, te: /^te/, dt: /^(dt|nt)/, nt: /^(dt|nt)/, de: /de$/, lb: /lb/, cb: /(cb|nb)/, s: /^(fs|ss|s)$/, fs: /^(fs|ss)$/, ss: /^(fs|ss)$/, t: /^(lt|rt)$/, ot: /^(lt|rt)$/, g: /^(lg|rg)$/, c: /^c$/, k: /^k$/, p: /^p$/ }[pos];
    const keyed = (row) => String((row.athletes[0] || {}).key || "");
    const fit = rule ? hits.filter((row) => rule.test(keyed(row))) : hits.filter((row) => !/^(pr|kr)$/.test(keyed(row)));
    const hit = (fit.length ? fit : hits).slice().sort((a, b) => a.at - b.at)[0];
    if (!hit) return { next: "", ahead: "" };
    const next = hit.athletes.slice(hit.at + 1).find((ath) => !gone.has(ath.id));
    const top = hit.athletes[0];
    const ahead = hit.at > 0 && top && top.name && top.name !== person.name && !gone.has(top.id) ? top.name : "";
    return { next: next ? next.name : "", ahead };
  }
  const fit = hits.filter((row) => { const spot = row.athletes[row.at].spot; return spot === person.role || spot.endsWith(` ${person.role}`) || person.role.endsWith(` ${spot}`); }).sort((a, b) => a.at - b.at);
  const hit = fit[0] || hits.slice().sort((a, b) => a.at - b.at)[0];
  if (!hit) return { next: "", ahead: "" };
  const healthy = hit.athletes.filter((ath) => !gone.has(ath.id));
  const next = hit.at === 0 ? healthy.find((ath) => ath.id !== person.id) : healthy[0];
  return { next: next ? next.name : "", ahead: "" };
}

function minuteValue(raw) {
  const text = String(raw == null ? "" : raw).trim();
  if (!text || text === "-" || text === "—") return null;
  const clock = text.match(/^(\d+):(\d+)$/);
  if (clock) return Number(clock[1]) + Number(clock[2]) / 60;
  const num = Number(text);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function foldPlay(name) {
  return String(name || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\b(jr|sr|ii|iii|iv)\b/g, "").replace(/[^a-z\s]/g, "").replace(/\s+/g, " ").trim();
}

async function snapBook() {
  if (snapCache.book.size && Date.now() - snapCache.at < 6 * 60 * 60 * 1000) return snapCache.book;
  const res = await fetch("https://github.com/nflverse/nflverse-data/releases/download/snap_counts/snap_counts_2026.csv", { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) return snapCache.book;
  const lines = (await res.text()).split(/\n/);
  const head = (lines.shift() || "").split(",");
  const at = (name) => head.indexOf(name);
  const book = new Map();
  lines.forEach((line) => {
    if (!line) return;
    const col = line.split(",");
    if (col[at("game_type")] !== "REG") return;
    const off = Number(col[at("offense_pct")]);
    const def = Number(col[at("defense_pct")]);
    const pct = Math.max(Number.isFinite(off) ? off : 0, Number.isFinite(def) ? def : 0);
    const rows = book.get(foldPlay(col[at("player")])) || [];
    rows.push({ week: Number(col[at("week")]) || 0, pct });
    book.set(foldPlay(col[at("player")]), rows);
  });
  book.forEach((rows) => rows.sort((a, b) => b.week - a.week));
  snapCache = { at: Date.now(), book };
  return book;
}

function playText(book, name) {
  const rows = (book && book.get(foldPlay(name))) || [];
  if (!rows.length) return "";
  const pct = (chunk) => `${Math.round((chunk.reduce((sum, row) => sum + row.pct, 0) / chunk.length) * 100)}% of the plays`;
  const bits = [];
  if (rows.length >= 3) bits.push(`Last 3, ${pct(rows.slice(0, 3))}`);
  bits.push(`This season, ${pct(rows)}`);
  return `${bits.join(". ")}.`;
}

function minuteText(rows, year) {
  const played = rows.filter((row) => row.min > 0);
  const avg = (chunk) => { const n = chunk.reduce((sum, row) => sum + row.min, 0) / chunk.length; const shown = Math.round(n * 10) / 10; return `${Number.isInteger(shown) ? shown : shown.toFixed(1)} min`; };
  const bits = [];
  const last = played.find((row) => row.date);
  const when = last ? Date.parse(last.date) : NaN;
  if (Number.isFinite(when)) bits.push(`Last played, ${new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York" }).format(when)}`);
  [[3, "Last 3"], [10, "Last 10"], [50, "Last 50"]].forEach(([n, label]) => { if (played.length >= n) bits.push(`${label}, ${avg(played.slice(0, n))}`); });
  const now = year ? played.filter((row) => row.year === year) : [];
  if (now.length) bits.push(`This season, ${avg(now)}`);
  if (played.length) bits.push(`Career, ${avg(played)}`);
  return bits.length ? `${bits.join(". ")}.` : "";
}

async function minuteRows(path, id) {
  let first = {};
  try { first = await readJson(`https://site.web.api.espn.com/apis/common/v3/sports/${path}/athletes/${id}/gamelog`); }
  catch (err) { return { rows: [], year: 0 }; }
  const names = first.names || [];
  const at = names.indexOf("minutes") >= 0 ? names.indexOf("minutes") : names.findIndex((name) => /timeOnIce|timeofice/i.test(String(name)));
  if (at < 0) return { rows: [], year: 0 };
  const years = (((first.filters || []).find((row) => row.name === "season") || {}).options || []).map((opt) => String(opt.value || "")).filter(Boolean);
  const pull = (doc, year) => {
    const rows = [];
    for (const season of doc.seasonTypes || []) {
      if (/preseason/i.test(String(season.displayName || ""))) continue;
      for (const cat of season.categories || []) {
        for (const item of cat.events || []) {
          const min = minuteValue((item.stats || [])[at]);
          const event = (doc.events || {})[String(item.eventId || "")] || {};
          if (min != null) rows.push({ min, date: String(event.gameDate || ""), id: String(item.eventId || ""), year });
        }
      }
    }
    return rows;
  };
  const current = Number(years[0] || 0);
  const packs = years.length ? await Promise.all(years.map((year) => readJson(`https://site.web.api.espn.com/apis/common/v3/sports/${path}/athletes/${id}/gamelog?season=${year}`).then((doc) => pull(doc, Number(year))).catch(() => []))) : [pull(first, current)];
  const seen = new Set();
  const rows = packs.flat().filter((row) => { const key = row.id || row.date; return key && !seen.has(key) && seen.add(key); }).sort((a, b) => (a.date < b.date ? 1 : -1));
  return { rows, year: current };
}

async function outCols(data, teams, docs, path) {
  const rank = { out: 0, "injured reserve": 0, doubtful: 1, questionable: 2 };
  const gone = new Set();
  const people = [];
  (data.injuries || []).forEach((block) => {
    const teamId = String((block.team || {}).id || "");
    (block.injuries || []).forEach((item) => {
      const status = String(item.status || "").toLowerCase();
      const athlete = item.athlete || {};
      const id = String(athlete.id || "");
      const name = String(athlete.displayName || "");
      if (!Object.prototype.hasOwnProperty.call(rank, status) || !name) return;
      if ((status === "out" || status === "injured reserve") && id) gone.add(id);
      people.push({ teamId, id, name, status, role: String((athlete.position || {}).displayName || "player").toLowerCase(), pos: String((athlete.position || {}).abbreviation || "") });
    });
  });
  const football = /football/.test(path);
  const snaps = football ? await snapBook().catch(() => new Map()) : new Map();
  const logs = new Map();
  if (!football) await Promise.all(people.filter((person) => person.id && (person.status === "out" || person.status === "injured reserve")).map(async (person) => {
    const got = await minuteRows(path, person.id);
    const text = minuteText(got.rows, got.year);
    if (text) logs.set(person.id, text);
  }));
  return teams.map((team, index) => ({
    title: team.short || team.name,
    lines: people.filter((person) => person.teamId === team.id).sort((a, b) => rank[a.status] - rank[b.status]).flatMap((person) => {
      const out = person.status === "out" || person.status === "injured reserve";
      const spot = out ? nextName(person, (docs || [])[index], gone, football) : { next: "", ahead: "" };
      const next = (spot && spot.next) || "";
      const ahead = (spot && spot.ahead) || "";
      const tail = ahead ? `${next}; ${ahead}` : next;
      const line = `${[person.name, person.pos, person.status].filter(Boolean).join(", ")}${tail ? ` (${tail})` : ""}`;
      const log = logs.get(person.id) || (out ? playText(snaps, person.name) : "");
      return log ? [line, log] : [line];
    }),
  })).filter((col) => col.lines.length);
}

function avgLine(overview) {
  const stats = (overview || {}).statistics || {};
  const names = stats.names || [];
  const split = (stats.splits || []).find((row) => row.displayName === "Regular Season") || (stats.splits || [])[0];
  if (!split) return "";
  const pra = ["avgPoints", "avgRebounds", "avgAssists"].map((key) => Number(split.stats[names.indexOf(key)]));
  return [["avgPoints", "PTS"], ["avgRebounds", "REB"], ["avgAssists", "AST"], ["pra", "PRA"], ["avgSteals", "STL"], ["avgMinutes", "MIN"]].map(([key, label]) => {
    if (key === "pra") return pra.every(Number.isFinite) ? `${(pra[0] + pra[1] + pra[2]).toFixed(1)} PRA` : "";
    const at = names.indexOf(key);
    return at >= 0 && split.stats[at] ? `${split.stats[at]} ${label}` : "";
  }).filter(Boolean).join(", ");
}

async function startingFive(path, teams, docs, gone) {
  if (!/basketball/.test(path)) return [];
  const spots = { pg: "PG", sg: "SG", sf: "SF", pf: "PF", c: "C" };
  const cols = await Promise.all(teams.map(async (team, index) => {
    const positions = ((((docs[index] || {}).depthchart || [])[0] || {}).positions) || {};
    const picks = Object.keys(spots).map((key) => {
      const athletes = ((positions[key] || {}).athletes) || [];
      const athlete = athletes.find((ath) => !gone.has(String(ath.id))) || athletes[0];
      return athlete ? { key, athlete } : null;
    }).filter(Boolean);
    const lines = await Promise.all(picks.map(async (row) => {
      let line = "";
      try { line = avgLine(await readJson(`https://site.web.api.espn.com/apis/common/v3/sports/${path}/athletes/${row.athlete.id}/overview`)); }
      catch (err) { line = ""; }
      return `${row.athlete.displayName}, ${spots[row.key]}${line ? `: ${line}` : ""}`;
    }));
    return { title: team.short || team.name, lines };
  }));
  return cols.filter((col) => col.lines.length);
}

function teamsOf(data) {
  const teams = (((((data.header || {}).competitions || [])[0] || {}).competitors) || []).map((row) => ({
    id: String((row.team || {}).id || ""),
    name: String((row.team || {}).displayName || ""),
    short: String((row.team || {}).shortDisplayName || (row.team || {}).displayName || ""),
    homeAway: row.homeAway || "",
  })).filter((team) => team.id);
  const away = teams.find((team) => team.homeAway === "away");
  const home = teams.find((team) => team.homeAway === "home");
  return away && home ? [away, home] : teams;
}

const reads = new Map();

function gameRead(body, board) {
  const key = `${body.match}|${body.kickoff}|${body.sport}|${body.noLead ? "bare" : ""}`;
  const hit = reads.get(key);
  if (hit && Date.now() - hit.at < 10 * 60 * 1000) return hit.promise;
  const promise = readGame(body, board).then((data) => { if (!data.sections.length) reads.delete(key); return data; }, (err) => { reads.delete(key); throw err; });
  reads.set(key, { at: Date.now(), promise });
  return promise;
}

async function readGame(body, board) {
  const game = boardGame(body, board);
  const path = PATHS[game.sport || body.sport];
  if (!path) return { lead: "", sections: [] };
  let id = "";
  try { id = await espnId(path, game); } catch (err) { id = ""; }
  const pull = (eventId) => readJson(`https://site.web.api.espn.com/apis/site/v2/sports/${path}/summary?event=${eventId}`);
  let data = null;
  try { if (id) data = await pull(id); } catch (err) { data = null; }
  if (!data && game.espnId) { try { id = await espnId(path, { ...game, espnId: "" }); if (id) data = await pull(id); } catch (err) { data = null; } }
  if (!data) return { lead: "", sections: [] };
  const sides = teamsOf(data);
  const gone = new Set();
  (data.injuries || []).forEach((block) => (block.injuries || []).forEach((item) => {
    const status = String(item.status || "").toLowerCase();
    if (status === "out" || status === "injured reserve") gone.add(String((item.athlete || {}).id || ""));
  }));
  const coaches = await Promise.all(sides.map((team) => coachCard(path, team).catch(() => null)));
  const [faced, played, depth] = await Promise.all([
    coachVs(path, coaches[0], coaches[1]).catch(() => []),
    meetings(data, path).catch(() => []),
    Promise.all(sides.map((team) => readJson(`https://site.api.espn.com/apis/site/v2/sports/${path}/teams/${team.id}/depthcharts`).catch(() => ({})))),
  ]);
  const [five, outs] = await Promise.all([
    startingFive(path, sides, depth, gone).catch(() => []),
    outCols(data, sides, depth, path).catch(() => []),
  ]);
  const sky = weather(data, game.sport || body.sport);
  const posted = ((board && board.games) || []).find((row) => row.match === (game.match || body.match)) || game;
  const script = await require("./game-script").gameScript(path, game.sport || body.sport, sides, { ...game, spread: game.spread || posted.spread, total: game.total || posted.total }).catch(() => null);
  const sections = [
    script,
    sky ? { name: "Weather", text: sky } : null,
    pack("Coaches", coaches.filter(Boolean).map((coach) => ({ title: coach.name, lines: coach.lines })), versus(coaches[0], coaches[1], faced)),
    pack("Matchup", matchCols(data, sides, game.kickoff), played),
    pack("Who's out", outs, []),
    pack("Starting five", five, []),
  ].filter(Boolean);
  const facts = sections.map((section) => `${section.name}: ${section.text}`).join("\n");
  let lead = "";
  if (!body.noLead) try { lead = await askGame(game.match || body.match, facts); } catch (err) { lead = ""; }
  return { lead, sections };
}

async function coachNote(path, away, home) {
  if (!path || !away || !home || !away.id || !home.id) return "";
  const left = await coachCard(path, { id: away.id, name: away.name, short: away.name }).catch(() => null);
  const right = await coachCard(path, { id: home.id, name: home.name, short: home.name }).catch(() => null);
  if (!left || !right) return "";
  const games = await coachVs(path, left, right).catch(() => []);
  if (!games.length) return `${left.name} and ${right.name} have not coached against each other.`;
  const wins = games.filter((game) => game.win === 1).length;
  const losses = games.filter((game) => game.win === -1).length;
  const ties = games.length - wins - losses;
  return `${left.name} is ${ties ? `${wins}-${losses}-${ties}` : `${wins}-${losses}`} against ${right.name}.`;
}

module.exports = { gameRead, boardRow, coachNote };
