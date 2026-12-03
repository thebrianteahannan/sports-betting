/** Recommended page: picks, games, and strategies — moved off Build a bet. */

function paintRec(page) {
  if (typeof recDialVisit === "function") recDialVisit();
  if (page === "moves") window.startMoveTab = true;
  const history = page === "history";
  if (typeof pageUrl === "function") pageUrl(history ? "history" : "rec");
  window.asking = true;
  if (document.body.classList.contains("tv-zoom-on") && typeof tvZoomShut === "function") tvZoomShut();
  if (window.goFull) goFull();
  if (window.birdQuiet) birdQuiet();
  const desk = document.getElementById("desk");
  if (!desk || !desk.classList.contains("tv-full")) { if (window.goFull) goFull(); }
  if (!desk || !desk.classList.contains("tv-full")) { window.asking = false; return; }
  desk.classList.remove("bird-on", "solo", "dug");
  if (window.tvForce) tvForce();
  if (window.tvPush) tvPush();
  window.recOpen = false;
  const guide = document.getElementById("bird-guide");
  if (guide) guide.hidden = true;
  if (window.tvTickStay) tvTickStay();
  else {
    const tick = document.getElementById("tv-tick");
    if (tick) tick.hidden = true;
  }
  const row = document.getElementById("desk-glass-in");
  if (!row) return;
  document.querySelectorAll(".rec-board").forEach((node) => node.remove());
  const board = document.createElement("div");
  board.className = "rec-board find-board find-rec-page";
  board.dataset.page = history ? "history" : "rec";
  if (history) board.classList.add("find-hist-page");
  const saved = findParts.today && findParts.today.data && Date.now() - findParts.today.at < 30 * 60 * 1000;
  const hold = document.getElementById("desk-hold");
  if (hold) [...row.children].forEach((node) => hold.append(node));
  row.append(board);
  row.scrollTop = 0;
  if (!saved) {
    fillFind(board, { people: [] });
    if (typeof startPaint === "function") startPaint(1);
  }
  loadFind("today").then((data) => {
    if (!board.isConnected) return;
    if (board.reloadPeople) board.reloadPeople(data);
    else fillFind(board, data);
    if (typeof startPaint === "function") startPaint(1);
    if (typeof loadFindWeek === "function") loadFindWeek(board);
  }).catch(() => { if (board.isConnected && !board.querySelector("h2")) fillFind(board, {}); });
}

function paintHistory() {
  paintRec("history");
}

function paintMoves() {
  window.startMoveTab = true;
  const here = document.querySelector("#desk-glass-in .find-board");
  if (here && here.dataset.page === "rec" && typeof startPaint === "function") startPaint(1);
  else paintRec();
  if (location.pathname === "/movement") history.replaceState({ page: "rec" }, "", "/recommended");
}

function recPageOpen() {
  if (typeof paintRec === "function") paintRec();
}

window.paintRec = paintRec;
window.paintHistory = paintHistory;
window.paintMoves = paintMoves;
window.recPageOpen = recPageOpen;
