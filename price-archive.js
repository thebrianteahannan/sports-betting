/** Local price history. The live log keeps 16 points and deletes a game a week after kickoff. This folder keeps the open, every change, and the close. It is not served and not deployed. */

const fs = require("fs");
const path = require("path");

const DIR = path.join(__dirname, "output", "price-archive");
const seen = new Map();

function safeId(id) {
  return String(id || "").replace(/[^a-zA-Z0-9._-]/g, "_") || "game";
}

function fileOf(id) {
  return path.join(DIR, `${safeId(id)}.jsonl`);
}

function metaOf(id) {
  return path.join(DIR, `${safeId(id)}.json`);
}

function readMeta(id) {
  try { return JSON.parse(fs.readFileSync(metaOf(id), "utf8")); } catch (error) { return {}; }
}

function writeMeta(id, meta) {
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(metaOf(id), JSON.stringify(meta));
}

function loadSeen(id) {
  if (seen.has(id)) return seen.get(id);
  const set = new Set();
  try {
    const text = fs.readFileSync(fileOf(id), "utf8");
    for (const line of text.split("\n")) {
      if (!line) continue;
      const row = JSON.parse(line);
      set.add(`${row.k}|${row.o}|${row.t}`);
    }
  } catch (error) { /* first write */ }
  seen.set(id, set);
  return set;
}

function remember(game) {
  const id = String(game && game.id || "");
  if (!id) return "";
  const meta = readMeta(id);
  const next = {
    ...meta,
    id,
    match: game.match || meta.match || "",
    kickoff: game.kickoff || meta.kickoff || "",
    sport: game.sport || meta.sport || "",
    book: "fanduel",
  };
  if (next.match !== meta.match || next.kickoff !== meta.kickoff || next.sport !== meta.sport || !meta.id) writeMeta(id, next);
  return id;
}

function point(game, key, odds, at) {
  const id = remember(game);
  const when = Number(at);
  const price = Number(odds);
  if (!id || !key || !Number.isFinite(price) || !price || !Number.isFinite(when)) return;
  const set = loadSeen(id);
  const token = `${key}|${price}|${when}`;
  if (set.has(token)) return;
  set.add(token);
  fs.appendFileSync(fileOf(id), `${JSON.stringify({ k: key, o: price, t: when })}\n`);
}

function backfill(games) {
  (games || []).forEach((game) => {
    if (!game || !game.props) return;
    const id = remember(game);
    if (!id) return;
    const set = loadSeen(id);
    const fresh = [];
    Object.entries(game.props).forEach(([key, series]) => {
      (series || []).forEach((pair) => {
        const price = Number(pair && pair[0]);
        const when = Number(pair && pair[1]);
        if (!Number.isFinite(price) || !price || !Number.isFinite(when)) return;
        const token = `${key}|${price}|${when}`;
        if (set.has(token)) return;
        set.add(token);
        fresh.push(JSON.stringify({ k: key, o: price, t: when }));
      });
    });
    if (fresh.length) fs.appendFileSync(fileOf(id), `${fresh.join("\n")}\n`);
  });
}

function rowsOf(id) {
  const by = new Map();
  let text = "";
  try { text = fs.readFileSync(fileOf(id), "utf8"); } catch (error) { return by; }
  for (const line of text.split("\n")) {
    if (!line) continue;
    let row = null;
    try { row = JSON.parse(line); } catch (error) { continue; }
    if (!row || !row.k) continue;
    const list = by.get(row.k) || [];
    list.push(row);
    by.set(row.k, list);
  }
  return by;
}

function seal(game) {
  backfill([game]);
  const id = String(game && game.id || "");
  if (!id) return;
  const kick = Date.parse(game.kickoff || "");
  const props = {};
  rowsOf(id).forEach((list, key) => {
    const ordered = list.slice().sort((a, b) => a.t - b.t);
    const start = ordered[0];
    const before = Number.isFinite(kick) ? ordered.filter((row) => row.t <= kick) : ordered;
    const pool = before.length ? before : ordered;
    const close = pool[pool.length - 1];
    props[key] = { start: [start.o, start.t], close: [close.o, close.t], n: ordered.length };
  });
  const meta = readMeta(id);
  writeMeta(id, { ...meta, id, match: game.match || meta.match || "", kickoff: game.kickoff || meta.kickoff || "", sport: game.sport || meta.sport || "", book: "fanduel", sealed: Date.now(), props });
}

function board(events, sport, at) {
  const when = Number(at) || Date.now();
  const day = new Date(when).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  const lines = [];
  (events || []).forEach((event) => {
    if (!event || !event.odds) return;
    const teams = event.teams || {};
    const away = teams.away && teams.away.names && teams.away.names.long;
    const home = teams.home && teams.home.names && teams.home.names.long;
    const match = away && home ? `${away} @ ${home}` : "";
    const kick = (event.status && event.status.startsAt) || "";
    const id = event.eventID || "";
    Object.values(event.odds).forEach((odd) => {
      const books = odd && odd.byBookmaker;
      if (!books) return;
      Object.entries(books).forEach(([book, row]) => {
        const put = (price, line) => {
          const odds = Number(String(price == null ? "" : price).replace("+", ""));
          if (!Number.isFinite(odds) || !odds) return;
          lines.push(JSON.stringify({ e: id, m: match, k: kick, s: sport || "", q: odd.oddID || "", b: book, o: odds, l: line == null ? null : Number(line), t: when }));
        };
        if (row && row.available !== false) put(row.odds, row.overUnder != null ? row.overUnder : row.spread);
        (row && row.altLines || []).forEach((alt) => { if (alt) put(alt.odds, alt.overUnder != null ? alt.overUnder : alt.spread); });
      });
    });
  });
  if (!lines.length) return;
  const dir = path.join(DIR, "books");
  fs.mkdirSync(dir, { recursive: true });
  fs.appendFileSync(path.join(dir, `${day}.jsonl`), `${lines.join("\n")}\n`);
}

module.exports = { point, backfill, seal, board };
