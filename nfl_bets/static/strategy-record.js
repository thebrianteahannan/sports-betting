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
    const legs = (ticket.legs || []).map((leg) => String(leg.label || "")).join("|");
    const id = `${name}|${legs || ticket.id || ""}`;
    const when = strategyRecordWhen(ticket);
    const prior = seen.get(id);
    if (prior && prior.when >= when) return;
    seen.set(id, { when, name, cash, need, won: ticket.result === "won" });
  });
  seen.forEach((row) => {
    const book = books.get(row.name) || { name: row.name, all: strategyRecordBag(), early: strategyRecordBag(), late: strategyRecordBag(), kicks: [] };
    strategyRecordAdd(book.all, row.cash, row.won, row.need);
    book.kicks.push(row.when);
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

function strategyRecordHalf(bag, label) {
  if (!bag || !bag.n) return "";
  const hit = Math.round((100 * bag.won) / bag.n);
  const bets = `${bag.n} bet${bag.n === 1 ? "" : "s"}`;
  return `${label} is ${strategyRecordMoney(bag.cash)} on ${bets}. They hit ${hit}%.`;
}

function strategyRecordHtml() {
  const archive = window.state && state.board && state.board.archive;
  if (!archive) return "";
  const rows = strategyRecordRows(archive);
  if (!rows.length) return "";
  const escHtml = (text) => (typeof esc === "function" ? esc(text) : String(text == null ? "" : text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])));
  const items = rows.map((book) => {
    const hit = Math.round((100 * book.all.won) / book.all.n);
    const price = Math.round((100 * book.all.need) / book.all.n);
    const bets = `${book.all.n} bet${book.all.n === 1 ? "" : "s"}`;
    const tone = book.up ? "up" : book.all.cash < -0.004 ? "down" : "flat";
    const grade = typeof STACK_GRADE !== "undefined" && STACK_GRADE[book.name];
    const say = grade && grade[1] ? grade[1] : "";
    const halves = [strategyRecordHalf(book.early, "The first half"), strategyRecordHalf(book.late, "The second half")].filter(Boolean);
    const note = [say, ...halves].filter(Boolean).map((line) => `<span>${escHtml(line)}</span>`).join("");
    const rowHtml = `<b>${escHtml(book.name)}</b><span class="${tone}"><b>${escHtml(strategyRecordMoney(book.all.cash))}</b> <i>${escHtml(`${bets}, $5 on each · hit ${hit}% · the price needs ${price}%`)}</i></span>`;
    return `<li class="${tone}"><details><summary>${rowHtml}</summary>${note ? `<p class="tag-stack-say">${note}</p>` : ""}</details></li>`;
  }).join("");
  return `<section class="tag-stacks edge-styles"><h3>Strategies</h3><ul>${items}</ul></section>`;
}

window.strategyRecordHtml = strategyRecordHtml;
window.strategyRecordRows = strategyRecordRows;
