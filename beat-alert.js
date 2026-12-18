/** A beat headline against the FanDuel series. One line when the price has not moved. */
const fs = require("fs");
const path = require("path");
const FILE = path.join(__dirname, "output", "beats.json");
const USAGE = /points|pts|rebounds|\breb\b|assists|\bast\b|threes|three|shots|yards|targets|saves|goals/i;
const SKIP = /first basket|quarter|qtr|\bhalf\b|\b[1-4](?:st|nd|rd|th)\b|either|most|combine|special|to record/i;
const OFFENSE = /points|pts|goals|shots|yards|assists|threes|three/i;
let cache = { at: 0, rows: [], news: null };
function fold(text) {
  return String(text || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
}
function fileBreaks() {
  try {
    const data = JSON.parse(fs.readFileSync(FILE, "utf8"));
    return Array.isArray(data.breaks) ? data.breaks : [];
  } catch (error) {
    return [];
  }
}
function breaksOf(stored) {
  const data = stored && typeof stored === "object" ? stored : null;
  return data && Array.isArray(data.breaks) ? data.breaks : [];
}
async function readBreaks(stored) {
  const remote = breaksOf(stored);
  if (remote.length) return remote;
  const local = fileBreaks();
  if (local.length) return local;
  const url = String(process.env.SUPABASE_URL || "").trim().replace(/\/$/, "");
  const key = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!url || !key) return [];
  try {
    const response = await fetch(url + "/rest/v1/kv?k=eq." + encodeURIComponent("bets/beats.json") + "&select=v", {
      headers: { apikey: key, Authorization: "Bearer " + key },
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) return [];
    const rows = await response.json();
    return breaksOf(rows && rows[0] && rows[0].v);
  } catch (error) {
    return [];
  }
}
function bookOf(books, match) {
  const want = fold(match);
  return (books || []).find((book) => {
    const got = fold(book && book.match);
    return got && want && (got === want || got.includes(want) || want.includes(got));
  }) || null;
}
function family(props, test, at) {
  const rows = [];
  Object.entries(props || {}).forEach(([key, series]) => {
    const parts = String(key).split("\u0001");
    const label = parts[0] || "";
    const market = parts[1] || "";
    if (!test(label, market)) return;
    rows.push({ label, market, series: Array.isArray(series) ? series : [] });
  });
  if (!rows.length) return null;
  const before = rows.some((row) => row.series.some((point) => Number(point[1]) <= at));
  const moved = rows.some((row) => row.series.some((point) => Number(point[1]) > at));
  rows.sort((a, b) => dist(a) - dist(b));
  return { pick: rows[0], rows, stale: before && !moved };
}
function dist(row) {
  const last = row.series[row.series.length - 1];
  const odds = Number(last && last[0]);
  if (!Number.isFinite(odds) || !odds) return 9;
  const chance = odds < 0 ? Math.abs(odds) / (Math.abs(odds) + 100) : 100 / (odds + 100);
  return Math.abs(chance - 0.523);
}
function stat(row) {
  if (!row) return "";
  const blob = `${row.label} ${row.market}`.toLowerCase();
  if (/three/.test(blob)) return "threes";
  if (/\breb/.test(blob) && !/point|pts|assist|ast/.test(blob)) return "rebounds";
  if (/assist|\bast\b/.test(blob) && !/point|pts/.test(blob)) return "assists";
  if (/shot/.test(blob)) return "shots";
  if (/yard/.test(blob)) return "yards";
  if (/goal/.test(blob)) return "goals";
  if (/save/.test(blob)) return "saves";
  if (/point|pts/.test(blob)) return "points";
  return "";
}
function lastName(name) {
  const parts = String(name || "").split(/\s+/).filter(Boolean);
  return parts[parts.length - 1] || name;
}
function firstName(name) {
  const parts = String(name || "").split(/\s+/).filter(Boolean);
  return parts[0] || name;
}
function poss(name) {
  return /s$/i.test(name) ? `${name}'` : `${name}'s`;
}
function samePlayer(label, player) {
  const who = fold(player);
  const got = fold(label);
  return !!who && (got === who || got.startsWith(`${who} `));
}
function clock(ms) {
  const n = typeof ms === "number" ? ms : Date.parse(ms);
  if (!Number.isFinite(n) || !n) return "";
  return `${new Date(n).toLocaleString("en-US", { timeZone: "America/New_York", weekday: "short", hour: "numeric", minute: "2-digit" })} ET`;
}
function money(odds) {
  const n = Number(odds);
  if (!Number.isFinite(n) || !n) return "";
  return n > 0 ? `+${n}` : `${n}`;
}
function stillAt(name, pick) {
  const series = pick && pick.series;
  const last = series && series[series.length - 1];
  const n = money((pick && pick.odds) || (last && last[0]));
  if (!n) return "";
  const plural = /\b(yards|points|rebounds|assists|threes|goals|saves|shots)\b/i.test(name);
  return `${name} ${plural ? "are" : "is"} still ${n}.`;
}
function say(row, own, mates, ml, spread, total) {
  if (/\bthis (?:season|year)\b/i.test((row && row.title) || "")) {
    const when = clock(row.published);
    const who = row.voice ? `${row.voice}${when ? `, ${when}` : ""}: ` : "";
    const price = stillAt("His price", own);
    return price ? `${who}${row.player} is expected back this season, not this week. ${price}` : "";
  }
  const bits = [];
  if (own) {
    const word = stat(own);
    const bit = stillAt(word ? `His ${word}` : "His price", own);
    if (bit) bits.push(bit);
  }
  (mates || []).slice(0, 2).forEach((mate) => {
    const word = stat(mate) || "price";
    const mateName = mate.player || lastName(mate.player);
    const bit = stillAt(`${poss(mateName)} ${word}`, mate);
    if (bit) bits.push(bit);
  });
  const club = row.nick || lastName(row.team);
  if (ml && club) { const bit = stillAt(`The ${poss(club)} moneyline`, ml); if (bit) bits.push(bit); }
  if (spread && club) { const bit = stillAt(`The ${poss(club)} spread`, spread); if (bit) bits.push(bit); }
  if (total) { const bit = stillAt("The total", total); if (bit) bits.push(bit); }
  if (!bits.length) return "";
  const when = clock(row.published);
  const who = row.voice ? `${row.voice}${when ? `, ${when}` : ""}: ` : (row.source && !/google news/i.test(row.source) ? `${String(row.source).split(" - ")[0]}${when ? `, ${when}` : ""}: ` : "");
  const verb = row.status === "out" ? "is out" : row.status === "doubtful" ? "is doubtful" : row.status === "questionable" ? "is questionable" : row.status === "limited" ? "is limited" : row.status === "returning" ? "is expected to play" : row.status === "workout" ? "is working out" : row.status === "claimed" ? "was claimed off waivers" : row.status === "waived" ? "is being waived" : row.status === "offreport" ? "is off the injury report" : row.status === "report" ? "is on the injury report" : row.status === "snaps" ? "is on a count" : "";
  if (!verb) {
    if (!bits.length || !row.title) return "";
    return `${who}${row.title} ${bits.join(" ")}`;
  }
  return `${who}${row.player} ${verb}. ${bits.join(" ")}`;
}
function priceClause(name, look) {
  if (!look || look.kind === "none" || look.kind === "late") return "";
  const now = money(look.kind === "moved" ? look.to : look.odds);
  if (!now) return "";
  if (look.kind === "moved" && money(look.from)) return `${name} moved from ${money(look.from)} to ${now}.`;
  const plural = /\b(yards|points|rebounds|assists|threes|goals|saves|shots)\b/i.test(name);
  return `${name} ${plural ? "are" : "is"} still ${now}.`;
}
function beatVerb(status) {
  if (status === "out") return "is out";
  if (status === "doubtful") return "is doubtful";
  if (status === "questionable") return "is questionable";
  if (status === "limited") return "is limited";
  if (status === "returning") return "is expected to play";
  if (status === "workout") return "is working out";
  if (status === "claimed") return "was claimed off waivers";
  if (status === "waived") return "is being waived";
  if (status === "offreport") return "is off the injury report";
  if (status === "report") return "is on the injury report";
  if (status === "snaps") return "is on a count";
  return "";
}
function noteSay(row, job, price) {
  const player = String(row && row.player || "").trim();
  const title = String(row && row.title || "").replace(/\s+/g, " ").trim();
  const verb = beatVerb(row && row.status);
  const role = job ? `, ${job},` : "";
  const words = title.split(/\s+/).filter(Boolean);
  const generic = words.length < 8 && /\b(expected to play|is limited|will play|cleared to play|is out|is doubtful|is questionable|injury report)\b/i.test(title);
  let head = "";
  if (/\bthis (?:season|year)\b/i.test(title)) head = `${player}${role} is expected back this season, not this week`;
  else if (title && !generic) head = title;
  else if (verb && /\s/.test(player)) head = `${player}${role} ${verb}`;
  else head = title;
  if (!head) return price || "";
  if (!/[.!?]$/.test(head)) head += ".";
  return price ? `${head} ${price}` : head;
}
function beatPriced(ownLook, spreadLook, totalLook, props, bets) {
  const live = (look) => !!(look && look.kind && look.kind !== "none");
  return !!((props && props.length) || (bets && bets.length) || live(ownLook) || live(spreadLook) || live(totalLook));
}
let beatFile = "";
let teamFile = "";
function beatText() {
  if (!beatFile) beatFile = fs.readFileSync(path.join(__dirname, "nfl_bets", "beat_names.py"), "utf8");
  return beatFile;
}
function teamText() {
  if (!teamFile) teamFile = fs.readFileSync(path.join(__dirname, "nfl_bets", "teams.py"), "utf8");
  return teamFile;
}
function abbr(team) {
  const safe = String(team || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const hit = teamText().match(new RegExp(`"${safe}": \\("([A-Z]+)"`));
  return hit ? hit[1] : "";
}
function watched(sport, team, nick) {
  const block = sport === "NFL" ? "NFL_BEATS" : sport === "NBA" ? "NBA_BEATS" : sport === "NHL" ? "NHL_BEATS" : "";
  if (!block) return [];
  const text = beatText();
  const start = text.indexOf(`${block}:`);
  if (start < 0) return [];
  const slice = text.slice(start, text.indexOf("\n}", start));
  const key = sport === "NFL" ? abbr(team) : nick;
  if (!key) return [];
  const hit = slice.match(new RegExp(`"${String(key).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}": \\(([^)]*)\\)`));
  if (!hit) return [];
  return [...hit[1].matchAll(/"([^"]+)"/g)].map((row) => row[1]);
}
function jobOf(pos, sport) {
  const p = String(pos || "").toUpperCase();
  const ball = String(sport || "").toUpperCase() === "NBA" || String(sport || "").toUpperCase() === "WNBA";
  const name = ball
    ? { PG: "point guard", SG: "shooting guard", SF: "small forward", PF: "power forward", C: "center", G: "guard", F: "forward" }[p]
    : { G: "guard", OG: "guard", LG: "guard", RG: "guard", OT: "tackle", LT: "tackle", RT: "tackle", T: "tackle", C: "center", OL: "offensive lineman", RB: "running back", FB: "fullback", WR: "receiver", TE: "tight end", QB: "quarterback", CB: "corner", S: "safety", FS: "safety", SS: "safety", DB: "defensive back", LB: "linebacker", ILB: "linebacker", OLB: "linebacker", MLB: "linebacker", DT: "defensive tackle", DE: "defensive end", DL: "defensive lineman", NT: "nose tackle", EDGE: "edge" }[p];
  return name || "";
}
function sideOf(pos, sport) {
  const p = String(pos || "").toUpperCase();
  if (String(sport || "").toUpperCase() !== "NFL") return p ? "skill" : "";
  if (["G", "OG", "LG", "RG", "OT", "LT", "RT", "T", "C", "OL"].includes(p)) return "line";
  if (["CB", "S", "FS", "SS", "DB", "LB", "ILB", "OLB", "MLB", "DT", "DE", "DL", "NT", "EDGE"].includes(p)) return "defense";
  return p ? "skill" : "";
}
function waitFor(ms) {
  const n = Math.max(0, Math.round(Number(ms) / 60000));
  if (!Number.isFinite(n) || n < 1) return "under a minute";
  const h = Math.floor(n / 60), m = n % 60;
  return h ? `${h} hour${h === 1 ? "" : "s"}${m ? ` ${m} minute${m === 1 ? "" : "s"}` : ""}` : `${n} minute${n === 1 ? "" : "s"}`;
}
function looked(hit, at) {
  const rows = (hit && hit.rows) || [];
  if (!rows.length) return { kind: "none" };
  const before = rows.some((row) => (row.series || []).some((point) => Number(point[1]) <= at));
  const after = rows.filter((row) => (row.series || []).some((point) => Number(point[1]) > at));
  if (!before && after.length) {
    const first = Math.min(...rows.map((row) => Number(row.series[0] && row.series[0][1])).filter((n) => n > 0));
    return { kind: "late", first, label: rows[0].label };
  }
  if (after.length) {
    let best = null;
    let fresh = null;
    rows.forEach((row) => {
      const series = (row.series || []).slice().sort((a, b) => Number(a[1]) - Number(b[1]));
      const prior = series.filter((point) => Number(point[1]) <= at).pop();
      const next = series.find((point) => Number(point[1]) > at && (!prior || Number(point[0]) !== Number(prior[0])));
      if (!next) return;
      const pick = { label: row.label, from: prior && prior[0], to: next[0], at: Number(next[1]), now: series[series.length - 1][0] };
      if (!prior) { if (!fresh || pick.at < fresh.at) fresh = pick; return; }
      if (!best || pick.at < best.at) best = pick;
    });
    const pick = best || fresh;
    if (pick) return { kind: "moved", ...pick, lag: pick.at - at, odds: pick.now };
  }
  if (before) {
    const pick = rows.slice().sort((a, b) => dist(a) - dist(b))[0];
    const last = pick.series[pick.series.length - 1];
    return { kind: "same", label: pick.label, odds: last && last[0], at: last && Number(last[1]) };
  }
  return { kind: "none" };
}
function priceLine(name, look) {
  if (!look || look.kind === "none") return "";
  const price = money(look.odds);
  if (look.kind === "same") return `${name} is still ${price}. That price was written ${clock(look.at)}, before the note.`;
  if (look.kind === "moved") {
    const from = money(look.from);
    const to = money(look.to);
    const wait = waitFor(look.lag);
    const now = look.now != null && Number(look.now) !== Number(look.to) ? ` It is ${money(look.now)} now.` : "";
    const move = from && to ? `was ${from} when the note landed and moved to ${to}` : `moved to ${to || price}`;
    return `${name} ${move} at ${clock(look.at)}${wait ? `, ${wait} later` : ""}.${now}`;
  }
  if (look.kind === "late") return `${name} starts ${clock(look.first)}, after the note.`;
  return "";
}
function known(player, names) {
  const who = fold(player);
  if (!who) return false;
  const hit = (name) => {
    const got = fold(name);
    return got === who || got.startsWith(`${who} `) || who.startsWith(`${got} `);
  };
  return (names || []).some(hit);
}
function pushBet(bets, pick, name) {
  if (!pick || !pick.label) return;
  bets.push({ label: pick.label, market: pick.market || "", name });
}
function pureWord(row) {
  const blob = `${row && row.label} ${row && row.market}`.toLowerCase();
  if (blob.includes("+") && /rushing|receiving|rebound|\breb\b|assist|\bast\b|point|\bpts\b/.test(blob.split("+")[0]) && /rushing|receiving|rebound|\breb\b|assist|\bast\b|point|\bpts\b/.test(blob.split("+").slice(1).join("+"))) return "";
  const words = [];
  if (/three/.test(blob)) words.push("threes");
  if (/rebound|\breb\b/.test(blob)) words.push("rebounds");
  if (/assist|\bast\b/.test(blob)) words.push("assists");
  if (/\bshots?\b/.test(blob)) words.push("shots");
  if (/yard/.test(blob)) words.push("yards");
  if (/goal/.test(blob)) words.push("goals");
  if (/save/.test(blob)) words.push("saves");
  if (/point|\bpts\b/.test(blob)) words.push("points");
  return words.length === 1 ? words[0] : "";
}
function mainLines(rows, player) {
  const order = ["points", "rebounds", "assists", "threes", "yards", "shots", "goals", "saves"];
  const groups = new Map();
  (rows || []).forEach((row) => {
    const word = pureWord(row);
    if (!word) return;
    const have = groups.get(word);
    if (!have || dist(row) < dist(have)) groups.set(word, row);
  });
  return [...groups.entries()].sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0])).map(([word, row]) => ({
    label: row.label,
    market: row.market || "",
    name: `${player} ${word}`,
  }));
}
function one(row, book, people) {
  const names = (people || []).map((person) => person && person.name).filter(Boolean);
  const at = Date.parse(row.published || "");
  if (!book || !book.props || !Number.isFinite(at)) return null;
  const player = row.player;
  const weather = row.status === "weather";
  if (!weather && !known(player, names, book.props)) return null;
  const nick = fold(row.nick || lastName(row.team));
  const club = row.nick || lastName(row.team);
  const own = family(book.props, (label, market) => samePlayer(label, player) && USAGE.test(`${label} ${market}`) && !SKIP.test(`${label} ${market}`), at);
  const mates = [];
  if (!weather) names.filter((name) => fold(name) !== fold(player)).forEach((name) => {
    const hit = family(book.props, (label, market) => samePlayer(label, name) && USAGE.test(`${label} ${market}`) && !SKIP.test(`${label} ${market}`), at);
    if (hit && hit.stale) mates.push({ ...hit.pick, player: name });
  });
  mates.sort((a, b) => dist(a) - dist(b));
  const ml = family(book.props, (label, market) => fold(market) === "moneyline" && nick && fold(label).includes(nick), at);
  const spread = family(book.props, (label, market) => (fold(market) === "spread" || fold(market) === "puck line") && nick && fold(label).includes(nick) && !SKIP.test(`${label} ${market}`), at);
  const offense = !!(own && OFFENSE.test(`${own.pick.label} ${own.pick.market}`));
  const total = offense || weather ? family(book.props, (label, market) => (fold(market) === "total points" || fold(market) === "total goals") && /over/i.test(label), at) : null;
  const ownPick = own && own.stale ? own.pick : null;
  const bets = [];
  if (ownPick) pushBet(bets, ownPick, `${player} ${stat(ownPick) || "price"}`.trim());
  mates.slice(0, 2).forEach((mate) => pushBet(bets, mate, `${mate.player} ${stat(mate) || "price"}`.trim()));
  pushBet(bets, ml && ml.stale ? ml.pick : null, `${club} moneyline`);
  pushBet(bets, spread && spread.stale ? spread.pick : null, `${club} spread`);
  pushBet(bets, total && total.stale ? total.pick : null, "Total");
  const line = say(row, ownPick, mates, ml && ml.stale ? ml.pick : null, spread && spread.stale ? spread.pick : null, total && total.stale ? total.pick : null);
  const self = (people || []).find((person) => person && known(player, [person.name], {}));
  return { line: line && bets.length ? line : "", bets, at, club, own, mates, ml, spread, total, pos: (self && self.pos) || "" };
}
function personKey(row) {
  return `${fold(row.match)}|${row.status}|${fold(row.player).replace(/\b(jr|sr|ii|iii|iv|v)\b/g, "").replace(/\s+/g, " ").trim()}`;
}
function outlet(row) {
  if (row && row.voice) return row.voice;
  if (row && row.source && !/google news/i.test(row.source)) return String(row.source).split(" - ")[0];
  return "";
}
function newest(book) {
  let at = 0;
  Object.values((book && book.props) || {}).forEach((series) => {
    const last = series && series[series.length - 1];
    if (last && Number(last[1]) > at) at = Number(last[1]);
  });
  return at;
}
function betNames(book, player) {
  const who = fold(player);
  const seen = new Set();
  if (!who || !book) return [];
  Object.keys(book.props || {}).forEach((key) => {
    const parts = String(key).split("\u0001");
    if (!fold(`${parts[0]} ${parts[1]}`).includes(who)) return;
    const name = String(parts[1] || "").split(" - ")[0] || parts[0];
    if (fold(name).includes(who)) seen.add(name);
  });
  return [...seen];
}
function story(row, book, people, also) {
  if (row && row.status === "waived" && /\bclaim(?:s|ed|ing)?\b[^.]{0,48}\bwaivers?\b/i.test(row.title || "")) row.status = "claimed";
  if (row && /\b(?:works|working|worked) out\b/i.test(row.title || "")) { row.status = "workout"; row.player = String(row.player || "").replace(/\s+works$/i, ""); }
  const hit = book ? one(row, book, people) : null;
  const club = row.nick || lastName(row.team);
  const job = jobOf(hit && hit.pos, row.sport);
  const side = sideOf(hit && hit.pos, row.sport);
  const at = Date.parse(row.published || "");
  const ownLook = hit ? looked(hit.own, at) : { kind: "none" };
  const mlLook = hit ? looked(hit.ml, at) : { kind: "none" };
  const spreadLook = hit ? looked(hit.spread, at) : { kind: "none" };
  const totalLook = hit ? looked(hit.total, at) : { kind: "none" };
  let moved = 0;
  const watch = (look) => { if (look && look.kind === "moved") moved += 1; };
  watch(ownLook);
  watch(mlLook);
  watch(spreadLook);
  watch(totalLook);
  const read = [];
  if (job) read.push(`${row.player} is a ${club} ${job}.`);
  if (row.played) read.push(row.played);
  const writers = watched(row.sport, row.team, club);
  const said = [row, ...(also || [])].filter((item) => item && (item.source || item.voice || item.title));
  const credits = said.map((item) => `${outlet(item) || "The note"}${clock(item.published) ? `, ${clock(item.published)}` : ""}`).join(". ");
  const beatLine = writers.length ? ` The ${club} beat we watch is ${writers.join(" and ")}.` : "";
  if (credits) read.push(`${credits}.${beatLine}`.replace("..", "."));
  if (row.status === "role") {
    const spreadHit = looked(book && family(book.props, (label, market) => fold(market) === "spread" && !/alternate|quarter|half/i.test(`${label} ${market}`), at), at);
    const totalHit = looked(book && family(book.props, (label, market) => fold(market) === "total points" && /\bover\b/i.test(label), at), at);
    [priceLine(spreadHit.label || "The spread", spreadHit), priceLine(totalHit.label || "The total", totalHit)].forEach((line) => { if (line) read.push(line); });
  }
  const matePicks = [];
  if (side === "skill" && book) {
    const mateMoves = [];
    (people || []).filter((person) => person && fold(person.name) !== fold(row.player)).forEach((person) => {
      const mateHit = family(book.props, (label, market) => samePlayer(label, person.name) && USAGE.test(`${label} ${market}`) && !SKIP.test(`${label} ${market}`), at);
      const look = looked(mateHit, at);
      watch(look);
      const pure = mateHit && (mateHit.rows || []).filter((line) => pureWord(line)).sort((a, b) => dist(a) - dist(b))[0];
      if (pure) matePicks.push({ pick: pure, player: person.name });
      if (look.kind === "moved" && mateMoves.length < 2) mateMoves.push(look);
    });
    mateMoves.forEach((look) => { const line = priceLine(look.label || "A teammate prop", look); if (line) read.push(line); });
  }
  (also || []).forEach((item) => { if (item.title && item.title !== row.title) read.push(item.title); });
  const ownStat = stat(hit && hit.own && hit.own.pick) || "price";
  const parts = [
    [ownLook.kind === "none" ? "" : `His ${ownStat} price`, ownLook, `his ${ownStat} price`],
    [`The ${club} moneyline`, mlLook, "the moneyline"],
    [spreadLook.label || `The ${club} spread`, spreadLook, "the spread"],
    ["The total", totalLook, "the total"],
  ];
  const late = parts.filter(([, look]) => look.kind === "late");
  if (late.length >= 2) {
    const first = Math.min(...late.map(([, look]) => look.first).filter((n) => n > 0));
    const list = late.map((part) => part[2]).filter(Boolean);
    const bunch = list.length > 2 ? `${list.slice(0, -1).join(", ")}, and ${list[list.length - 1]}` : list.join(" and ");
    read.push(`${bunch.charAt(0).toUpperCase()}${bunch.slice(1)} start ${clock(first)}, after the note. We did not see the price from before it.`);
  }
  parts.forEach(([name, look]) => {
    if (!name || (late.length >= 2 && look.kind === "late")) return;
    const line = priceLine(name, look);
    if (line) read.push(line);
  });
  const props = (side === "skill" ? mainLines(hit && hit.own && hit.own.rows, row.player) : []).map((bet) => ({ ...bet, way: /^(returning|role|offreport|news)$/.test(row.status) ? "up" : "down" }));
  const seen = new Set(props.map((bet) => bet.label));
  matePicks.sort((a, b) => dist(a.pick) - dist(b.pick)).slice(0, 3).forEach((mate) => {
    const word = pureWord(mate.pick);
    if (!word || seen.has(mate.pick.label)) return;
    seen.add(mate.pick.label);
    props.push({ label: mate.pick.label, market: mate.pick.market || "", name: `${mate.player} ${word}`, way: /^(returning|role|offreport|news)$/.test(row.status) ? "down" : "up" });
  });
  const bets = (hit && hit.bets) || [];
  const priced = beatPriced(ownLook, spreadLook, totalLook, props, bets);
  const price = priceClause(ownLook.kind !== "none" ? `His ${ownStat}` : (spreadLook.kind !== "none" ? `The ${club} spread` : "The total"), ownLook.kind !== "none" ? ownLook : (spreadLook.kind !== "none" ? spreadLook : totalLook));
  const line = noteSay(row, job ? `${club} ${job}` : "", price);
  const made = { player: row.player, team: row.team || "", nick: club, job: job ? `${club} ${job}` : "", match: row.match || "", sport: row.sport || "", status: row.status, source: outlet(row), voice: row.voice || "", title: row.title || "", published: row.published || "", also: (also || []).map((item) => ({ source: outlet(item), title: item.title || "", published: item.published || "" })), read, line, bets, props, priced, old: moved > 0, sense: row.sense || null };
  return made;
}
function beatNickVerb(row) {
  const nick = String(row && row.nick || "");
  const title = String(row && row.title || "");
  if (!/^(rams|bears|jets|bills)$/i.test(nick)) return false;
  if (new RegExp(`\\bthe ${nick}\\b`, "i").test(title)) return false;
  return new RegExp(`\\b[A-Z][a-z]+(?:\\s+[A-Z][a-z]+)+\\s+${nick}\\s+[A-Z][a-z]+\\b`).test(title);
}
function beatWorth(row) {
  const player = String(row && row.player || "").trim();
  const title = String(row && row.title || "");
  if (beatNickVerb(row)) return false;
  if (row.status !== "weather" && !/\s/.test(player)) return false;
  if (/^(there|what|this|that|here|they|them|then|when|where|how|why|his|her|their|your|about|after|before|today|tonight|tomorrow)$/i.test(player)) return false
  const column = /\b(can tell us|looking ahead|looking back)\b/i.test(title);
  const avail = /\b(ruled out|will not play|won't play|questionable|doubtful|inactive|injur(?:y|ed)|scratched|limited|will play|expected to play|is out|remains out|on ir|waived|waivers|snap count|pitch count)\b/i.test(title);
  if (column && !avail) return false;
  return beatThisWeek(row);
}
function beatSide(match, name) {
  const want = String(name || "").toLowerCase();
  if (!want) return "";
  return String(match || "").split(/\s+@\s+/).find((side) => {
    const got = side.toLowerCase();
    return got.includes(want) || got.split(/\s+/).pop() === want;
  }) || "";
}
function clubHit(side, team) {
  const a = fold(side);
  const b = fold(team);
  if (!a || !b) return false;
  if (a === b || a.endsWith(` ${b}`) || b.endsWith(` ${a}`)) return true;
  const nick = b.split(" ").pop();
  return !!(nick && nick.length > 3 && (a === nick || a.endsWith(` ${nick}`)));
}

function ownsPrice(item, player) {
  const last = fold(player).split(" ").pop();
  if (!last || last.length < 3) return false;
  const hit = (text) => fold(text).includes(last);
  return (item.props || []).some((bet) => hit(bet.label) || hit(bet.name)) || (item.bets || []).some((bet) => hit(bet.label) || hit(bet.name));
}

function senseBrief(item) {
  const fact = item.sense || {};
  return [
    item.player,
    item.sport || "",
    `filed under ${item.team || item.nick || "nobody"}`,
    `game ${item.match || ""}`,
    `status ${item.status || ""}`,
    `headline ${item.title || ""}`,
    `draft ${item.line || ""}`,
    fact.team ? `current team ${fact.team}` : "current team unknown",
    `games this season ${fact.seasonGames == null ? "unknown" : fact.seasonGames}`,
    fact.plays ? "this week's report says he plays" : "this week's report does not say he plays",
    fact.depth ? `depth rank ${fact.depth}` : "",
    item.played || "",
  ].filter(Boolean).join(". ");
}

function senseLineOk(item, line) {
  const text = String(line || "").replace(/\s+/g, " ").trim();
  if (!text || text.length > 280) return "";
  if (/no settled|long run|can.?t promise|cannot promise|past results|1-800|gambler/i.test(text)) return "";
  const last = fold(item.player).split(" ").pop();
  if (item.status !== "weather" && last && last.length > 3 && !fold(text).includes(last)) return "";
  const have = `${item.line || ""} ${(item.props || []).map((bet) => bet.label).join(" ")} ${(item.bets || []).map((bet) => bet.label).join(" ")}`;
  const nums = [...text.matchAll(/[+-]?\d+(?:\.\d+)?/g)].map((hit) => hit[0].replace(/^\+/, ""));
  if (nums.some((num) => !have.includes(num))) return "";
  return text;
}

function senseRead(rows, text) {
  const raw = String(text || "");
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  let parsed = null;
  try { parsed = JSON.parse(raw.slice(start, end + 1)); } catch (error) { return null; }
  const keep = Array.isArray(parsed && parsed.keep) ? parsed.keep : null;
  if (!keep) return null;
  const byId = new Map(keep.map((row) => [String(row && row.id), row]));
  return rows.map((item, index) => {
    const hit = byId.get(String(index + 1));
    if (!hit) return null;
    const line = senseLineOk(item, hit.line);
    if (line) { item.line = /[.!?]$/.test(line) ? line : `${line}.`; item.title = item.line; return item; }
    return senseOf(item, item.sense, item);
  }).filter(Boolean);
}

async function senseAsk(rows) {
  const key = String(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "").trim().replace(/^["']|["']$/g, "");
  if (!key || !rows.length) return null;
  const model = String(process.env.GEMINI_MODEL || "gemini-3.8-flash").trim() || "gemini-3.8-flash";
  const pack = rows.map((item, index) => `${index + 1}. ${senseBrief(item)}`).join("\n");
  const system = "You edit the news on a sports betting site. Keep a note only when a fan would say it changes tonight's bet. Drop a note that is stale, about the wrong team, about practice that does not mean he plays, about a player who has not been playing, or that would make the site look foolish. If you are not sure it is fair, drop it. Reply with JSON only: {\"keep\":[{\"id\":1,\"line\":\"one sentence\"}]}. Omit a note to drop it. The line must name the player. Do not invent a price. Do not hedge.";
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    signal: AbortSignal.timeout(25000),
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts: [{ text: pack }] }],
      generationConfig: { maxOutputTokens: 900 },
    }),
  });
  if (!response.ok) return null;
  const payload = await response.json().catch(() => ({}));
  const parts = ((((payload.candidates || [])[0] || {}).content || {}).parts || []);
  const said = parts.filter((part) => part && part.text && !part.thought).map((part) => part.text).join("\n");
  return senseRead(rows, said);
}

