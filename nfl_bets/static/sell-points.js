/** Admin Sell tab: the lines you can say, rebuilt from the live record. */

let sellAt = 0;
let sellTimer = 0;

function sellOpen() {
  const pane = document.getElementById("admin-sell");
  const admin = document.getElementById("profile-admin");
  return !!(pane && !pane.hidden && admin && !admin.hidden);
}

function sellEsc(text) {
  return typeof esc === "function" ? esc(text) : String(text == null ? "" : text).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}

function sellMoney(n) {
  const value = Math.round(Number(n) * 100) / 100;
  if (!Number.isFinite(value)) return "";
  return `$${Math.abs(value).toFixed(2)}`;
}

function sellNeed(odds) {
  const n = Number(odds);
  if (!n) return null;
  const win = n > 0 ? n / 100 : 100 / Math.abs(n);
  return 1 / (1 + win);
}

function sellFive(odds, result) {
  if (typeof startFive === "function") return startFive(odds, result);
  const o = Number(odds);
  if (!o) return null;
  const win = Math.round(5 * (o > 0 ? o / 100 : 100 / -o) * 100) / 100;
  if (result === "won") return win;
  if (result === "lost") return -5;
  return null;
}

function sellBagCash(bag) {
  if (typeof startGoldenCash === "function") return startGoldenCash(bag);
  return ((bag && bag.history) || []).reduce((sum, ticket) => {
    const cash = sellFive(ticket.odds, ticket.result);
    return cash == null ? sum : sum + cash;
  }, 0);
}

function sellEven(rows) {
  let sum = 0;
  let n = 0;
  (rows || []).forEach((row) => {
    const need = sellNeed(row.odds);
    if (need == null) return;
    sum += need;
    n += 1;
  });
  return n ? Math.round((100 * sum) / n) : null;
}

function sellAhead(name, won, lost, cash, rows) {
  const of = won + lost;
  if (!of || !(cash > 0)) return "";
  const hit = Math.round((100 * won) / of);
  const even = sellEven(rows);
  const need = even == null ? "" : ` The prices needed ${even}%.`;
  return `${name} at $5 a bet are up ${sellMoney(cash)}. They hit ${won} of ${of}, ${hit}%.${need}`;
}

function sellMetal(name, bag) {
  const rows = ((bag && bag.history) || []).filter((ticket) => ticket.result === "won" || ticket.result === "lost");
  const won = Number(bag && bag.won) || rows.filter((ticket) => ticket.result === "won").length;
  const lost = Number(bag && bag.lost) || rows.filter((ticket) => ticket.result === "lost").length;
  return sellAhead(name, won, lost, sellBagCash(bag), rows.length ? rows : (bag && bag.history) || []);
}

function sellKinds(history) {
  const bags = { safe: [], balanced: [], payout: [] };
  (history || []).forEach((row) => (row.picks || []).forEach((pick) => {
    if (pick.tier === "good" || (pick.result !== "won" && pick.result !== "lost")) return;
    const kind = pick.kind || "";
    if (bags[kind]) bags[kind].push(pick);
  }));
  const name = { safe: "Short prices", balanced: "Even prices", payout: "Plus prices" };
  return Object.entries(bags).map(([kind, rows]) => {
    const won = rows.filter((pick) => pick.result === "won").length;
    const cash = rows.reduce((sum, pick) => sum + (sellFive(pick.odds, pick.result) || 0), 0);
    return sellAhead(name[kind], won, rows.length - won, cash, rows);
  }).filter(Boolean);
}

function sellCount(n) {
  return Number(n || 0).toLocaleString("en-US");
}

function sellTime(live, trends) {
  const lines = [];
  const board = (window.state && window.state.board) || {};
  const minutes = Math.max(1, Math.round((Number(board.intervalSeconds) || 600) / 60));
  const pulled = board.updatedAt && typeof when === "function" ? when(board.updatedAt) : "";
  if (pulled) lines.push({ kind: "time", text: `The book was checked at ${pulled} ET. It checks again every ${minutes} minutes. You do not sit on FanDuel refreshing.` });
  const looked = trends && trends.looked;
  const shown = ((live && live.recs) || []).filter((pick) => Date.parse(pick.kickoff) > Date.now() && pick.tier !== "good").length;
  if (looked && looked.steps) {
    const card = shown ? ` ${sellCount(shown)} bets are on the card.` : "";
    lines.push({ kind: "time", text: `${sellCount(looked.steps)} prices across ${sellCount(looked.games)} games are already written down.${card}` });
  } else if (shown) lines.push({ kind: "time", text: `${sellCount(shown)} bets are on the card. The prices behind them are already checked.` });
  const games = Array.isArray(board.games) ? board.games.filter((game) => Date.parse(game.kickoff || game.when || "") > Date.now()).length : 0;
  if (games) lines.push({ kind: "time", text: `${games} games are still ahead. The bets for them are already picked.` });
  return lines;
}

