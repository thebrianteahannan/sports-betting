// "+ Add a leg" under the parlay opens Quick add in the tray.
// The same add, plus Delete, sits on an editing parlay card.

function manageLegDrop(said, key) {
  if (!said || !key || typeof parlayLeg === "undefined") return;
  const drop = document.createElement("button");
  drop.type = "button";
  drop.className = "manage-change manage-leg-drop";
  drop.textContent = "Delete";
  drop.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (!parlayLeg.has(key)) return;
    if (parlayLeg.size <= 1) {
      const id = window.parlayOpenId;
      if (id && typeof saveDrop === "function") saveDrop(id);
      return;
    }
    const bet = parlayLeg.get(key);
    parlayLeg.delete(key);
    if (typeof legOwner !== "undefined") legOwner.delete(key);
    if (typeof legSwapOpen !== "undefined") legSwapOpen.delete(key);
    if (typeof legSwapDrill !== "undefined") legSwapDrill.delete(key);
    [...parlayPick.entries()].forEach(([pick, who]) => {
      const owned = String((bet && bet.label) || "").startsWith(who.name);
      const left = [...parlayLeg.values()].some((row) => typeof legOwns === "function" ? legOwns(who, row) : String(row.label || "").startsWith(who.name));
      if (owned && !left) parlayPick.delete(pick);
    });
    if (typeof saveNow === "function") saveNow();
    if (typeof paintParlay === "function") paintParlay();
  });
  const after = said.querySelector(".manage-change-value") || said.querySelector(".manage-change-prop");
  if (after) after.after(drop);
  else said.append(drop);
}

function manageAddLeg(host) {
  if (!host || host.querySelector(":scope > .manage-add-leg")) return;
  const add = document.createElement("button");
  add.type = "button";
  add.className = "manage-change manage-add-leg";
  add.textContent = "+ Add a leg";
  add.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    const card = add.closest(".manage-card");
    const had = card && card.querySelector(".manage-add");
    if (card) card.querySelectorAll(".manage-add").forEach((node) => node.remove());
    if (had) return;
    const board = (card && card.closest(".find-board")) || document.querySelector(".find-board");
    const box = document.createElement("div");
    box.className = "manage-add find-new on";
    box.addEventListener("click", (hit) => hit.stopPropagation());
    if (typeof quickAddBox === "function" && board) {
      const quick = quickAddBox(board);
      quick.classList.add("quick-add-leg");
      box.append(quick);
    }
    host.append(box);
  });
  host.append(add);
}
const legNew = { open: false, pick: "", q: "" };

function legNewBox(board) {
  const box = document.createElement("div");
  box.className = "find-new";
  if (!legNew.open) {
    const add = document.createElement("button");
    add.type = "button";
    add.className = "find-new-add";
    add.textContent = "+ Add a leg";
    add.addEventListener("click", () => {
      legNew.open = true;
      if (typeof quickAddReset === "function") quickAddReset({ when: true, sport: true });
      legNewPaint();
      const tip = document.querySelector(".find-tray .find-new .quick-add");
      if (tip && typeof quickAddReveal === "function") quickAddReveal(tip);
    });
    box.append(add);
    return box;
  }
  box.classList.add("on");
  const top = document.createElement("div");
  top.className = "find-new-top";
  const title = document.createElement("b");
  title.textContent = "New leg";
  const shut = document.createElement("button");
  shut.type = "button";
  shut.className = "find-new-x";
  shut.setAttribute("aria-label", "Cancel the new leg");
  shut.textContent = "×";
  shut.addEventListener("click", () => {
    legNew.open = false;
    if (typeof quickAddReset === "function") quickAddReset({ when: true, sport: true });
    legNewPaint();
  });
  top.append(title, shut);
  box.append(top);
  if (typeof quickAddBox === "function") {
    const quick = quickAddBox(board);
    quick.classList.add("quick-add-leg");
    box.append(quick);
  } else {
    const none = document.createElement("p");
    none.className = "quiet";
    none.textContent = "Quick add is not ready.";
    box.append(none);
  }
  return box;
}

