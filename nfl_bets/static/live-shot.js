/** Paste a screenshot on The Games. It lands in My Bets, and the slider opens on those bets. */

function liveShotFiles(cd) {
  const fromItems = [];
  for (const item of [...((cd && cd.items) || [])]) {
    if (String(item.type || "").startsWith("image/")) { const blob = item.getAsFile(); if (blob) fromItems.push(blob); }
  }
  return fromItems.length ? fromItems : [...((cd && cd.files) || [])].filter((file) => String(file.type || "").startsWith("image/"));
}

function liveShotFit(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("That screenshot could not be read."));
    reader.onload = () => {
      const raw = String(reader.result || "");
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, 1100 / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
        canvas.height = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
        const pen = canvas.getContext("2d");
        if (!pen) { resolve(raw); return; }
        pen.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.86));
      };
      img.onerror = () => resolve(raw);
      img.src = raw;
    };
    reader.readAsDataURL(file);
  });
}

function liveShotTail(name) {
  return String(name || "").toLowerCase().replace(/[^a-z ]/g, "").trim().split(" ").pop();
}

function liveShotGames() {
  const data = typeof liveLast !== "undefined" && liveLast ? liveLast : {};
  return [...(data.live || []), ...(data.done || []), ...(data.next || []), ...(data.week || [])];
}

function liveShotGame(printed) {
  const want = String(printed || "").trim();
  const tails = want.split(/\s+@\s+/).map(liveShotTail).filter(Boolean);
  const hit = liveShotGames().find((game) => {
    const match = String(game.match || "");
    if (want && match.toLowerCase() === want.toLowerCase()) return true;
    if (tails.length !== 2) return false;
    const have = match.split(/\s+@\s+/).map(liveShotTail);
    return tails.every((side) => have.includes(side));
  });
  if (!hit) return { name: want, kickoff: "" };
  return { name: hit.match || want, kickoff: hit.kickoff || hit.when || "" };
}

function liveShotOdds(text) {
  const n = Number(String(text || "").replace(/[−–]/g, "-").replace(/[^\d.+-]/g, ""));
  return Number.isFinite(n) && n ? n : 0;
}

function liveShotLeg(leg) {
  const player = String(leg.player || "").replace(/\s+/g, " ").trim();
  const market = String(leg.market || "").replace(/\s+/g, " ").trim();
  if (!player || !market) return null;
  const side = String(leg.side || "").toLowerCase();
  const line = leg.line == null || leg.line === "" ? null : Number(leg.line);
  let prop = market;
  if (/any\s*time touchdown/i.test(market)) prop = "Anytime TD";
  else if (/first touchdown/i.test(market)) prop = "First TD";
  else if (line != null && Number.isFinite(line) && !/win|moneyline|spread|touchdown/i.test(market)) prop = `${side === "under" ? "Under" : "Over"} ${line} ${market}`;
  const game = liveShotGame(leg.match);
  return { label: `${player} ${prop}`.replace(/\s+/g, " ").trim(), odds: liveShotOdds(leg.odds), market, match: game.name, kickoff: game.kickoff };
}

function liveShotStake(text, legs) {
  for (const raw of [text, ...(legs || []).map((leg) => leg.stake)]) {
    const n = Number(String(raw || "").replace(/[^0-9.]/g, ""));
    if (n > 0) return Math.round(Math.min(n, 100000) * 100) / 100;
  }
  return 5;
}

function liveShotCards(data) {
  if (Array.isArray(data.bets) && data.bets.length) return data.bets.map((bet) => ({ stake: bet.stake || data.stake, legs: bet.legs || [] }));
  return [{ stake: data.stake, legs: data.legs || [] }];
}

function liveShotPlace(button) {
  const pop = document.getElementById("live-track-pop");
  if (!pop || !button) return;
  const spot = button.getBoundingClientRect();
  const width = Math.min(416, window.innerWidth - 22);
  pop.hidden = false;
  pop.style.width = `${width}px`;
  const left = Math.max(12, Math.min(spot.right - width, window.innerWidth - width - 12));
  const top = Math.min(spot.bottom + 8, window.innerHeight - pop.offsetHeight - 12);
  pop.style.left = `${left}px`;
  pop.style.top = `${Math.max(12, top)}px`;
}

function liveShotClose() {
  const pop = document.getElementById("live-track-pop");
  if (pop) pop.hidden = true;
}

function liveShotReveal(legs) {
  if (typeof liveZoomApply === "function") liveZoomApply(typeof LIVE_ZOOM_MAX === "number" ? LIVE_ZOOM_MAX : 7, { master: true });
  const kicks = (legs || []).map((leg) => Date.parse(leg.kickoff)).filter((n) => Number.isFinite(n));
  if (kicks.length && typeof liveDayKey === "function") {
    const today = liveDayKey(Date.now());
    const tomorrow = liveDayKey(Date.now() + 24 * 60 * 60 * 1000);
    const day = liveDayKey(Math.min(...kicks));
    const started = kicks.some((n) => n <= Date.now());
    liveSpan = started && day === today ? "live" : day === today ? "next" : day === tomorrow ? "tomorrow" : "week";
    liveSpanHeld = true;
    liveSpanChosen = true;
    liveSpanPinned = true;
    try { localStorage.setItem("liveSpan", liveSpan); } catch (error) {}
  }
  if (typeof liveLast !== "undefined" && liveLast && typeof livePaint === "function") livePaint(liveLast, true);
}