async function senseJudge(rows) {
  const head = rows.slice(0, 24);
  const tail = rows.slice(24).map((item) => senseOf(item, item.sense, item)).filter(Boolean);
  let judged = null;
  try { judged = await senseAsk(head); } catch (error) { judged = null; }
  const kept = judged || head.map((item) => senseOf(item, item.sense, item)).filter(Boolean);
  return kept.concat(tail);
}

function senseOf(row, fact, item) {
  if (!row || row.status === "weather" || !item) return item || null;
  if (!fact || !fact.team) return item;
  const sides = String(row.match || "").split(/\s+@\s+/);
  if (!sides.some((side) => clubHit(side, fact.team))) return null;
  const hope = /^(returning|limited|workout|role|offreport|news|report|snaps)$/.test(row.status || "") || /\b(practic|will play|expected to play|working out|back this season)\b/i.test(row.title || "");
  const quiet = !fact.seasonGames && !fact.plays;
  if (hope && quiet) return null;
  if (!quiet) return item;
  if (!/^(out|doubtful|questionable)$/.test(row.status || "") || !ownsPrice(item, row.player)) return null;
  const his = String(item.line || "").split(/(?<=\.)\s+/).filter((bit) => /^\s*His\b/i.test(bit)).join(" ");
  const head = `${row.player} is not playing tonight.`;
  item.line = his ? `${head} ${his}` : head;
  item.title = head;
  return item;
}