function legNewPaint() {
  document.querySelectorAll(".find-tray").forEach((tray) => {
    tray.querySelectorAll(":scope > .find-new").forEach((node) => node.remove());
    const board = tray.closest(".find-board");
    if (tray.hidden || !board || !parlayLeg.size) return;
    const box = legNewBox(board), rows = tray.querySelectorAll(":scope > .find-row");
    if (rows.length) rows[rows.length - 1].after(box); else tray.append(box);
  });
}

function legNewClose() {
  if (!legNew.open) return;
  legNew.open = false;
  legNewPaint();
}

function manageTurnRows() {
  const list = typeof saveList === "function" ? saveList() : [];
  return list.filter((item) => typeof manageShown === "function" ? manageShown(item) : true);
}

function manageTurnGather(rows) {
  const chosen = [];
  const seen = new Set();
  const used = [];
  let over = false;
  (rows || []).forEach((row) => {
    const fresh = [];
    (row.legs || []).forEach((leg) => {
      const mark = typeof parlayKey === "function" ? parlayKey(leg) : "";
      if (!mark || seen.has(mark)) return;
      fresh.push({ leg: { ...leg }, mark });
    });
    if (!fresh.length) return;
    if (chosen.length + fresh.length > 8) { over = true; return; }
    fresh.forEach((item) => { seen.add(item.mark); chosen.push(item.leg); });
    used.push(row);
  });
  return { legs: chosen, used, over };
}

function manageTurnClearOpen(ids) {
  if (!ids || !ids.has(window.parlayOpenId)) return;
  window.parlayOpenId = "";
  if (typeof parlayLeg !== "undefined") parlayLeg.clear();
  if (typeof parlayPick !== "undefined") parlayPick.clear();
}

function manageTurnJoin(targetId, sourceId) {
  if (typeof saveList !== "function" || typeof saveStore !== "function") return false;
  const list = saveList();
  const target = list.find((row) => row.id === targetId);
  const source = list.find((row) => row.id === sourceId);
  if (!target || !source || target.id === source.id || target.locked || source.locked) return false;
  const plan = manageTurnGather([target, source]);
  if (plan.over || plan.used.length < 2) return false;
  const stake = Math.round(plan.used.reduce((sum, row) => sum + (Number(row.stake) > 0 ? Number(row.stake) : 5), 0) * 100) / 100;
  const picks = [];
  const seen = new Set();
  plan.used.forEach((row) => (row.picks || []).forEach((one) => {
    const key = one.key || one.name;
    if (!key || seen.has(key)) return;
    seen.add(key);
    picks.push(one);
  }));
  const next = list.filter((row) => row.id !== source.id).map((row) => (row.id === target.id ? { ...row, at: Date.now(), stake, stakeTyped: true, legs: plan.legs, picks } : row));
  if (window.parlayOpenId === target.id || window.parlayOpenId === source.id) {
    window.parlayOpenId = "";
    if (typeof parlayLeg !== "undefined") parlayLeg.clear();
    if (typeof parlayPick !== "undefined") parlayPick.clear();
  }
  if (window.manageCombine) window.manageCombine.delete(source.id);
  saveStore(next);
  if (typeof saveOpen === "function") saveOpen(target.id);
  else if (typeof paintParlay === "function") paintParlay();
  return true;
}

function manageTurnMake() {
  const picked = manageTurnRows().filter((row) => window.manageCombine && window.manageCombine.has(row.id));
  const plan = manageTurnGather(picked);
  if (plan.over || plan.used.length < 2 || plan.legs.length < 2 || typeof saveList !== "function" || typeof saveStore !== "function") return;
  const stake = Math.round(plan.used.reduce((sum, row) => sum + (Number(row.stake) > 0 ? Number(row.stake) : 5), 0) * 100) / 100;
  const picks = [];
  const seen = new Set();
  plan.used.forEach((row) => (row.picks || []).forEach((one) => {
    const key = one.key || one.name;
    if (!key || seen.has(key)) return;
    seen.add(key);
    picks.push(one);
  }));
  const entry = { id: `p${Date.now()}`, at: Date.now(), stake, stakeTyped: true, legs: plan.legs, picks };
  const drop = new Set(plan.used.map((row) => row.id));
  manageTurnClearOpen(drop);
  saveStore([entry, ...saveList().filter((row) => !drop.has(row.id))].slice(0, 20));
  window.manageCombining = false;
  window.manageSplitting = false;
  window.manageShiftOpen = false;
  window.manageCombine = new Set();
  if (typeof saveOpen === "function") saveOpen(entry.id);
  else if (typeof paintParlay === "function") paintParlay();
}