async function liveShotKeep(data) {
  if (!liveBookReady) {
    const got = await fetch("/api/parlays", { credentials: "same-origin" }).then((res) => (res.ok ? res.json() : null)).catch(() => null);
    if (got && typeof liveLegsFrom === "function") liveLegsFrom(got);
  }
  let list = (typeof liveBook !== "undefined" && liveBook.slice()) || [];
  const shown = [];
  liveShotCards(data).forEach((card, index) => {
    const legs = (card.legs || []).map(liveShotLeg).filter((leg) => leg && leg.label);
    if (!legs.length) return;
    list.unshift({ id: `p${Date.now()}${index}`, at: Date.now(), stake: liveShotStake(card.stake, card.legs), legs, picks: [] });
    shown.push(...legs);
  });
  if (!shown.length) throw new Error("I could not read a bet on that screenshot.");
  list = list.slice(0, 20);
  const res = await fetch("/api/parlays", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ parlays: list }) });
  const savedBody = await res.json().catch(() => null);
  if (!res.ok) throw new Error((savedBody && savedBody.error) || "That bet did not save.");
  const saved = savedBody && Array.isArray(savedBody.parlays) ? savedBody.parlays : list;
  if (typeof liveLegsFrom === "function") liveLegsFrom({ parlays: saved });
  if (typeof liveBetN !== "undefined") { liveBetN = saved.length; if (typeof liveBetBadge === "function") liveBetBadge(); }
  try { localStorage.setItem("pod-saved-parlays", JSON.stringify(saved.slice(0, 20))); } catch (error) {}
  return shown;
}

async function liveShotRead(file) {
  const note = document.querySelector("#live-track-pop .live-track-note");
  const go = document.querySelector("[data-live-track]");
  if (!file || (go && go.disabled)) return;
  if (go) go.disabled = true;
  if (note) note.textContent = "Reading the bet.";
  try {
    const image = await liveShotFit(file);
    const response = await fetch("/api/how", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ image }) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "I could not read a bet on that screenshot.");
    const legs = await liveShotKeep(data);
    liveShotClose();
    liveShotReveal(legs);
  } catch (error) {
    if (note) note.textContent = error.message || "I could not read a bet on that screenshot.";
  } finally {
    if (go) go.disabled = false;
  }
}

function liveShotPop() {
  let pop = document.getElementById("live-track-pop");
  if (pop) return pop;
  pop = document.createElement("div");
  pop.id = "live-track-pop";
  pop.className = "live-track-pop";
  pop.hidden = true;
  const say = document.createElement("p");
  say.textContent = "Paste a screenshot. It goes on My Bets, and you stay here to track it.";
  const box = document.createElement("div");
  box.className = "live-track-box";
  box.contentEditable = "true";
  box.tabIndex = 0;
  box.setAttribute("role", "textbox");
  box.setAttribute("aria-label", "Paste the screenshot here");
  box.dataset.say = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? "Press ⌘V to paste the screenshot" : "Press Ctrl+V to paste the screenshot";
  box.addEventListener("paste", (event) => {
    const files = liveShotFiles(event.clipboardData);
    if (!files.length) return;
    event.preventDefault();
    liveShotRead(files[0]);
  });
  box.addEventListener("keydown", (event) => { if (event.key === "Escape") liveShotClose(); else if (!event.metaKey && !event.ctrlKey) event.preventDefault(); });
  const acts = document.createElement("div");
  acts.className = "live-track-acts";
  const file = document.createElement("input");
  file.type = "file";
  file.accept = "image/*";
  file.hidden = true;
  file.addEventListener("change", () => { const pick = file.files && file.files[0]; file.value = ""; if (pick) liveShotRead(pick); });
  const choose = document.createElement("button");
  choose.type = "button";
  choose.textContent = "Choose a file";
  choose.addEventListener("click", () => file.click());
  const stop = document.createElement("button");
  stop.type = "button";
  stop.textContent = "Never mind";
  stop.addEventListener("click", liveShotClose);
  const note = document.createElement("p");
  note.className = "live-track-note";
  acts.append(choose, stop, file);
  pop.append(say, box, acts, note);
  document.body.append(pop);
  return pop;
}

function liveShotOpen() {
  const pop = liveShotPop();
  if (!pop.hidden) { liveShotClose(); return; }
  const note = pop.querySelector(".live-track-note");
  if (note) note.textContent = "";
  liveShotPlace(document.querySelector("[data-live-track]"));
  const box = pop.querySelector(".live-track-box");
  if (box) box.focus();
}

window.liveShotOpen = liveShotOpen;
