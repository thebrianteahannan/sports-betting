/** Admin Sell tab: why a person uses the site, refreshed from tonight. */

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

function sellBoard() {
  return (window.state && window.state.board) || {};
}

function sellGames() {
  const games = sellBoard().games;
  if (!Array.isArray(games)) return 0;
  return games.filter((game) => {
    const kick = Date.parse(game.kickoff || game.when || "");
    return !game.final && (!Number.isFinite(kick) || kick > Date.now());
  }).length;
}

function sellPrice(odds) {
  const n = Number(odds);
  if (!n) return "";
  return n > 0 ? `+${n}` : `−${Math.abs(n)}`;
}

function sellWin(odds) {
  const n = Number(odds);
  if (!n) return "";
  const win = n > 0 ? (5 * n) / 100 : (5 * 100) / -n;
  return `$${win.toFixed(2)}`;
}

function sellLines(sample) {
  const board = sellBoard();
  const minutes = Math.max(1, Math.round((Number(board.intervalSeconds) || 600) / 60));
  const pulled = board.updatedAt && typeof when === "function" ? when(board.updatedAt) : "";
  const games = sellGames();
  const pick = sample && sample.pick;
  const lines = [
    { kind: "time", text: "Skip the hour of homework. Tonight is already picked." },
    { kind: "time", text: pulled ? `The book was checked at ${pulled} ET. It checks again every ${minutes} minutes. You don't sit on FanDuel refreshing.` : `FanDuel is checked every ${minutes} minutes. You don't sit there refreshing.` },
  ];
  if (games) lines.push({ kind: "time", text: `${games} games are still ahead. You don't go through them one by one.` });
  lines.push(
    { kind: "time", text: "Paste the group-chat screenshot. The bet is built. You don't type the legs." },
    { kind: "time", text: "After the game, the card says what hit and what missed. You don't look up the box score." },
    { kind: "time", text: "Tomorrow the next card is waiting. You don't start over." },
    { kind: "money", text: "Every pick says what $5 wins and what the price has to hit. You see that before you bet." },
  );
  if (pick && pick.label && sellWin(pick.odds)) lines.push({ kind: "money", text: `${pick.label} is on the card at ${sellPrice(pick.odds)}. $5 wins ${sellWin(pick.odds)}.` });
  lines.push(
    { kind: "money", text: "A price the player doesn't clear often enough stays off the card. That's the bet that loses money." },
    { kind: "money", text: "If the number gets worse closer to the game, lock it now. If it gets better when you wait, wait. You don't pay the worse price." },
    { kind: "money", text: "You place the bet. A $5 night stays a $5 night." },
  );
  return lines;
}

function sellPaint(sample) {
  const host = document.getElementById("admin-sell");
  if (!host) return;
  const stamp = typeof when === "function" ? when(Date.now()) : "";
  const body = sellLines(sample).map((line) => `<p class="sell-${sellEsc(line.kind)}">${sellEsc(line.text)}</p>`).join("");
  host.innerHTML = `${stamp ? `<p class="sell-when">Updated ${sellEsc(stamp)} ET.</p>` : ""}${body}`;
}

function sellLoad() {
  if (!(window.memberAdmin || (window.state && window.state.admin))) return Promise.resolve();
  sellPaint(sellLoad.sample || null);
  if (sellAt && Date.now() - sellAt < 45000) return Promise.resolve();
  if (sellLoad.run) return sellLoad.run;
  const run = fetch("/api/sample", { credentials: "same-origin", cache: "no-store" }).then((response) => (response.ok ? response.json() : null)).catch(() => null).then((sample) => {
    sellLoad.run = null;
    sellAt = Date.now();
    if (sample && sample.pick) sellLoad.sample = sample;
    if (sellOpen()) sellPaint(sellLoad.sample || null);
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
