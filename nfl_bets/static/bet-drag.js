/** Drag a My Bets number to move that bet, or drop it on another bet to make a parlay. */

let betDrag = null;
let betDragMoved = false;

function betDragCard(id) {
  return id ? document.querySelector(`.manage-board .manage-card[data-id="${id}"]`) : null;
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

function betDragUnmark() {
  document.querySelectorAll(".bet-drag-from, .bet-drag-join, .bet-drag-before, .bet-drag-after").forEach((node) => {
    node.classList.remove("bet-drag-from", "bet-drag-join", "bet-drag-before", "bet-drag-after");
  });
}

function betDragClear() {
  betDragUnmark();
  const ghost = document.querySelector(".bet-drag-ghost");
  if (ghost) ghost.remove();
}

function betDragMark(card, zone, sourceId) {
  betDragUnmark();
  if (betDrag && betDrag.line) betDrag.line.classList.add("bet-drag-from");
  else {
    const from = betDragCard(sourceId);
    if (from) from.classList.add("bet-drag-from");
  }
  if (!card || !zone) return;
  card.classList.add(zone === "join" ? "bet-drag-join" : zone === "before" ? "bet-drag-before" : "bet-drag-after");
}

function betDragLegPart(row, index) {
  const legs = (row.legs || []).slice();
  const leg = legs[index];
  if (!leg) return null;
  const key = typeof parlayKey === "function" ? parlayKey(leg) : `${leg.label}|${leg.odds}|${leg.match}`;
  const mine = (name) => name && String(leg.label || "").startsWith(name);
  legs.splice(index, 1);
  return {
    leg,
    key,
    legs,
    picks: (row.picks || []).filter((one) => mine(one.name)),
    restPicks: (row.picks || []).filter((one) => !mine(one.name))
  };
}

function betDragLegCan(sourceId, index, targetId) {
  if (!sourceId || sourceId === targetId || typeof saveList !== "function") return false;
  const list = saveList();
  const source = list.find((row) => row.id === sourceId);
  const target = list.find((row) => row.id === targetId);
  if (!source || !target || source.locked || target.locked) return false;
  const part = betDragLegPart(source, index);
  if (!part || (target.legs || []).length >= 8) return false;
  return !(target.legs || []).some((leg) => (typeof parlayKey === "function" ? parlayKey(leg) : `${leg.label}|${leg.odds}|${leg.match}`) === part.key);
}

function betDragZone(card, y, sourceId) {
  if (!card || card.dataset.id === sourceId) return "";
  const box = card.getBoundingClientRect();
  if (!box.height) return "";
  const at = (y - box.top) / box.height;
  if (at < 0.22) return "before";
  if (at > 0.78) return "after";
  if (betDrag && betDrag.leg != null) return betDragLegCan(sourceId, betDrag.leg, card.dataset.id) ? "join" : "";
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

function betDragShut(id) {
  if (window.parlayOpenId !== id) return;
  window.parlayOpenId = "";
  if (typeof parlayLeg !== "undefined") parlayLeg.clear();
  if (typeof parlayPick !== "undefined") parlayPick.clear();
}

function betDragLegJoin(sourceId, index, targetId) {
  if (!betDragLegCan(sourceId, index, targetId) || typeof saveStore !== "function") return;
  const list = saveList();
  const source = list.find((row) => row.id === sourceId);
  const part = betDragLegPart(source, index);
  const next = list.map((row) => {
    if (row.id === sourceId) return { ...row, at: Date.now(), legs: part.legs, picks: part.restPicks };
    if (row.id === targetId) return { ...row, at: Date.now(), legs: [...(row.legs || []), part.leg], picks: [...(row.picks || []), ...part.picks] };
    return row;
  }).filter((row) => (row.legs || []).length);
  betDragShut(sourceId);
  betDragShut(targetId);
  saveStore(next);
  if (typeof saveOpen === "function") saveOpen(targetId);
  else if (typeof paintParlay === "function") paintParlay();
}

function betDragLegOut(sourceId, index, beforeId) {
  if (typeof saveList !== "function" || typeof saveStore !== "function") return;
  const list = saveList();
  const source = list.find((row) => row.id === sourceId);
  if (!source || source.locked || (source.legs || []).length < 2) return;
  const part = betDragLegPart(source, index);
  if (!part) return;
  const made = { id: `p${Date.now()}`, at: Date.now(), stake: 5, stakeTyped: false, legs: [part.leg], picks: part.picks };
  const rest = list.map((row) => (row.id === sourceId ? { ...row, at: Date.now(), legs: part.legs, picks: part.restPicks } : row)).filter((row) => (row.legs || []).length);
  const at = beforeId ? rest.findIndex((row) => row.id === beforeId) : rest.findIndex((row) => row.id === sourceId) + 1;
  rest.splice(at < 0 ? rest.length : at, 0, made);
  betDragShut(sourceId);
  saveStore(rest.slice(0, 20));
  if (typeof saveOpen === "function") saveOpen(made.id);
  else if (typeof paintParlay === "function") paintParlay();
}

function betDragLegDrop(held) {
  const over = held.over;
  if (!over) { betDragLegOut(held.id, held.leg, ""); return; }
  if (over.dataset.id === held.id) return;
  if (held.zone === "join") { betDragLegJoin(held.id, held.leg, over.dataset.id); return; }
  if (held.zone === "before") { betDragLegOut(held.id, held.leg, over.dataset.id); return; }
  const next = over.nextElementSibling;
  betDragLegOut(held.id, held.leg, next && next.classList.contains("manage-card") ? next.dataset.id : "");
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

function betDragLift(card, x, y) {
  let ghost = document.querySelector(".bet-drag-ghost");
  if (!ghost) {
    ghost = card.cloneNode(true);
    ghost.className = `${card.className} bet-drag-ghost`;
    ghost.classList.remove("bet-drag-from", "on", "editing");
    ghost.querySelectorAll("button, input, .manage-slip, .manage-card-acts, .manage-indent, .manage-fold, .manage-price-chart").forEach((node) => node.remove());
    ghost.removeAttribute("tabindex");
    ghost.removeAttribute("role");
    ghost.removeAttribute("title");
    document.body.append(ghost);
    const box = card.getBoundingClientRect();
    betDrag.grabX = x - box.left;
    betDrag.grabY = y - box.top;
    betDrag.wide = box.width;
  }
  ghost.style.width = `${betDrag.wide}px`;
  ghost.style.left = `${x - betDrag.grabX}px`;
  ghost.style.top = `${y - betDrag.grabY}px`;
}

document.addEventListener("pointerdown", (event) => {
  if (event.button) return;
  const legNum = event.target.closest && event.target.closest(".manage-leg-n");
  const num = legNum || (event.target.closest && event.target.closest(".manage-board .manage-n"));
  if (!num || event.target.closest("input, button")) return;
  const card = num.closest(".manage-card");
  if (!card || !card.dataset.id || window.manageCombining || window.manageSplitting) return;
  const leg = legNum ? Number(legNum.dataset.leg) : null;
  if (leg != null) {
    const row = typeof saveList === "function" ? saveList().find((item) => item.id === card.dataset.id) : null;
    if (!row || row.locked || (row.legs || []).length < 2 || !row.legs[leg]) return;
  }
  betDrag = { id: card.dataset.id, x: event.clientX, y: event.clientY, on: false, leg, line: legNum ? legNum.closest(".find-chose") : null };
  num.setPointerCapture(event.pointerId);
  event.preventDefault();
});

document.addEventListener("pointermove", (event) => {
  if (!betDrag) return;
  if (!betDrag.on && Math.hypot(event.clientX - betDrag.x, event.clientY - betDrag.y) < 8) return;
  betDrag.on = true;
  betDragMoved = true;
  const from = betDrag.line || betDragCard(betDrag.id);
  if (from) betDragLift(from, event.clientX, event.clientY);
  const hit = document.elementFromPoint(event.clientX, event.clientY);
  const card = hit && hit.closest ? hit.closest(".manage-board .manage-card") : null;
  betDrag.over = card || null;
  betDrag.zone = betDragZone(card, event.clientY, betDrag.id);
  betDrag.card = betDrag.zone ? card : null;
  betDragMark(betDrag.card, betDrag.zone, betDrag.id);
});

document.addEventListener("pointerup", () => {
  if (!betDrag) return;
  const held = betDrag;
  betDrag = null;
  betDragClear();
  if (held.on && held.leg != null) betDragLegDrop(held);
  else if (held.on) betDragDrop(held.id, held.card, held.zone);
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
