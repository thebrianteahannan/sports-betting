/** Settled strategy bets, counted like a style. $5 on each. Eight bets before a row shows. */

const STRATEGY_MIN = 8;
const STRATEGY_HALF = 4;

function strategyRecordBag() {
  return { n: 0, won: 0, cash: 0, need: 0 };
}

function strategyRecordAdd(row, cash, won, need) {
  row.n += 1;
  if (won) row.won += 1;
  row.cash = Math.round((row.cash + cash) * 100) / 100;
  row.need += need;
}

function strategyRecordCash(odds, won) {
  const price = Number(odds);
  if (!Number.isFinite(price) || !price) return null;
  if (won) return Math.round(5 * (price > 0 ? price / 100 : 100 / -price) * 100) / 100;
  return -5;
}

function strategyRecordNeed(ticket) {
  const implied = Number(ticket && ticket.impliedPct);
  if (Number.isFinite(implied) && implied > 0) return implied > 1 ? implied / 100 : implied;
  const price = Number(ticket && ticket.american);
  if (!Number.isFinite(price) || !price) return null;
  return price < 0 ? (-price) / ((-price) + 100) : 100 / (price + 100);
}

function strategyRecordName(ticket) {
  const card = String((ticket && ticket.card) || "");
  const names = typeof CARD_NAMES !== "undefined" ? CARD_NAMES : {};
  if (card === "hits") {
    const part = typeof hitsPart === "function" ? hitsPart(ticket) : "";
    if (part === "five") return "Five near 90% each";
    if (part === "four") return "Four near 80% each";
  }
  if (names[card]) return names[card];
  const title = String((ticket && ticket.title) || "").split("·")[0].trim();
  return title || card;
}

function strategyRecordWhen(ticket) {
  const at = Date.parse((ticket && (ticket.settledAt || ticket.offeredAt || ticket.kickoff)) || "");
  return Number.isFinite(at) ? at : 0;
}

function strategyRecordRows(archive) {
  const books = new Map();
  const seen = new Map();
  (archive || []).forEach((ticket) => {
    if (!ticket || (ticket.result !== "won" && ticket.result !== "lost")) return;
    if (ticket.card === "mine" || ticket.pack) return;
    const name = strategyRecordName(ticket);
    if (!name) return;
    const cash = strategyRecordCash(ticket.american, ticket.result === "won");
    const need = strategyRecordNeed(ticket);
    if (cash == null || need == null) return;
    const legs = (ticket.legs || []).map((leg) => ({ label: String(leg.label || "").trim(), odds: leg.odds })).filter((leg) => leg.label);
    const id = `${name}|${legs.map((leg) => leg.label).join("|") || ticket.id || ""}`;
    const when = strategyRecordWhen(ticket);
    const prior = seen.get(id);
    if (prior && prior.when >= when) return;
    seen.set(id, { when, name, cash, need, won: ticket.result === "won", american: ticket.american, legs });
  });
  seen.forEach((row) => {
    const book = books.get(row.name) || { name: row.name, all: strategyRecordBag(), early: strategyRecordBag(), late: strategyRecordBag(), kicks: [], bets: [] };
    strategyRecordAdd(book.all, row.cash, row.won, row.need);
    book.kicks.push(row.when);
    book.bets.push(row);
    books.set(row.name, book);
  });
  const kept = [...books.values()].filter((book) => book.all.n >= STRATEGY_MIN);
  kept.forEach((book) => {
    const kicks = book.kicks.slice().sort((a, b) => a - b);
    book.mid = kicks[Math.floor(kicks.length / 2)] || 0;
  });
  seen.forEach((row) => {
    const book = books.get(row.name);
    if (!book || book.all.n < STRATEGY_MIN) return;
    strategyRecordAdd(row.when <= book.mid ? book.early : book.late, row.cash, row.won, row.need);
  });
  kept.forEach((book) => {
    const hit = book.all.won / book.all.n;
    const price = book.all.need / book.all.n;
    const earlyOk = !(book.early.n >= STRATEGY_HALF && book.early.cash < 0);
    const lateOk = !(book.late.n >= STRATEGY_HALF && book.late.cash < 0);
    book.up = book.all.cash > 0.004 && hit > price && earlyOk && lateOk;
  });
  kept.sort((a, b) => (b.up - a.up) || (b.all.cash - a.all.cash) || (b.all.n - a.all.n));
  return kept;
}