function sellClocks(trends) {
  const clocks = (trends && trends.dive && trends.dive.clocks) || [];
  const say = (clock, kind) => {
    if (typeof priceTrendWhy !== "function") return "";
    const why = priceTrendWhy(clock).replace(/\s*Wait\.$/, "").replace(/\s*That price stays\.$/, "");
    if (!why) return "";
    return { kind, text: kind === "now" ? `Lock it in now. ${why}` : `Wait to lock it in. ${why}` };
  };
  const take = (way, kind) => clocks.filter((row) => !row.faded && row.way === way).sort((a, b) => Math.abs(b.points) - Math.abs(a.points)).slice(0, 2).map((row) => say(row, kind));
  return [...take("shorter", "now"), ...take("longer", "wait")].filter((row) => row && row.text);
}

function sellEarly(trends) {
  return ((trends && trends.early) || []).filter((row) => row && row.label && Number(row.wait) === 0).slice(0, 3).map((row) => {
    const price = Number(row.odds);
    const shown = Number.isFinite(price) && price ? (price > 0 ? `+${price}` : `−${Math.abs(price)}`) : "";
    return { kind: "now", text: shown ? `${row.label} is still ${shown}. Lock it in now. The price has not moved.` : `${row.label} is still the early price. Lock it in now.` };
  });
}

function sellLines(live, trends) {
  const tally = (live && live.tally) || {};
  const money = [
    sellMetal("Golden tickets", tally.golden),
    sellMetal("Silver tickets", tally.silver),
    sellMetal("Bronze tickets", tally.bronze),
    sellMetal("Golden parlays", tally.parlayGolden),
    sellMetal("Silver parlays", tally.parlaySilver),
    sellMetal("Bronze parlays", tally.parlayBronze),
    ...sellKinds(tally.history),
  ].filter(Boolean).map((text) => ({ kind: "money", text }));
  return [...sellTime(live, trends), ...money, ...sellEarly(trends), ...sellClocks(trends)];
}

function sellPaint(lines) {
  const host = document.getElementById("admin-sell");
  if (!host) return;
  const stamp = typeof when === "function" ? when(Date.now()) : "";
  const body = lines.length ? lines.map((line) => `<p class="sell-${sellEsc(line.kind)}">${sellEsc(line.text)}</p>`).join("") : `<p>The next check will fill this in.</p>`;
  host.innerHTML = `${stamp ? `<p class="sell-when">Updated ${sellEsc(stamp)} ET.</p>` : ""}${body}`;
}

function sellLoad() {
  if (!(window.memberAdmin || (window.state && window.state.admin))) return Promise.resolve();
  if (sellAt && Date.now() - sellAt < 45000 && sellLoad.lines) {
    sellPaint(sellLoad.lines);
    return Promise.resolve();
  }
  if (sellLoad.run) return sellLoad.run;
  const run = Promise.all([
    fetch("/api/live?all=1", { credentials: "same-origin", cache: "no-store" }).then((response) => (response.ok ? response.json() : null)).catch(() => null),
    fetch("/api/price-trends", { credentials: "same-origin", cache: "no-store" }).then((response) => (response.ok ? response.json() : null)).catch(() => null),
  ]).then(([live, trends]) => {
    sellLoad.run = null;
    if (!live && !trends) return;
    sellAt = Date.now();
    sellLoad.lines = sellLines(live, trends);
    if (sellOpen()) sellPaint(sellLoad.lines);
  });
  sellLoad.run = run;
  return run;
}

function sellWatch() {
  if (sellTimer) return;
  sellTimer = setInterval(() => { if (sellOpen()) sellLoad(); }, 60000);
  const tabs = document.getElementById("admin-tabs");
  if (!tabs || tabs.dataset.sell) return;
  tabs.dataset.sell = "1";
  tabs.addEventListener("click", (event) => {
    const button = event.target.closest("[data-admin-tab='sell']");
    if (button) sellLoad();
  });
}

sellWatch();
window.paintSell = sellLoad;
