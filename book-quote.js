/** Hard Rock's price on the same number, from the book log and the game total. */

const fs = require("fs");
const path = require("path");

const STATS = [
  [/threes|3-?point|3pt/, "threePointersMade"],
  [/rebound/, "rebounds"],
  [/assist/, "assists"],
  [/reception/, "receiving_receptions"],
  [/receiving/, "receiving_yards"],
  [/rushing/, "rushing_yards"],
  [/passing/, "passing_yards"],
  [/points|\bpts\b/, "points"],
];

let bookIndex = null;
const totalAt = new Map();

function fold(text) {
  return String(text || "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
}

function eat(map, line) {
  if (!line.includes("hardrockbet")) return;
  let row;
  try { row = JSON.parse(line); } catch (error) { return; }
  if (!row || row.b !== "hardrockbet" || row.l == null || !row.o) return;
  map.set(`${row.m}|${row.q}|${Number(row.l)}`, Number(row.o));
}

function index() {
  if (bookIndex) return bookIndex;
  bookIndex = new Promise((resolve) => {
    const map = new Map();
    const day = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
    const file = path.join(__dirname, "output", "price-archive", "books", `${day}.jsonl`);
    const stream = fs.createReadStream(file, { encoding: "utf8" });
    let buf = "";
    stream.on("data", (chunk) => {
      buf += chunk;
      const lines = buf.split("\n");
      buf = lines.pop();
      lines.forEach((line) => eat(map, line));
    });
    stream.on("end", () => { if (buf) eat(map, buf); resolve(map); });
    stream.on("error", () => resolve(map));
  });
  return bookIndex;
}

function wantOf(leg) {
  const text = `${leg.label || ""} ${leg.market || ""}`;
  const plus = text.match(/(\d+(?:\.\d+)?)\s*\+/);
  const num = text.match(/(\d+(?:\.\d+)?)/);
  if (plus) return { line: Number(plus[1]) - 0.5, side: "over" };
  if (!num) return null;
  const under = /\bunder\b/i.test(text);
  return { line: Number(num[1]), side: under ? "under" : "over" };
}

function statOf(leg) {
  const text = fold(`${leg.market || ""} ${leg.label || ""}`);
  if (/\btotal\b/.test(text)) return "total";
  const hit = STATS.find(([test]) => test.test(text));
  return hit ? hit[1] : "";
}

function tokensOf(leg) {
  const raw = String(leg.player || "").trim();
  const name = raw && !/^(over|under)$/i.test(raw) ? raw : String(leg.label || "").split(/\d/)[0];
  return fold(name).split(" ").filter((word) => word.length > 2 && !/^(over|under|total|points|pts)$/.test(word));
}

function keyOf(leg) {
  return `${leg.match || ""}|${leg.label || ""}|${leg.market || ""}`;
}

async function totals(map, sport) {
  const key = process.env.SPORTSGAMEODDS_API_KEY;
  if (!key || !/^(NBA|NFL)$/.test(sport)) return;
  const held = totalAt.get(sport);
  if (held && Date.now() - held < 20 * 60 * 1000) return;
  totalAt.set(sport, Date.now());
  const url = new URL("https://api.sportsgameodds.com/v2/events");
  url.searchParams.set("apiKey", String(key).trim());
  url.searchParams.set("leagueID", sport);
  url.searchParams.set("oddsAvailable", "true");
  url.searchParams.set("ended", "false");
  url.searchParams.set("limit", "30");
  url.searchParams.set("bookmakerID", "hardrockbet");
  url.searchParams.set("oddID", "points-all-game-ou-over,points-all-game-ou-under");
  url.searchParams.set("includeAltLines", "true");
  const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!response.ok) return;
  const body = await response.json();
  (body.data || []).forEach((event) => {
    const teams = event.teams || {};
    const away = teams.away && teams.away.names && teams.away.names.long;
    const home = teams.home && teams.home.names && teams.home.names.long;
    if (!away || !home) return;
    const match = `${away} @ ${home}`;
    Object.values(event.odds || {}).forEach((odd) => {
      const book = odd && odd.byBookmaker && odd.byBookmaker.hardrockbet;
      if (!book) return;
      const rows = [{ overUnder: book.overUnder, odds: book.odds }].concat(book.altLines || []);
      rows.forEach((row) => { if (row && row.odds != null && row.overUnder != null) map.set(`${match}|${odd.oddID}|${Number(row.overUnder)}`, Number(String(row.odds).replace("+", ""))); });
    });
  });
}

function priceOf(map, leg) {
  const want = wantOf(leg);
  const stat = statOf(leg);
  if (!want || !stat || !leg.match) return null;
  if (stat === "total") {
    const odds = map.get(`${leg.match}|points-all-game-ou-${want.side}|${want.line}`);
    return Number.isFinite(odds) ? odds : null;
  }
  const tokens = tokensOf(leg);
  if (tokens.length < 2) return null;
  const tail = `-game-ou-${want.side}`;
  let odds = null;
  map.forEach((price, id) => {
    if (!id.startsWith(`${leg.match}|${stat}-`) || !id.endsWith(`|${want.line}`)) return;
    const odd = id.slice(leg.match.length + 1, id.lastIndexOf("|"));
    if (!odd.endsWith(tail)) return;
    const blob = odd.toLowerCase().replace(/_/g, " ");
    if (tokens.every((word) => blob.includes(word))) odds = price;
  });
  return Number.isFinite(odds) ? odds : null;
}

async function quoteLegs(legs) {
  const list = Array.isArray(legs) ? legs.slice(0, 24) : [];
  const map = await index();
  const sports = [...new Set(list.filter((leg) => statOf(leg) === "total").map((leg) => leg.sport || "NBA"))];
  await Promise.all(sports.map((sport) => totals(map, sport).catch(() => null)));
  return { prices: list.map((leg) => ({ key: keyOf(leg), odds: priceOf(map, leg) })) };
}

module.exports = { quoteLegs };