function strategyRecordMoney(n) {
  if (typeof startMoney === "function") return startMoney(n);
  const sign = n > 0 ? "+" : n < 0 ? "-" : "";
  return `${sign}$${Math.abs(n).toFixed(2)}`;
}

function strategyRecordPrice(odds) {
  const n = Number(odds);
  return Number.isFinite(n) && n ? (n > 0 ? `+${n}` : String(n)) : "";
}

function strategyRecordDay(at) {
  if (!at) return "";
  return new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" });
}

function strategyRecordBets(book, escHtml) {
  const bets = (book.bets || []).slice().sort((a, b) => b.when - a.when);
  if (!bets.length) return "";
  return `<ol class="strategy-bets">${bets.map((bet, index) => {
    const legs = (bet.legs || []).map((leg) => `<li><b>${escHtml(leg.label)}</b>${strategyRecordPrice(leg.odds) ? `<i>${escHtml(strategyRecordPrice(leg.odds))}</i>` : ""}</li>`).join("");
    const head = [bet.won ? "Won" : "Lost", strategyRecordMoney(bet.cash), strategyRecordPrice(bet.american), strategyRecordDay(bet.when)].filter(Boolean).join(" · ");
    return `<li class="${bet.won ? "up" : "down"}"${index >= 4 ? " hidden" : ""}><b>${escHtml(head)}</b>${legs ? `<ol>${legs}</ol>` : ""}</li>`;
  }).join("")}</ol>`;
}

function strategyRecordHalf(bag, label) {
  if (!bag || !bag.n) return "";
  const hit = Math.round((100 * bag.won) / bag.n);
  const bets = `${bag.n} bet${bag.n === 1 ? "" : "s"}`;
  return `${label} is ${strategyRecordMoney(bag.cash)} on ${bets}. They hit ${hit}%.`;
}

function strategyRecordHtml() {
  const archive = window.state && state.board && state.board.archive;
  if (!archive || typeof recordListHtml !== "function") return "";
  const rows = strategyRecordRows(archive);
  if (!rows.length) return "";
  const escHtml = (text) => (typeof esc === "function" ? esc(text) : String(text == null ? "" : text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])));
  return recordListHtml("Strategies", rows.map((book) => {
    const hit = Math.round((100 * book.all.won) / book.all.n);
    const price = Math.round((100 * book.all.need) / book.all.n);
    const bets = `${book.all.n} bet${book.all.n === 1 ? "" : "s"}`;
    const grade = typeof STACK_GRADE !== "undefined" && STACK_GRADE[book.name];
    const say = grade && grade[1] ? grade[1] : "";
    const halves = [strategyRecordHalf(book.early, "The first half"), strategyRecordHalf(book.late, "The second half")].filter(Boolean);
    const note = [say, ...halves].filter(Boolean).map((line) => `<span>${escHtml(line)}</span>`).join("");
    return { name: book.name, money: strategyRecordMoney(book.all.cash), line: `${bets}, $5 on each · hit ${hit}% · the price needs ${price}%`, tone: book.up ? "up" : book.all.cash < -0.004 ? "down" : "flat", note, more: strategyRecordBets(book, escHtml) };
  }));
}

function strategyLiveImp(odds) {
  const n = Number(odds);
  if (!Number.isFinite(n) || !n) return null;
  return n < 0 ? Math.abs(n) / (Math.abs(n) + 100) : 100 / (n + 100);
}

function strategyLiveDec(odds) {
  const n = Number(odds);
  if (!Number.isFinite(n) || !n) return null;
  return n > 0 ? 1 + n / 100 : 1 + 100 / Math.abs(n);
}

function strategyLiveAmerican(dec) {
  if (!Number.isFinite(dec) || dec <= 1) return null;
  return dec >= 2 ? Math.round((dec - 1) * 100) : Math.round(-100 / (dec - 1));
}

function strategyLivePrice(picks) {
  const dec = picks.reduce((p, pick) => {
    const one = strategyLiveDec(pick.odds);
    return one == null ? NaN : p * one;
  }, 1);
  return strategyLiveAmerican(dec);
}

function strategyLiveId(name) {
  if (name === "Four near 80% each" || name === "Five near 90% each") return "hits";
  const names = typeof CARD_NAMES !== "undefined" ? CARD_NAMES : {};
  return Object.keys(names).find((id) => names[id] === name) || "";
}

function strategyLivePart(name) {
  if (name === "Five near 90% each") return "five";
  if (name === "Four near 80% each") return "four";
  return "";
}

