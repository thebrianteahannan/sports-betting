/** A beat headline against the FanDuel series. One line when the price has not moved. */
const fs = require("fs");
const path = require("path");

const FILE = path.join(__dirname, "output", "beats.json");
const USAGE = /points|pts|rebounds|\breb\b|assists|\bast\b|threes|three|shots|yards|targets|saves|goals/i;
const SKIP = /first basket|quarter|qtr|\bhalf\b|\b[1-4](?:st|nd|rd|th)\b|either|most|combine|special|to record/i;
const OFFENSE = /points|pts|goals|shots|yards|assists|threes|three/i;

let cache = { at: 0, rows: [] };

function fold(text) {
  return String(text || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
}

function readBreaks() {
  try {
    const data = JSON.parse(fs.readFileSync(FILE, "utf8"));
    return Array.isArray(data.breaks) ? data.breaks : [];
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
  return { pick: rows[0], stale: before && !moved };
}

function dist(row) {
  const last = row.series[row.series.length - 1];
  const odds = Number(last && last[0]);
  if (!Number.isFinite(odds) || !odds) return 9;
  const chance = odds < 0 ? Math.abs(odds) / (Math.abs(odds) + 100) : 100 / (odds + 100);
  return Math.abs(chance - 0.523);
}

function stat(row) {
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

function say(row, own, mates, ml, spread, total) {
  const back = row.status === "returning";
  const bits = [];
  if (own) {
    const word = stat(own);
    bits.push(word ? (back ? `His ${word} price has not shortened.` : `His ${word} price is still the same.`) : (back ? "His price has not shortened." : "His price is still the same."));
  }
  mates.slice(0, 2).forEach((mate) => {
    const word = stat(mate) || "price";
    bits.push(back ? `${poss(lastName(mate.player))} ${word} price has not lengthened.` : `${poss(lastName(mate.player))} ${word} price has not shortened.`);
  });
  const club = row.nick || lastName(row.team);
  if (ml && club) bits.push(back ? `The ${poss(club)} moneyline has not shortened.` : `The ${poss(club)} moneyline has not moved.`);
  if (spread && club) bits.push(`The ${poss(club)} spread has not moved.`);
  if (total && !back) bits.push("The total has not moved.");
  if (!bits.length) return "";
  const who = row.voice ? `${row.voice}: ` : (row.source && !/google news/i.test(row.source) ? `${String(row.source).split(" - ")[0]}: ` : "");
  const verb = row.status === "out" ? "is out" : row.status === "doubtful" ? "is doubtful" : row.status === "questionable" ? "is questionable" : row.status === "limited" ? "is limited" : row.status === "returning" ? "is expected to play" : "";
  if (!verb) return "";
  return `${who}${firstName(row.player)} ${verb}. ${bits.join(" ")}`;
}

function known(player, names, props) {
  const who = fold(player);
  if (!who) return false;
  const hit = (name) => {
    const got = fold(name);
    return got === who || got.startsWith(`${who} `) || who.startsWith(`${got} `);
  };
  if ((names || []).some(hit)) return true;
  return Object.keys(props || {}).some((key) => hit(String(key).split("\u0001")[0].replace(/\s+(\d+\+|over|under).*$/i, "")));
}

function one(row, book, names) {
  const at = Date.parse(row.published || "");
  if (!book || !book.props || !Number.isFinite(at)) return "";
  const player = row.player;
  if (!known(player, names, book.props)) return "";
  const nick = fold(row.nick || lastName(row.team));
  const own = family(book.props, (label, market) => samePlayer(label, player) && USAGE.test(`${label} ${market}`) && !SKIP.test(`${label} ${market}`), at);
  const mates = [];
  names.filter((name) => fold(name) !== fold(player)).forEach((name) => {
    const hit = family(book.props, (label, market) => samePlayer(label, name) && USAGE.test(`${label} ${market}`) && !SKIP.test(`${label} ${market}`), at);
    if (hit && hit.stale) mates.push({ ...hit.pick, player: name });
  });
  mates.sort((a, b) => dist(a) - dist(b));
  const ml = family(book.props, (label, market) => fold(market) === "moneyline" && nick && fold(label).includes(nick), at);
  const spread = family(book.props, (label, market) => (fold(market) === "spread" || fold(market) === "puck line") && nick && fold(label).includes(nick) && !SKIP.test(`${label} ${market}`), at);
  const offense = !!(own && OFFENSE.test(`${own.pick.label} ${own.pick.market}`));
  const total = offense ? family(book.props, (label, market) => (fold(market) === "total points" || fold(market) === "total goals") && /over/i.test(label), at) : null;
  return say(row, own && own.stale ? own.pick : null, mates, ml && ml.stale ? ml.pick : null, spread && spread.stale ? spread.pick : null, total && total.stale ? total.pick : null);
}

async function build() {
  const priceLog = require("./price-log");
  await priceLog.prime();
  const books = priceLog.logged();
  const breaks = readBreaks().filter((row) => row && row.player && row.status && row.match && row.published);
  const who = require("./who-api");
  const roster = new Map();
  const teams = [];
  breaks.forEach((row) => {
    const key = `${fold(row.team)}|${String(row.sport || "").toLowerCase()}`;
    if (row.team && !roster.has(key)) {
      roster.set(key, null);
      teams.push([key, row.team, row.sport]);
    }
  });
  await Promise.all(teams.map(async ([key, team, sport]) => {
    try {
      const got = await who.teamRoster(team, sport);
      roster.set(key, (got.players || []).map((player) => player.name).filter(Boolean));
    } catch (error) {
      roster.set(key, []);
    }
  }));
  const lines = [];
  const said = new Set();
  breaks.forEach((row) => {
    const who = fold(row.player).replace(/\b(jr|sr|ii|iii|iv|v)\b/g, "").replace(/\s+/g, " ").trim();
    const key = `${fold(row.match)}|${row.status}|${who}`;
    if (said.has(key)) return;
    const book = bookOf(books, row.match);
    const names = roster.get(`${fold(row.team)}|${String(row.sport || "").toLowerCase()}`) || [];
    const line = one(row, book, names);
    if (!line) return;
    said.add(key);
    lines.push({ match: row.match, line });
  });
  const seen = new Set();
  return lines.filter((row) => {
    const key = `${row.match}\n${row.line}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 12);
}

async function rows() {
  if (Date.now() - cache.at < 60000) return { rows: cache.rows };
  const built = await build().catch(() => []);
  cache = { at: Date.now(), rows: built };
  return { rows: built };
}

module.exports = { rows, say, one, family };
