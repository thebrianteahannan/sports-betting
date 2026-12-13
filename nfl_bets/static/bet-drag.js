/** Drag a My Bets number to move that bet, or drop it on another bet to make a parlay. */

let betDrag = null;
let betDragMoved = false;

function betDragCard(id) {
  return id ? document.querySelector(`.manage-board .manage-card[data-id="${id}"]`) : null;
}

function betDragName(id) {
  const list = typeof saveList === "function" ? saveList() : [];
  const row = list.find((item) => item.id === id);
  const leg = row && (row.legs || [])[0];
  return (leg && leg.label) || "Bet";
}

function betDragCanJoin(targetId, sourceId) {
  if (!targetId || !sourceId || targetId === sourceId || typeof saveList !== "function" || typeof manageTurnGather !== "function") return false;
  const list = saveList();
  const target = list.find((row) => row.id === targetId);
  const source = list.find((row) => row.id === sourceId);
  if (!target || !source || target.locked || source.locked) return false;
  const plan = manageTurnGather([target, source]);
  return !plan.over && plan.used.length >= 2;
}

function betDragClear() {
  document.querySelectorAll(".bet-drag-from, .bet-drag-join, .bet-drag-before, .bet-drag-after").forEach((node) => {
    node.classList.remove("bet-drag-from", "bet-drag-join", "bet-drag-before", "bet-drag-after");
  });
  const ghost = document.querySelector(".bet-drag-ghost");
  if (ghost) ghost.remove();
}

function betDragMark(card, zone, sourceId) {
  betDragClear();
  const from = betDragCard(sourceId);
  if (from) from.classList.add("bet-drag-from");
  if (!card || !zone) return;
  card.classList.add(zone === "join" ? "bet-drag-join" : zone === "before" ? "bet-drag-before" : "bet-drag-after");
}

function betDragZone(card, y, sourceId) {
  if (!card || card.dataset.id === sourceId) return "";
  const box = card.getBoundingClientRect();
  if (!box.height) return "";
  const at = (y - box.top) / box.height;
  if (at < 0.22) return "before";
  if (at > 0.78) return "after";
  return betDragCanJoin(card.dataset.id, sourceId) ? "join" : "";
}

function betDragOrder(id, beforeId) {
  if (typeof saveList !== "function" || typeof saveStore !== "function") return;
  const list = saveList();
  const row = list.find((item) => item.id === id);
  if (!row) return;
  const rest = list.filter((item) => item.id !== id);
  const at = beforeId ? rest.findIndex((item) => item.id === beforeId) : rest.length;
  if (at < 0) return;
  rest.splice(at, 0, row);
  if (rest.every((item, i) => list[i] && item.id === list[i].id)) return;
  saveStore(rest);
  if (typeof paintParlay === "function") paintParlay();
}

function betDragDrop(sourceId, card, zone) {
  if (!card || !zone || card.dataset.id === sourceId) return;
  if (zone === "join") {
    if (typeof manageTurnJoin === "function") manageTurnJoin(card.dataset.id, sourceId);
    return;
  }
  if (zone === "before") { betDragOrder(sourceId, card.dataset.id); return; }
  const next = card.nextElementSibling;
  betDragOrder(sourceId, next && next.classList.contains("manage-card") ? next.dataset.id : "");
}

function betDragGhost(name, x, y) {
  let ghost = document.querySelector(".bet-drag-ghost");
  if (!ghost) {
    ghost = document.createElement("div");
    ghost.className = "bet-drag-ghost";
    document.body.append(ghost);
  }
  ghost.textContent = name;
  ghost.style.left = `${x + 14}px`;
  ghost.style.top = `${y + 14}px`;
}

document.addEventListener("pointerdown", (event) => {
  if (event.button) return;
  const num = event.target.closest && event.target.closest(".manage-board .manage-n");
  if (!num || event.target.closest("input, button")) return;
  const card = num.closest(".manage-card");
  if (!card || !card.dataset.id || window.manageCombining || window.manageSplitting) return;
  betDrag = { id: card.dataset.id, x: event.clientX, y: event.clientY, on: false };
  num.setPointerCapture(event.pointerId);
  event.preventDefault();
});

document.addEventListener("pointermove", (event) => {
  if (!betDrag) return;
  if (!betDrag.on && Math.hypot(event.clientX - betDrag.x, event.clientY - betDrag.y) < 8) return;
  betDrag.on = true;
  betDragMoved = true;
  betDragGhost(betDragName(betDrag.id), event.clientX, event.clientY);
  const hit = document.elementFromPoint(event.clientX, event.clientY);
  const card = hit && hit.closest ? hit.closest(".manage-board .manage-card") : null;
  betDrag.zone = betDragZone(card, event.clientY, betDrag.id);
  betDrag.card = betDrag.zone ? card : null;
  betDragMark(betDrag.card, betDrag.zone, betDrag.id);
});

document.addEventListener("pointerup", () => {
  if (!betDrag) return;
  const held = betDrag;
  betDrag = null;
  betDragClear();
  if (held.on) betDragDrop(held.id, held.card, held.zone);
});

document.addEventListener("pointercancel", () => {
  betDrag = null;
  betDragClear();
});

document.addEventListener("click", (event) => {
  if (!betDragMoved) return;
  betDragMoved = false;
  event.preventDefault();
  event.stopPropagation();
}, true);