let strategyRecordCache = { archive: null, map: null };

function strategyRecordMap() {
  const archive = window.state && state.board && state.board.archive;
  if (!archive) return new Map();
  if (strategyRecordCache.archive === archive && strategyRecordCache.map) return strategyRecordCache.map;
  const map = new Map(strategyRecordRows(archive).map((book) => [book.name, book]));
  strategyRecordCache = { archive, map };
  return map;
}

function strategyRecordSay(name) {
  const book = strategyRecordMap().get(String(name || ""));
  if (!book || !book.all || !book.all.n) return null;
  const cash = book.all.cash;
  const tone = cash > 0.004 ? "up" : cash < -0.004 ? "down" : "flat";
  return { tone, text: strategyLiveSay(book) };
}

function strategyLiveSay(book) {
  const hit = Math.round((100 * book.all.won) / book.all.n);
  const need = Math.round((100 * book.all.need) / book.all.n);
  const bets = `${book.all.n} bet${book.all.n === 1 ? "" : "s"}`;
  return `${book.name} is ${strategyRecordMoney(book.all.cash)} on ${bets}, $5 on each. They hit ${hit}%. The price needs ${need}%.`;
}

function strategyLiveRow(name, book, picks) {
  const price = strategyLivePrice(picks);
  const need = strategyLiveImp(price);
  if (price == null || need == null) return null;
  const hit = book.all.won / book.all.n;
  const pct = Math.round(hit * 100);
  const id = strategyLiveId(name);
  const code = typeof strategyNo === "function" ? strategyNo(id, strategyLivePart(name)) : "";
  return {
    strategy: name,
    strategyCode: code,
    record: true,
    strategyHit: pct >= 70 ? 70 : pct >= 60 ? 60 : 0,
    place: "known",
    known: true,
    price,
    need,
    ours: hit,
    gap: Math.round((hit - need) * 1000) / 10,
    score: null,
    read: strategyLiveSay(book),
    legs: picks.map((pick) => ({ who: pick.who || "", rate: strategyLiveImp(pick.odds), pick })),
  };
}

let strategyLiveCards = [];
let strategyLiveWait = null;
let strategyLiveDone = false;

function strategyLiveLoad() {
  if (strategyLiveDone || strategyLiveWait) return;
  strategyLiveWait = fetch("/api/strategy-live", { cache: "no-store" }).then((response) => response.ok ? response.json() : {}).then((data) => {
    strategyLiveDone = true;
    strategyLiveCards = Array.isArray(data.cards) ? data.cards : [];
    if (!strategyLiveCards.length) return;
    if (typeof recParlayBuilt !== "undefined") recParlayBuilt = { key: "", value: null };
    const on = document.querySelector(".desk-games-tab.on");
    if (on && on.textContent.trim().startsWith("Parlays") && typeof startShow === "function") startShow();
    if (typeof manageRefresh === "function" && document.querySelector(".manage-card")) manageRefresh();
  }).catch(() => {}).finally(() => { strategyLiveWait = null; });
}

function strategyLiveRows() {
  strategyLiveLoad();
  const archive = window.state && state.board && state.board.archive;
  if (!archive || typeof strategyRecordRows !== "function") return [];
  const up = new Map(strategyRecordRows(archive).filter((book) => book.up).map((book) => [book.name, book]));
  if (!up.size) return [];
  const found = new Map();
  strategyLiveCards.forEach((card) => {
    const book = up.get(card && card.name);
    const picks = ((card && card.legs) || []).map((leg) => ({ label: leg.label, text: leg.label, odds: leg.odds, market: leg.market || "", match: leg.match || "", kickoff: leg.kickoff || "", sport: leg.sport || "", who: leg.who || "" }));
    const id = `${card.name}|${picks.map((pick) => pick.label).join("~")}`;
    if (!book || picks.length < 2 || found.has(id)) return;
    const row = strategyLiveRow(card.name, book, picks);
    if (row) found.set(id, row);
  });
  return [...found.values()].sort((a, b) => (b.ours - b.need) - (a.ours - a.need));
}

function strategyLiveKey() {
  return strategyLiveCards.map((card) => `${card.name}|${card.american}|${(card.legs || []).length}`).join("~");
}

window.strategyRecordSay = strategyRecordSay;
window.strategyRecordHtml = strategyRecordHtml;
window.strategyRecordRows = strategyRecordRows;
window.strategyLiveRows = strategyLiveRows;
window.strategyLiveKey = strategyLiveKey;