function beatThisWeek(row) {
  const title = String(row && row.title || "");
  const hit = title.match(/\b(?:against|vs\.?|versus|@)\s+(?:the\s+)?([A-Za-z0-9]+)/i);
  if (!hit) return true;
  const foeSide = beatSide(row.match, hit[1]);
  if (!foeSide) return false;
  const filed = beatSide(row.match, row.nick) || beatSide(row.match, String(row.team || "").split(/\s+/).pop());
  return !filed || filed !== foeSide;
}
async function build(stored) {
  let books = [];
  try { const priceLog = require("./price-log"); await priceLog.prime(); books = priceLog.logged(); } catch (error) { books = []; }
  const breaks = (await readBreaks(stored)).filter((row) => row && row.player && row.status && row.match && row.published && !/^(?:nfc|afc)\s+(?:east|west|north|south)$/i.test(String(row.player).trim()) && !/\b(package|ranking)\b/i.test(String(row.player || "")) && !/\b(shows out|singled out)\b/i.test(row.title || "") && !(row.status === "out" && /\bmaps?\s+out\b/i.test(row.title || "")) && !(row.status === "returning" && /\bget(?:ting)? back on track\b/i.test(row.title || "") && !/\b(will play|expected to play|cleared to play|will return|activated|is active)\b/i.test(row.title || "")) && beatWorth(row));
  const who = (() => { try { return require("./who-api"); } catch (error) { return {}; } })();
  const roster = new Map();
  const teams = [];
  breaks.forEach((row) => { const key = `${fold(row.team)}|${String(row.sport || "").toLowerCase()}`; if (row.team && !roster.has(key)) { roster.set(key, null); teams.push([key, row.team, row.sport]); } });
  const sway = require("./sway-api");
  const played = new Map();
  const sense = new Map();
  let injuries = [];
  try { injuries = await who.injuryAll(); } catch (error) { injuries = []; }
  await Promise.all([...new Set(breaks.map((row) => `${row.sport}\u0001${row.player}`))].map(async (key) => {
    const cut = key.indexOf("\u0001");
    const sport = key.slice(0, cut);
    const name = key.slice(cut + 1);
    try { played.set(key, await sway.lastOut(sport, name)); } catch (error) { played.set(key, ""); }
    let fact = null;
    try { fact = await sway.playerSense(sport, name); } catch (error) { fact = null; }
    if (fact) {
      const listed = injuries.find((hit) => who.nameHit && (who.nameHit(hit.player, name) || who.nameHit(name, hit.player)));
      const text = listed ? `${listed.status} ${listed.note}` : "";
      fact.plays = !!(listed && /\b(will play|expected to play|cleared to play|activated|is active)\b/i.test(text) && !/^(out|doubtful)$/.test(listed.status));
      if (!fact.seasonGames && String(sport).toUpperCase() === "NFL" && who.depthSpot) {
        const spot = await who.depthSpot(abbr(fact.team), name).catch(() => null);
        fact.depth = spot ? spot.rank : 0;
      }
    }
    sense.set(key, fact);
  }));
  await Promise.all(teams.map(async ([key, team, sport]) => {
    try {
      const got = await who.teamRoster(team, sport);
      roster.set(key, (got.players || []).map((player) => ({ name: player.name, pos: player.pos || "" })).filter((player) => player.name));
    } catch (error) { roster.set(key, []); }
  }));
  await Promise.all(breaks.filter((row) => row.status === "waived" || row.status === "role").map(async (row) => {
    const sides = String(row.match || "").split(/\s+@\s+/);
    let best = null;
    for (const side of sides) {
      const got = await Promise.resolve().then(() => (who.depthSpot ? who.depthSpot(abbr(side), row.player) : null)).catch(() => null);
      if (got && got.rank && (!best || got.rank < best.rank)) best = got;
    }
    if (best) { row.depth = best.rank; row.ahead = best.ahead || ""; row.spot = best.spot || ""; }
  }));
  const grouped = new Map();
  breaks.forEach((row) => {
    const key = personKey(row);
    const have = grouped.get(key);
    if (have) have.also.push(row);
    else grouped.set(key, { row, also: [] });
  });
  const news = [...grouped.values()].map(({ row, also }) => {
    const book = bookOf(books, row.match); row.played = played.get(`${row.sport}\u0001${row.player}`) || ""; row.sense = sense.get(`${row.sport}\u0001${row.player}`) || null;
    const people = roster.get(`${fold(row.team)}|${String(row.sport || "").toLowerCase()}`) || [];
    try {
      return story(row, book, people, also);
    } catch (error) {
      return { player: row.player, team: row.team || "", nick: row.nick || "", match: row.match, sport: row.sport || "", status: row.status, published: row.published, source: row.source || "", title: row.title || "", read: [], props: [], line: "", bets: [], old: false };
    }
  }).filter((item) => item && item.priced).sort((a, b) => (a.old === b.old ? 0 : a.old ? 1 : -1) || Date.parse(b.published || 0) - Date.parse(a.published || 0));
  const judged = await senseJudge(news);
  judged.forEach((item) => { delete item.sense; });
  const fresh = Date.now() - 36 * 3600000, picked = judged.slice(0, 40), have = new Set(picked);
  judged.forEach((item) => { if (have.has(item) || !item.sport || item.sport === "NFL" || Date.parse(item.published || 0) < fresh || picked.filter((row) => row.sport === item.sport).length >= 12) return; have.add(item); picked.push(item); });
  const lines = [];
  const seen = new Set();
  picked.forEach((item) => {
    if (!item.line || !(item.bets || []).length) return;
    const key = `${item.match}\n${item.line}`;
    if (seen.has(key)) return;
    seen.add(key);
    lines.push({ match: item.match, line: item.line, bets: item.bets });
  });
  return { lines: lines.slice(0, 12), news: picked };
}
async function rows(stored) {
  if (Date.now() - cache.at < 120000 && cache.news && cache.news.length) return { rows: cache.rows, news: cache.news };
  const run = build(stored).then((built) => { if ((built.news || []).length) cache = { at: Date.now(), rows: built.lines || [], news: built.news }; return built; }).catch((error) => ({ lines: [], news: [], error: String((error && error.message) || error) }));
  const built = await Promise.race([run, new Promise((resolve) => setTimeout(() => resolve(null), 20000))]);
  return built ? { rows: built.lines || [], news: built.news || [], error: built.error || "" } : { rows: [], news: [] };
}
module.exports = { rows, say, one, family, senseOf, senseRead };