function manageSplit(id) {
  if (typeof saveList !== "function" || typeof saveStore !== "function") return;
  const row = saveList().find((item) => item.id === id);
  const legs = (row && row.legs) || [];
  if (!row || row.locked || legs.length < 2) return;
  const rest = saveList().filter((item) => item.id !== id);
  if (rest.length + legs.length > 20) return;
  const typed = !!row.stakeTyped;
  const stake = Number(row.stake) > 0 ? Number(row.stake) : 5;
  const cents = Math.round((typed ? stake : 5 * legs.length) * 100);
  const base = Math.floor(cents / legs.length);
  let left = cents;
  const now = Date.now();
  const made = legs.map((leg, i) => {
    const mine = i === legs.length - 1 ? left : base;
    left -= mine;
    const picks = (row.picks || []).filter((one) => one.name && String(leg.label || "").startsWith(one.name));
    return { id: `p${now}-${i}`, at: now + i, stake: mine / 100, stakeTyped: typed, legs: [{ ...leg }], picks };
  });
  manageTurnClearOpen(new Set([id]));
  saveStore([...made, ...rest].slice(0, 20));
  if (window.manageCombine) window.manageCombine.delete(id);
  window.manageSplitting = false;
  window.manageShiftOpen = false;
  if (typeof saveOpen === "function") saveOpen(made[0].id);
  else if (typeof paintParlay === "function") paintParlay();
}

function manageCombineFlip(id, on) {
  if (!window.manageCombine) window.manageCombine = new Set();
  const next = typeof on === "boolean" ? on : !window.manageCombine.has(id);
  if (next) window.manageCombine.add(id);
  else window.manageCombine.delete(id);
  manageTurnMount();
}

function manageShiftStop() {
  window.manageCombining = false;
  window.manageSplitting = false;
  window.manageShiftOpen = false;
  window.manageCombine = new Set();
}

function manageShiftButton(label, go) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "find-saved-quick manage-shift";
  button.textContent = label;
  button.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    go();
  });
  return button;
}

