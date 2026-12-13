/** Styles that stay up. Sport, market, side, price band, and one tag. A $5 bet on each settled pick. */

const EDGE_MIN_N = 8;
const EDGE_MIN_HALF = 4;

function edgeStyleFamily(market) {
  const text = String(market || "").toLowerCase();
  if (/\b(qtr|quarter|half|first|last|most|either)\b/.test(text)) return "";
  if (/any ?time touchdown|touchdown scorer|to score \d\+ touchdown/.test(text)) return "Anytime TD";
  if (/pass/.test(text) && /rush/.test(text) && /yd|yard/.test(text)) return "Passing + rushing yards";
  if (/pass/.test(text) && /td|touchdown/.test(text)) return "Passing TDs";
  if (/pass/.test(text) && /yd|yard/.test(text)) return "Passing yards";
  if (/rush/.test(text) && /receiv/.test(text)) return "Rushing + receiving yards";
  if (/rush/.test(text) && /yd|yard/.test(text)) return "Rushing yards";
  if (/rush/.test(text) && /attempt/.test(text)) return "Rushing attempts";
  if (/receiv/.test(text) && /yd|yard/.test(text)) return "Receiving yards";
  if (/reception/.test(text)) return "Receptions";
  if (/three/.test(text)) return "Threes";
  if (/pts \+ reb \+ ast|points \+ rebounds \+ assists/.test(text)) return "Pts + reb + ast";
  if (/\bpoints\b/.test(text) && !/rebound|assist/.test(text)) return "Points";
  if (/rebound/.test(text) && !/assist|point/.test(text)) return "Rebounds";
  if (/assist/.test(text) && !/rebound|point/.test(text)) return "Assists";
  if (/shot/.test(text)) return "Shots";
  if (/\bgoals?\b/.test(text)) return "Goals";
  if (/save/.test(text)) return "Saves";
  if (/moneyline/.test(text)) return "Moneyline";
  if (/spread/.test(text)) return "Spread";
  if (/\btotal\b/.test(text)) return "Total";
  return "";
}

function edgeStyleSide(label) {
  const text = String(label || "");
  if (/\bunder\b/i.test(text)) return "Under";
  if (/\bover\b/i.test(text)) return "Over";
  return "";
}

function edgeStyleBand(pick) {
  const kind = pick.kind || "";
  if (kind === "payout") return "EV";
  if (kind === "safe" || kind === "balanced") return kind[0].toUpperCase() + kind.slice(1);
  const odds = Number(pick.odds);
  if (!Number.isFinite(odds) || !odds) return "";
  return odds <= -150 ? "Safe" : odds <= 100 ? "Balanced" : "EV";
}

function edgeStyleTags(pick) {
  const tags = [];
  if (pick.tier === "good") tags.push("Good bet");
  if (pick.basis === "math" || pick.basis === "both") tags.push("Math");
  if (pick.basis === "script" || pick.basis === "both") tags.push("Script");
  if (pick.role === "solid") tags.push("Steady role");
  if (pick.role === "thin") tags.push("Thin role");
  if (pick.cushion === true) tags.push("Cushion");
  if (pick.flow) tags.push("Game flow");
  if (pick.weather) tags.push("Weather");
  if (pick.pace) tags.push("Pace");
  if (pick.usage) tags.push("Usage");
  return tags;
}

function edgeStyleCash(odds, won) {
  const price = Number(odds);
  if (!Number.isFinite(price) || !price) return null;
  if (won) return Math.round(5 * (price > 0 ? price / 100 : 100 / -price) * 100) / 100;
  return -5;
}

function edgeStyleImplied(odds) {
  const price = Number(odds);
  if (!Number.isFinite(price) || !price) return null;
  return price < 0 ? (-price) / ((-price) + 100) : 100 / (price + 100);
}

function edgeStyleBag() {
  return { n: 0, won: 0, cash: 0, need: 0 };
}

function edgeStyleAdd(row, cash, won, need) {
  row.n += 1;
  if (won) row.won += 1;
  row.cash = Math.round((row.cash + cash) * 100) / 100;
  row.need += need;
}

function edgeStyleNames(pick) {
  const sport = String(pick.sport || "").toUpperCase();
  const stat = edgeStyleFamily(pick.market);
  const band = edgeStyleBand(pick);
  const side = edgeStyleSide(pick.label);
  const tags = edgeStyleTags(pick);
  if (!sport || !stat) return [];
  const head = [sport, stat, side].filter(Boolean).join(" ");
  const names = new Set([head]);
  if (band) names.add(`${head} · ${band}`);
  tags.forEach((tag) => {
    names.add(`${head} · ${tag}`);
    if (band) names.add(`${head} · ${band} · ${tag}`);
  });
  return [...names];
}

function edgeStyleSearch(rows) {
  const books = new Map();
  let used = 0;
  (rows || []).forEach((game) => {
    const kick = Date.parse(game && game.kickoff) || 0;
    (game && game.picks || []).forEach((pick) => {
      if (!pick || (pick.result !== "won" && pick.result !== "lost")) return;
      const cash = edgeStyleCash(pick.odds, pick.result === "won");
      const need = edgeStyleImplied(pick.odds);
      if (cash == null || need == null) return;
      const names = edgeStyleNames({ ...pick, sport: pick.sport || game.sport || "" });
      if (!names.length) return;
      used += 1;
      names.forEach((name) => {
        const book = books.get(name) || { name, all: edgeStyleBag(), early: edgeStyleBag(), late: edgeStyleBag(), kicks: [] };
        edgeStyleAdd(book.all, cash, pick.result === "won", need);
        book.kicks.push(kick);
        books.set(name, book);
      });
    });
  });
  books.forEach((book) => {
    const kicks = book.kicks.slice().sort((a, b) => a - b);
    book.mid = kicks[Math.floor(kicks.length / 2)] || 0;
  });
  (rows || []).forEach((game) => {
    const kick = Date.parse(game && game.kickoff) || 0;
    (game && game.picks || []).forEach((pick) => {
      if (!pick || (pick.result !== "won" && pick.result !== "lost")) return;
      const cash = edgeStyleCash(pick.odds, pick.result === "won");
      const need = edgeStyleImplied(pick.odds);
      if (cash == null || need == null) return;
      edgeStyleNames({ ...pick, sport: pick.sport || game.sport || "" }).forEach((name) => {
        const book = books.get(name);
        if (!book) return;
        edgeStyleAdd(kick <= book.mid ? book.early : book.late, cash, pick.result === "won", need);
      });
    });
  });
  const listed = [...books.values()].filter((book) => book.all.n >= EDGE_MIN_N);
  listed.forEach((book) => {
    const hit = book.all.won / book.all.n;
    const price = book.all.need / book.all.n;
    const earlyOk = !(book.early.n >= EDGE_MIN_HALF && book.early.cash < 0);
    const lateOk = !(book.late.n >= EDGE_MIN_HALF && book.late.cash < 0);
    book.up = book.all.cash > 0.004 && hit > price && earlyOk && lateOk;
  });
  const kept = listed.filter((book) => book.up).sort((a, b) => b.all.cash - a.all.cash || b.all.n - a.all.n);
  listed.sort((a, b) => (b.up - a.up) || (b.all.cash - a.all.cash) || (b.all.n - a.all.n));
  return { used, kept, rows: listed };
}

function edgeStyleShown(kept) {
  const drop = new Set();
  (kept || []).forEach((book) => {
    (kept || []).forEach((other) => {
      if (other.name.length <= book.name.length) return;
      if (!other.name.startsWith(`${book.name} · `)) return;
      if (other.all.n === book.all.n && other.all.cash === book.all.cash) drop.add(other.name);
    });
  });
  return (kept || []).filter((book) => !drop.has(book.name));
}

let edgeStyleBook = null;
let edgeStyleRows = null;

function edgeStyleFill(history) {
  const found = edgeStyleSearch(history);
  edgeStyleBook = new Map(edgeStyleShown(found.kept).map((book) => [book.name, book]));
  edgeStyleRows = edgeStyleShown(found.rows || found.kept);
  return edgeStyleBook;
}

function edgeStyleSport(pick) {
  if (typeof homePickSport === "function") {
    const sport = homePickSport(pick);
    if (sport) return sport;
  }
  return pick.sport || pick.league || "";
}

function edgeStyleMatch(pick) {
  if (!edgeStyleBook || !pick) return null;
  const names = edgeStyleNames({ ...pick, sport: edgeStyleSport(pick) });
  let best = null;
  names.forEach((name) => {
    const book = edgeStyleBook.get(name);
    if (!book) return;
    if (!best || book.name.length > best.name.length) best = book;
  });
  return best;
}

function edgeStyleMoney(n) {
  if (typeof startMoney === "function") return startMoney(n);
  const sign = n > 0 ? "+" : n < 0 ? "-" : "";
  return `${sign}$${Math.abs(n).toFixed(2)}`;
}