function manageTurnMount() {
  const rows = manageTurnRows();
  const combining = !!window.manageCombining;
  const splitting = !!window.manageSplitting;
  const choosing = !!window.manageShiftOpen && !combining && !splitting;
  const picked = combining ? rows.filter((row) => window.manageCombine && window.manageCombine.has(row.id)) : [];
  const plan = combining ? manageTurnGather(picked) : null;
  const ready = !!(plan && !plan.over && plan.used.length >= 2 && plan.legs.length >= 2);
  const canBreak = rows.some((row) => (row.legs || []).length >= 2);
  const canMake = rows.length >= 2;
  document.querySelectorAll(".manage-board").forEach((board) => {
    board.classList.toggle("manage-combining", combining);
    board.classList.toggle("manage-splitting", splitting);
    board.querySelectorAll(".manage-card").forEach((card) => {
      const id = card.dataset.id || "";
      const row = rows.find((item) => item.id === id);
      const on = !!(row && window.manageCombine && window.manageCombine.has(id));
      card.classList.toggle("on-pick", combining && on);
      let box = card.querySelector(":scope > .manage-n > .manage-combine-box");
      if (!combining || !row) { if (box) box.remove(); }
      else if (!box) {
        const num = card.querySelector(":scope > .manage-n");
        box = document.createElement("input");
        box.type = "checkbox";
        box.className = "manage-combine-box";
        box.setAttribute("aria-label", "Include this bet");
        box.addEventListener("click", (event) => event.stopPropagation());
        box.addEventListener("change", () => manageCombineFlip(id, box.checked));
        if (num) num.prepend(box);
      }
      if (box && combining && row) box.checked = on;
      let split = card.querySelector(":scope > .manage-split");
      const breakable = !!(splitting && row && (row.legs || []).length >= 2);
      if (!breakable) { if (split) split.remove(); return; }
      if (split) return;
      split = document.createElement("button");
      split.type = "button";
      split.className = "manage-split";
      split.textContent = "Break";
      split.setAttribute("aria-label", "Break into single bets");
      split.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        manageSplit(id);
      });
      card.append(split);
    });
  });
  document.querySelectorAll(".find-saved-acts").forEach((acts) => {
    acts.querySelectorAll(".manage-shift-wrap").forEach((node) => node.remove());
    if (!canMake && !canBreak && !combining && !splitting) return;
    const open = choosing || combining || splitting;
    const wrap = document.createElement("span");
    wrap.className = "manage-shift-wrap";
    const go = document.createElement("button");
    go.type = "button";
    go.className = `find-saved-quick manage-turn${open ? " on" : ""}`;
    go.textContent = "Shift Legs";
    go.setAttribute("aria-expanded", open ? "true" : "false");
    go.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (open) manageShiftStop();
      else window.manageShiftOpen = true;
      manageTurnMount();
    });
    wrap.append(go);
    if (open) {
      const menu = document.createElement("div");
      menu.className = "manage-shift-menu";
      if (canMake) {
        const make = manageShiftButton("Make a parlay", () => {
          if (combining) return;
          window.manageShiftOpen = false;
          window.manageSplitting = false;
          window.manageCombining = true;
          window.manageCombine = new Set();
          manageTurnMount();
        });
        if (combining) make.classList.add("on");
        menu.append(make);
      }
      if (canBreak) {
        const split = manageShiftButton("Break a parlay", () => {
          if (splitting) return;
          window.manageShiftOpen = false;
          window.manageCombining = false;
          window.manageCombine = new Set();
          window.manageSplitting = true;
          manageTurnMount();
        });
        if (splitting) split.classList.add("on");
        menu.append(split);
      }
      if (combining) {
        const legs = plan ? plan.legs.length : 0;
        const done = manageShiftButton(plan && plan.over ? "8 legs is the max" : ready ? `One parlay, ${legs} legs` : "Make the parlay", () => manageTurnMake());
        done.disabled = !ready;
        done.title = ready ? "Every selected ticket goes into this one." : "Pick the parlays.";
        menu.append(done);
      }
      wrap.append(menu);
    }
    const quick = [...acts.querySelectorAll(".find-saved-quick")].find((button) => !button.classList.contains("find-saved-hide"));
    if (quick) quick.before(wrap);
    else acts.append(wrap);
  });
}

if (typeof paintParlay === "function") {
  const paintParlayNew = paintParlay;
  let manageEditPaint = false;
  paintParlay = function () {
    paintParlayNew.apply(this, arguments);
    legNewPaint();
    if (window.manageEditing && !manageEditPaint && typeof manageRefresh === "function") {
      manageEditPaint = true;
      try { manageRefresh(); } finally { manageEditPaint = false; }
    }
    manageTurnMount();
  };
}

function betCurrentMark(id) {
  if (!id) return;
  window.betCurrent = id;
  try { sessionStorage.setItem("betCurrent", id); } catch (error) {}
}

function betCurrentPick() {
  const id = window.betCurrent || "";
  let stored = "";
  try { stored = sessionStorage.getItem("betCurrent") || ""; } catch (error) {}
  const list = typeof saveList === "function" ? saveList() : [];
  const pick = id || stored;
  if (pick && list.some((row) => row.id === pick)) return pick;
  const newest = list.slice().sort((a, b) => (Number(b.at) || 0) - (Number(a.at) || 0))[0];
  return newest ? newest.id : "";
}

function betCurrentOpen() {
  const id = betCurrentPick();
  if (!id || typeof saveOpen !== "function") return false;
  if (window.parlayOpenId !== id) saveOpen(id);
  return window.parlayOpenId === id;
}

if (typeof saveNow === "function" && !window.betCurrentWrapped) {
  window.betCurrentWrapped = true;
  const betCurrentSave = saveNow;
  saveNow = function () {
    const before = window.parlayOpenId || "";
    const entry = betCurrentSave.apply(this, arguments);
    if (entry && entry.id && entry.id !== before) betCurrentMark(entry.id);
    return entry;
  };
}

window.legNewClose = legNewClose;
window.betCurrentMark = betCurrentMark;
window.betCurrentOpen = betCurrentOpen;
window.manageCombineFlip = manageCombineFlip;
window.manageSplit = manageSplit;
window.manageTurnGather = manageTurnGather;
window.manageTurnJoin = manageTurnJoin;
window.manageTurnMount = manageTurnMount;