function edgeStyleSay(pick) {
  const book = edgeStyleMatch(pick);
  if (!book || !book.all.n) return null;
  const hit = Math.round((100 * book.all.won) / book.all.n);
  const price = Math.round((100 * book.all.need) / book.all.n);
  const bets = `${book.all.n} bet${book.all.n === 1 ? "" : "s"}`;
  return {
    name: book.name,
    cash: book.all.cash,
    tone: "up",
    text: `${book.name} is ${edgeStyleMoney(book.all.cash)} on ${bets}, $5 on each. They hit ${hit}%. The price needs ${price}%.`,
  };
}

const EDGE_BET = {
  "Anytime TD": "an anytime touchdown",
  "Passing + rushing yards": "passing and rushing yards",
  "Passing TDs": "passing touchdowns",
  "Passing yards": "passing yards",
  "Rushing + receiving yards": "rushing and receiving yards",
  "Rushing yards": "rushing yards",
  "Rushing attempts": "rushing attempts",
  "Receiving yards": "receiving yards",
  Receptions: "receptions",
  Threes: "threes",
  "Pts + reb + ast": "points, rebounds, and assists",
  Points: "points",
  Rebounds: "rebounds",
  Assists: "assists",
  Shots: "shots",
  Goals: "goals",
  Saves: "saves",
  Moneyline: "the moneyline",
  Spread: "the spread",
  Total: "the game total",
};

function edgeStyleHead(name) {
  const bits = String(name || "").split(" · ");
  const head = bits[0] || "";
  const sport = head.split(" ")[0] || "";
  let market = head.slice(sport.length).trim();
  let side = "";
  if (/\sOver$/.test(market)) { side = "Over"; market = market.slice(0, -5).trim(); }
  else if (/\sUnder$/.test(market)) { side = "Under"; market = market.slice(0, -6).trim(); }
  return { sport, market, side, tags: bits.slice(1) };
}

function edgeStyleBetLine(market, side) {
  const say = EDGE_BET[market] || String(market || "").toLowerCase();
  const team = market === "Moneyline" || market === "Spread" || market === "Total";
  if (market === "Anytime TD" && !side) return "The bet is an anytime touchdown.";
  if (side === "Over") return `The bet is over the ${say} line.`;
  if (side === "Under") return `The bet is under the ${say} line.`;
  if (team) return `The bet is ${say}.`;
  return `The bet is on ${say}.`;
}

function edgeStyleTagLine(tag, sport) {
  if (typeof tagStackLine !== "function") return "";
  return tagStackLine(`${tag} - ${sport}`) || tagStackLine(tag);
}

function edgeStyleNote(name, escHtml) {
  const { sport, market, side, tags } = edgeStyleHead(name);
  const parts = [];
  if (market) parts.push({ label: [market, side].filter(Boolean).join(" "), line: edgeStyleBetLine(market, side) });
  tags.forEach((tag) => {
    const line = edgeStyleTagLine(tag, sport);
    if (line) parts.push({ label: tag, line });
  });
  if (!parts.length) return "";
  if (parts.length === 1) return escHtml(parts[0].line);
  return parts.map((part) => `<span><b>${escHtml(part.label)}.</b> ${escHtml(part.line)}</span>`).join("");
}

function edgeStyleHtml(history) {
  if (history && history.length) edgeStyleFill(history);
  const rows = edgeStyleRows || [...(edgeStyleBook || new Map()).values()];
  if (!rows.length || typeof recordListHtml !== "function") return "";
  const escHtml = (text) => (typeof esc === "function" ? esc(text) : String(text == null ? "" : text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])));
  return recordListHtml("Styles", rows.map((book) => {
    const hit = Math.round((100 * book.all.won) / book.all.n);
    const price = Math.round((100 * book.all.need) / book.all.n);
    const bets = `${book.all.n} bet${book.all.n === 1 ? "" : "s"}`;
    const tone = book.up ? "up" : book.all.cash < -0.004 ? "down" : "flat";
    return { name: book.name, money: edgeStyleMoney(book.all.cash), line: `${bets}, $5 on each · hit ${hit}% · the price needs ${price}%`, tone, note: edgeStyleNote(book.name, escHtml) };
  }));
}

const edgeStyleRoot = typeof window === "undefined" ? globalThis : window;
edgeStyleRoot.edgeStyleFill = edgeStyleFill;
edgeStyleRoot.edgeStyleSay = edgeStyleSay;
edgeStyleRoot.edgeStyleHtml = edgeStyleHtml;
edgeStyleRoot.edgeStyleSearch = edgeStyleSearch;
edgeStyleRoot.edgeStyleShown = edgeStyleShown;

if (typeof module !== "undefined" && module.exports) {
  module.exports = { edgeStyleSearch, edgeStyleShown, edgeStyleFamily, edgeStyleNames, edgeStyleFill, edgeStyleMatch, edgeStyleSay, edgeStyleNote };
}
