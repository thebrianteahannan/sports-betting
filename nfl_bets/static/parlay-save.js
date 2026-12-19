/** Saved parlays on the search page. Kept on the membership, with this browser as a copy, so several can be built side by side on any device. */

const SAVE_KEY = "pod-saved-parlays", SAVE_WHO = "pod-saved-parlays-who";
window.parlayOpenId = window.parlayOpenId || "";
let saveSendTimer = 0, saveHeld = "", saveRev = 0, savePending = 0, saveUnsent = null;

function saveList() {
  try { return JSON.parse(localStorage.getItem(SAVE_KEY) || "[]"); } catch (error) { return []; }
}

function saveStore(list) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(list.slice(0, 20))); } catch (error) { console.log("[parlay-save] could not store", error); }
  saveRev += 1;
  saveSend(list.slice(0, 20));
}

function saveSend(list) {
  saveUnsent = list;
  if (!window.saveWho) return;
  clearTimeout(saveSendTimer);
  const rev = saveRev;
  savePending = 1;
  saveSendTimer = setTimeout(() => fetch("/api/parlays", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ parlays: list }) }).then((res) => { if (res.ok && rev === saveRev) saveUnsent = null; }).catch((error) => console.log("[parlay-save] could not send", error)).finally(() => { if (rev === saveRev) savePending = 0; }), 300);
}

async function saveSync() {
  const rev = saveRev;
  try {
    const response = await fetch("/api/parlays");
    if (!response.ok || rev !== saveRev) return;
    const { who, parlays } = await response.json();
    const local = saveList(), owner = localStorage.getItem(SAVE_WHO) || "";
    window.saveWho = who;
    localStorage.setItem(SAVE_WHO, who);
    if (rev !== saveRev || savePending || saveUnsent) { if (who) saveSend(saveUnsent || local); return; }
    if (!parlays.length && local.length && (!owner || owner === who)) { saveSend(local); return; }
    if (JSON.stringify(parlays) === JSON.stringify(local)) return;
    localStorage.setItem(SAVE_KEY, JSON.stringify(parlays));
    if (window.parlayOpenId && !parlays.some((row) => row.id === window.parlayOpenId)) { window.parlayOpenId = ""; saveHeld = saveSig([...parlayLeg.values()]); }
    if (document.querySelector(".find-board") && typeof paintParlay === "function") paintParlay();
  } catch (error) { console.log("[parlay-save] could not load", error); }
}

const saveWait = setInterval(() => { if (window.memberReady) { clearInterval(saveWait); saveSync(); saveRefreshOdds(); } }, 1000);
setInterval(() => { if (window.memberReady && document.visibilityState !== "hidden") saveRefreshOdds(); }, 120000);

const saveGoId = (!new URLSearchParams(location.search).get("game") && new URLSearchParams(location.search).get("bet")) || "";
if (saveGoId) {
  window.deskGoing = true;
  history.replaceState(null, "", "/");
  let saveGoTries = 0, saveGoAsked = false;
  const saveGo = setInterval(() => {
    if (++saveGoTries > 80) { clearInterval(saveGo); console.log("[parlay-save] could not open bet", saveGoId); return; }
    if (!window.saveWho || typeof window.birdMenu !== "function") return;
    const board = document.querySelector(".find-board");
    if (!board) { if (!saveGoAsked) { saveGoAsked = true; birdMenu("find"); } return; }
    if (!(board.people || []).length && saveGoTries < 30) return;
    clearInterval(saveGo);
    saveOpen(saveGoId);
    document.querySelectorAll(".find-tray.find-shut").forEach((tray) => { const fold = tray.querySelector(".find-fold"); if (fold) { saveAutoShut.delete(tray); fold.click(); } });
  }, 250);
}

const saveSeek = new URLSearchParams(location.search), saveSeekGame = saveSeek.get("game") || "";
if (document.documentElement.classList.contains("desk-going")) {
  const born = Date.now();
  const reveal = setInterval(() => {
    if (!document.querySelector("#desk-glass-in .find-board") && !(Date.now() - born > 4000 && document.body.classList.contains("needs-member")) && Date.now() - born < 10000) return;
    clearInterval(reveal);
    requestAnimationFrame(() => requestAnimationFrame(() => document.documentElement.classList.remove("desk-going")));
  }, 100);
}
if (saveSeek.get("go") === "find") {
  window.deskGoing = true;
  history.replaceState(null, "", "/");
  const wait = setInterval(() => { if (!window.memberReady || typeof window.birdMenu !== "function") return; clearInterval(wait); birdMenu("find"); }, 250);
}
if (saveSeek.get("go") === "rec") {
  window.deskGoing = true;
  const tab = saveSeek.get("tab") || "";
  history.replaceState(null, "", "/");
  const wait = setInterval(() => {
    if (!window.memberReady || typeof window.birdMenu !== "function") return;
    clearInterval(wait);
    if (tab === "stats" || tab === "golden") startHistTab = tab;
    birdMenu(tab === "stats" || tab === "golden" ? "history" : "rec");
  }, 250);
}
if (saveSeek.get("go") === "manage") {
  window.deskGoing = true;
  history.replaceState(null, "", "/");
  window.saveGone = false;
  window.saveShut = false;
  const wait = setInterval(() => { if (!window.memberReady || typeof window.birdMenu !== "function") return; clearInterval(wait); birdMenu("find"); }, 250);
}
if (saveSeek.get("td") === "1") {
  window.deskGoing = true;
  history.replaceState(null, "", "/");
  let tdTries = 0, tdAsked = false;
  const waitTd = setInterval(() => {
    if (++tdTries > 160) { clearInterval(waitTd); console.log("[parlay-save] could not open anytime TDs"); return; }
    if (!window.memberReady || typeof window.birdMenu !== "function") return;
    const desk = document.getElementById("desk");
    if (!desk || !desk.classList.contains("tv-full")) { if (typeof goFull === "function") goFull(); return; }
    const board = document.querySelector("#desk-glass-in .find-board");
    if (!board) { if (!tdAsked) { tdAsked = true; birdMenu("find"); } return; }
    if (typeof startTdGo !== "function") return;
    if (!(board.people || []).some((person) => person.kind === "player" && (person.bets || []).length)) return;
    clearInterval(waitTd);
    startTdGo(board);
  }, 250);
}
if (saveSeek.get("from") === "live") document.addEventListener("click", (event) => {
  const desk = document.getElementById("desk");
  if (!event.target.closest || !event.target.closest("#desk-back") || !desk || desk.classList.contains("bird-on") || !document.querySelector("#desk-glass-in .find-board")) return;
  event.stopImmediatePropagation(); event.preventDefault(); window.location.href = "/live";
}, true);
function seekBoardGame(want, sport, kick) {
  const same = (match) => match === want || (typeof findSameGame === "function" && findSameGame(match, want));
  const rows = ((window.state && state.board && state.board.games) || []).filter((row) => row && same(row.match) && (!sport || !row.sport || row.sport === sport));
  const at = Date.parse(kick || "");
  const near = Number.isFinite(at) ? rows.filter((row) => Math.abs(Date.parse(row.kickoff || "") - at) < 36 * 3600000) : rows;
  return (near.length ? near : rows).slice().sort((a, b) => Math.abs(Date.parse(a.kickoff || "") - (Number.isFinite(at) ? at : Date.now())) - Math.abs(Date.parse(b.kickoff || "") - (Number.isFinite(at) ? at : Date.now())))[0] || null;
}

function seekPaintGame(board, want, sport, kick, espn) {
  const posted = seekBoardGame(want, sport, kick);
  let fromBet = null;
  const same = (match) => match === want || (typeof findSameGame === "function" && findSameGame(match, want));
  (board.people || []).forEach((person) => (person.bets || []).forEach((row) => {
    if (!row || !row.match || !same(row.match) || (sport && row.sport && row.sport !== sport)) return;
    if (!fromBet || Date.parse(row.kickoff || "") > Date.parse(fromBet.kickoff || "")) fromBet = row;
  }));
  const game = posted
    ? { ...posted, espnId: posted.espnId || espn || "" }
    : fromBet
      ? { ...fromBet, sport: fromBet.sport || sport, kickoff: fromBet.kickoff || kick, espnId: espn || "" }
      : { match: want, sport, kickoff: kick, espnId: espn };
  const teams = board.querySelector(":scope > .find-teams");
  const list = board.querySelector(":scope > .find-list");
  const hits = board.querySelector(":scope > .find-hits:not(.find-tray)");
  const span = board.querySelector(":scope > .find-span");
  if (!teams || !list || typeof paintMatch !== "function") return false;
  if (hits) hits.replaceChildren();
  teams.replaceChildren();
  list.replaceChildren();
  list.classList.remove("find-only-on");
  if (span) { span.classList.add("find-picked"); span.querySelectorAll(".find-games").forEach((node) => { node.open = false; }); }
  paintMatch(teams, game, board.people || [], list, hits, true);
  const shown = teams.querySelector(".find-match");
  if (shown && !shown.querySelector(".find-side-go")) {
    let when = shown.querySelector(".find-when");
    if (!when) { when = document.createElement("p"); when.className = "find-when"; shown.prepend(when); }
    if (game.match && !when.textContent.includes(game.match)) when.textContent = [game.match, when.textContent].filter(Boolean).join(" · ");
    const brief = teams.querySelector(".find-brief");
    if (brief) brief.open = true;
  }
  return true;
}

function seekTeamBet(board, label) {
  const want = String(label || "");
  if (!want) return false;
  const gist = [...board.querySelectorAll(".rec-gist")].find((node) => node.textContent === want);
  if (!gist) return false;
  const row = gist.closest(".rec-bet");
  const side = gist.closest(".find-side");
  const body = side && side.parentElement;
  const sides = body ? [...body.querySelectorAll(":scope > .find-side")] : [];
  const gos = body && body.parentElement ? [...body.parentElement.querySelectorAll(":scope > .find-side-go")] : [];
  const go = gos[sides.indexOf(side)];
  if (go && !go.classList.contains("on")) go.click();
  const tab = side && [...side.querySelectorAll(".find-tab")].find((node) => /Team bets/.test(node.textContent || ""));
  if (tab && !tab.classList.contains("on")) tab.click();
  const shown = [...board.querySelectorAll(".rec-gist")].find((node) => node.isConnected && node.textContent === want);
  const live = (shown && shown.closest(".rec-bet")) || row;
  if (live && live.isConnected) {
    if (!live.querySelector(".k-news")) {
      const tag = document.createElement("button");
      tag.type = "button";
      tag.className = "bet-kind k-news";
      tag.textContent = "News";
      const hit = (window.beatRows || []).find((item) => (item.bets || []).some((bet) => bet.label === want));
      tag.title = (hit && hit.line) || "";
      live.append(tag);
    }
    live.classList.add("find-flash");
    live.style.scrollMarginTop = "5.5rem";
    if (typeof gameScrollTo === "function") gameScrollTo(live);
    else live.scrollIntoView({ block: "center" });
    setTimeout(() => live.classList.remove("find-flash"), 4400);
  }
  return true;
}

if (saveSeekGame) {
  const bet = saveSeek.get("bet") || "", leg = `${saveSeek.get("label") || ""}|${saveSeek.get("market") || ""}`;
  const seekSport = saveSeek.get("sport") || "", seekKick = saveSeek.get("kick") || "", seekEspn = saveSeek.get("espn") || "";
  window.deskGoing = true;
  history.replaceState(null, "", "/");
  let seekTries = 0, seekAsked = false, seekOpened = false;
  const seek = setInterval(() => {
    if (++seekTries > 160) { clearInterval(seek); console.log("[parlay-save] could not open game", saveSeekGame); return; }
    if (!window.memberReady || typeof window.birdMenu !== "function") return;
    const board = document.querySelector(".find-board");
    if (!board) { if (!seekAsked) { seekAsked = true; birdMenu("find"); } return; }
    if (!seekOpened) {
      if (board.querySelector(".bet-load")) return;
      if (!(board.people || []).length && seekTries < 40) return;
      if (bet && !window.saveWho && seekTries < 40) return;
      const hit = [...board.querySelectorAll(".find-games button")].find((node) => {
        const name = String(node.textContent || "").split(",")[0];
        return String(node.textContent || "").startsWith(saveSeekGame) || (typeof findSameGame === "function" && findSameGame(name, saveSeekGame));
      });
      if (!hit && !seekBoardGame(saveSeekGame, seekSport, seekKick) && seekTries < 80 && !seekEspn) return;
      seekOpened = true;
      if (bet) { saveOpen(bet); document.querySelectorAll(".find-tray.find-shut").forEach((tray) => { const fold = tray.querySelector(".find-fold"); if (fold) { saveAutoShut.delete(tray); fold.click(); } }); }
      if (hit) hit.click();
      else seekPaintGame(board, saveSeekGame, seekSport, seekKick, seekEspn);
      return;
    }
    const match = board.querySelector(".find-match");
    if (match && bet) {
      clearInterval(seek);
      const glass = document.getElementById("desk-glass-in");
      let stay = true;
      const stop = () => { stay = false; };
      ["wheel", "touchstart", "keydown"].forEach((kind) => window.addEventListener(kind, stop, { passive: true, once: true }));
      const top = () => { if (stay && glass) glass.scrollTop = 0; };
      top();
      [400, 900, 1600].forEach((ms) => setTimeout(top, ms));
      document.querySelectorAll(".find-tray.find-shut").forEach((tray) => { const fold = tray.querySelector(".find-fold"); if (fold) { saveAutoShut.delete(tray); fold.click(); } });
      return;
    }
    if (match && leg === "|") { clearInterval(seek); match.style.scrollMarginTop = "5.5rem"; if (typeof gameScrollTo === "function") gameScrollTo(match); else match.scrollIntoView({ block: "start" }); return; }
    if (match && leg !== "|") {
      const wantLabel = saveSeek.get("label") || "";
      if (seekTeamBet(board, wantLabel)) { clearInterval(seek); return; }
      const have = (board.people || []).some((person) => (person.bets || []).some((row) => row && row.label === wantLabel && (row.match === saveSeekGame || (typeof findSameGame === "function" && findSameGame(row.match, saveSeekGame)))));
      if (!have && typeof loadFindWeek === "function") loadFindWeek(board);
      if (have && board.dataset.seekBet !== "1") {
        board.dataset.seekBet = "1";
        seekPaintGame(board, saveSeekGame, seekSport, seekKick, seekEspn);
        return;
      }
    }
    const box = board.querySelector(".find-match > .find-bets");
    if (!box) return;
    clearInterval(seek);
    if (typeof scriptRecJump === "function") scriptRecJump(box.parentElement, (info) => String(info.legs || "").split("||").includes(leg)); else box.open = true;
    setTimeout(() => {
      const row = [...box.querySelectorAll(".find-script-leg")].find((node) => node.getClientRects().length && `${node.dataset.label}|${node.dataset.market}` === leg) || box;
      row.classList.add("find-flash"); setTimeout(() => row.classList.remove("find-flash"), 4400);
    }, 900);
  }, 250);
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && window.memberReady) saveSync(); });

function saveSig(legs) {
  return legs.map((bet) => parlayKey(bet)).sort().join("~");
}

function saveLegChance(leg) {
  const n = Number(leg && leg.odds);
  if (!n) return -1;
  return n < 0 ? Math.abs(n) / (Math.abs(n) + 100) : 100 / (n + 100);
}

function saveSortLegs(legs) {
  return [...(legs || [])].sort((a, b) => saveLegChance(b) - saveLegChance(a) || String(a.label || "").localeCompare(String(b.label || "")));
}

function saveStampOdds(legs) {
  return (legs || []).map((leg) => {
    const odds = Number(leg && leg.odds);
    if (!odds || Number(leg.addedOdds)) return leg;
    return { ...leg, addedOdds: odds };
  });
}

function saveLegMark(leg) {
  return [leg && leg.label, leg && leg.match, leg && leg.market].map((part) => String(part || "").toLowerCase().replace(/\s+/g, " ").trim()).join("|");
}

function saveSeenOdds(list) {
  const seen = new Map();
  [...(list || [])].sort((a, b) => (Number(a && a.at) || 0) - (Number(b && b.at) || 0)).forEach((row) => {
    (row.legs || []).forEach((leg) => {
      const key = saveLegMark(leg), was = Number(leg.addedOdds) || Number(leg.odds);
      if (key && was && !seen.has(key)) seen.set(key, was);
    });
  });
  return seen;
}

function saveAlignOdds(list) {
  const seen = saveSeenOdds(list);
  let changed = false;
  (list || []).forEach((row) => {
    if (!row || row.locked) return;
    (row.legs || []).forEach((leg) => {
      const was = seen.get(saveLegMark(leg));
      if (!was || Number(leg.addedOdds) === was) return;
      leg.addedOdds = was;
      changed = true;
    });
  });
  return changed;
}

function saveOrderList(list) {
  let changed = false;
  (list || []).forEach((row) => {
    if (!row || row.locked || row.legOrder === "hand" || !(row.legs || []).length) return;
    const stamped = saveStampOdds(row.legs);
    const next = saveSortLegs(stamped);
    if (stamped.some((leg, i) => leg !== row.legs[i]) || next.some((leg, i) => leg !== stamped[i] && String(leg.label || "") !== String((row.legs[i] || {}).label || ""))) {
      row.legs = next;
      changed = true;
    } else if (stamped.some((leg, i) => Number(leg.addedOdds) !== Number((row.legs[i] || {}).addedOdds))) {
      row.legs = stamped;
      changed = true;
    }
  });
  return saveAlignOdds(list) || changed;
}

function saveSortOpen() {
  if (typeof parlayLeg === "undefined" || parlayLeg.size < 2) return;
  const open = saveList().find((row) => row.id === window.parlayOpenId);
  if (open && (open.locked || open.legOrder === "hand")) return;
  const legs = [...parlayLeg.values()];
  const sorted = saveSortLegs(legs);
  if (sorted.every((bet, i) => bet === legs[i])) return;
  parlayLeg.clear();
  sorted.forEach((bet) => parlayLeg.set(parlayKey(bet), bet));
}

function saveMarketSame(a, b) {
  const fold = (text) => String(text || "").toLowerCase().replace(/\s+/g, " ").trim();
  return !a || !b || fold(a) === fold(b);
}

function saveLiveBet(leg, people) {
  const board = document.querySelector(".find-board");
  const bets = (people || (board && board.people) || []).flatMap((person) => person.bets || []);
  return bets.find((row) => row.label === leg.label && (!leg.match || row.match === leg.match) && saveMarketSame(row.market, leg.market) && Number(row.odds)) || null;
}

async function saveBoardPeople() {
  const board = document.querySelector(".find-board");
  const people = [...((board && board.people) || [])];
  if (typeof loadFind !== "function") return people;
  const parts = await Promise.all(["today", "week"].map((span) => loadFind(span).catch(() => null)));
  parts.forEach((data) => ((data && data.people) || []).forEach((person) => people.push(person)));
  return people;
}

function saveApplyOdds(leg, odds) {
  const next = Number(odds);
  if (!leg || !next) return false;
  if (!Number(leg.addedOdds) && Number(leg.odds)) leg.addedOdds = Number(leg.odds);
  if (Number(leg.odds) === next) return false;
  leg.odds = next;
  return true;
}

async function saveRefreshOdds() {
  if (saveRefreshOdds.busy || typeof saveList !== "function") return;
  if (saveRefreshOdds.at && Date.now() - saveRefreshOdds.at < 110000) return;
  const list = saveList();
  const rows = list.filter((row) => row && (row.legs || []).length);
  if (!rows.length) return;
  saveRefreshOdds.busy = true;
  saveRefreshOdds.at = Date.now();
  try {
    let changed = saveOrderList(list);
    let moved = false;
    const missing = [];
    const people = await saveBoardPeople();
    rows.forEach((row) => (row.legs || []).forEach((leg) => {
      if (row.locked && !Number(leg.lockedOdds) && Number(leg.odds)) { leg.lockedOdds = Number(leg.odds); changed = true; }
      const live = saveLiveBet(leg, people);
      if (live) {
        if (row.locked) {
          if (Number(leg.nowOdds) !== Number(live.odds)) { leg.nowOdds = Number(live.odds); changed = true; }
        } else if (saveApplyOdds(leg, live.odds)) { changed = true; moved = true; }
      } else missing.push(leg);
    }));
    for (let i = 0; i < missing.length; i += 8) {
      const chunk = missing.slice(i, i + 8);
      const response = await fetch("/api/choose", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ list: "slip", legs: chunk }) });
      if (!response.ok) break;
      const data = await response.json();
      const hits = (data && data.legs) || [];
      chunk.forEach((leg) => {
        const hit = hits.find((row) => String(row.label || "").toLowerCase() === String(leg.label || "").toLowerCase() && (!row.match || !leg.match || row.match === leg.match));
        if (!hit) return;
        const owner = rows.find((row) => (row.legs || []).includes(leg));
        if (owner && owner.locked) {
          if (Number(leg.nowOdds) !== Number(hit.odds)) { leg.nowOdds = Number(hit.odds); changed = true; }
        } else if (saveApplyOdds(leg, hit.odds)) { changed = true; moved = true; }
      });
    }
    rows.forEach((row) => {
      if (!row.locked && row.legOrder !== "hand") row.legs = saveSortLegs(row.legs);
      if (!row.locked && moved && row.slipOdds) { delete row.slipOdds; changed = true; }
    });
    if (saveAlignOdds(list)) changed = true;
    if (!changed) return;
    saveStore(list);
    if (window.parlayOpenId && typeof parlayLeg !== "undefined") {
      const open = list.find((row) => row.id === window.parlayOpenId);
      if (open && !open.locked) {
        parlayLeg.clear();
        (open.legs || []).forEach((bet) => parlayLeg.set(parlayKey(bet), bet));
      }
    }
    if (typeof paintParlay === "function") paintParlay();
  } catch (error) {
    console.log("[parlay-save] could not refresh odds", error);
  } finally {
    saveRefreshOdds.busy = false;
  }
}

function parlayStakeOf() {
  const n = Number(window.parlayStake);
  if (n > 0) return n;
  const row = window.parlayOpenId && saveList().find((one) => one.id === window.parlayOpenId);
  return Number(row && row.stake) > 0 ? Number(row.stake) : 5;
}

function parlayStakeSet(amount, typed) {
  window.parlayStake = Number.isFinite(amount) && amount > 0 ? Math.round(Math.min(amount, 100000) * 100) / 100 : 5;
  if (typed) window.parlayStakeTyped = true;
  if (parlayLeg.size) saveNow();
  return window.parlayStake;
}

function saveNow() {
  if (!parlayLeg.size) return null;
  const list = saveList();
  const entry = { id: window.parlayOpenId || `p${Date.now()}`, at: Date.now(), legs: [...parlayLeg.values()], picks: [...parlayPick.values()].map(({ bets, ...rest }) => rest) };
  const at = list.findIndex((row) => row.id === entry.id);
  entry.legs = saveStampOdds(entry.legs);
  if (!(at >= 0 && list[at].legOrder === "hand")) entry.legs = saveSortLegs(entry.legs);
  else entry.legOrder = "hand";
  if (at >= 0 && list[at].group) entry.group = list[at].group;
  if (at >= 0 && list[at].slate) entry.slate = true;
  if (at >= 0 && list[at].slateId) entry.slateId = list[at].slateId;
  if (at >= 0 && list[at].slateAt) entry.slateAt = list[at].slateAt;
  if (at >= 0 && list[at].locked) {
    entry.locked = true;
    if (list[at].lockedAt) entry.lockedAt = list[at].lockedAt;
    entry.lockedOdds = saveSig(entry.legs) === saveSig(list[at].legs) ? (list[at].lockedOdds || savePrice(entry.legs) || "") : (savePrice(entry.legs) || "");
    if (list[at].lockedBook) entry.lockedBook = list[at].lockedBook;
    if ("lockedBonus" in list[at]) entry.lockedBonus = list[at].lockedBonus;
  }
  if (window.parlayNote) {
    entry.strategy = window.parlayNote.strategy || "";
    entry.strategyCode = window.parlayNote.strategyCode || "";
    entry.strategyRead = window.parlayNote.strategyRead || "";
    window.parlayNote = null;
  } else if (at >= 0 && saveSig(entry.legs) === saveSig(list[at].legs || [])) {
    if (list[at].strategy) entry.strategy = list[at].strategy;
    if (list[at].strategyCode) entry.strategyCode = list[at].strategyCode;
    if (list[at].strategyRead) entry.strategyRead = list[at].strategyRead;
  }
  const stake = Number(window.parlayStake) > 0 ? Number(window.parlayStake) : (at >= 0 && Number(list[at].stake)) || 5;
  entry.stake = stake;
  if (window.parlayStakeTyped || (at >= 0 && list[at].stakeTyped)) entry.stakeTyped = true;
  window.parlayStake = stake;
  if (at >= 0 && list[at].slipOdds && saveSig(entry.legs) === saveSig(list[at].legs || [])) entry.slipOdds = list[at].slipOdds;
  if (at >= 0) list[at] = entry; else list.unshift(entry);
  saveAlignOdds(list);
  saveStore(list);
  window.parlayOpenId = entry.id;
  return entry;
}

function savePatch(id, patch) {
  const list = saveList();
  const at = list.findIndex((row) => row.id === id);
  if (at < 0) return null;
  list[at] = { ...list[at], ...patch };
  saveStore(list);
  return list[at];
}

function saveLock(id) {
  const list = saveList();
  const row = list.find((item) => item.id === id);
  if (!row || !(row.legs || []).length) return null;
  row.locked = true;
  row.lockedAt = Date.now();
  if (!row.lockedOdds) row.lockedOdds = savePrice(row.legs) || "";
  (row.legs || []).forEach((leg) => { if (!Number(leg.lockedOdds) && Number(leg.odds)) leg.lockedOdds = Number(leg.odds); });
  saveStore(list);
  if (typeof bankSpend === "function") bankSpend(row);
  return row;
}

function saveUnlock(id, opts) {
  const list = saveList();
  const row = list.find((item) => item.id === id);
  if (!row) return null;
  delete row.locked;
  delete row.lockedAt;
  delete row.lockedOdds;
  delete row.lockedBook;
  delete row.lockedBonus;
  (row.legs || []).forEach((leg) => {
    if (Number(leg.nowOdds)) leg.odds = Number(leg.nowOdds);
    delete leg.lockedOdds;
    delete leg.nowOdds;
  });
  saveStore(list);
  if (!(opts && opts.quiet) && typeof bankReturn === "function") bankReturn(id);
  return row;
}

function saveLegPatch(id, legIndex, patch) {
  const list = saveList();
  const row = list.find((item) => item.id === id);
  if (!row || !Array.isArray(row.legs) || !row.legs[legIndex]) return null;
  row.legs[legIndex] = { ...row.legs[legIndex], ...patch };
  if (row.locked) row.lockedOdds = savePrice(row.legs) || row.lockedOdds || "";
  saveStore(list);
  return row;
}

window.savePatch = savePatch;
window.saveLock = saveLock;
window.saveUnlock = saveUnlock;
window.saveLegPatch = saveLegPatch;

function saveDetach() {
  const open = saveList().find((row) => row.id === window.parlayOpenId);
  if (open && parlayLeg.size && saveSig(open.legs) !== saveSig([...parlayLeg.values()])) saveNow();
  window.parlayOpenId = "";
}

function saveLeave() {
  if (parlayLeg.size && saveSig([...parlayLeg.values()]) !== saveHeld) saveNow();
  window.parlayOpenId = "";
}

function saveOpen(id) {
  const entry = saveList().find((row) => row.id === id);
  if (!entry || id === window.parlayOpenId) return;
  saveLeave();
  const board = document.querySelector(".find-board");
  const people = (board && board.people) || [];
  parlayPick.clear(); parlayLeg.clear();
  (entry.picks || []).forEach((lite) => { const bare = String(lite.key || "").replace(/[\s\-–—:]+$/, ""), live = people.find((who) => who.key === lite.key || who.key === bare) || { ...lite, bets: [] }; parlayPick.set(live.key, live); });
  const known = saveList().flatMap((row) => row.picks || []);
  (entry.legs || []).forEach((bet) => { const label = String(bet.label || ""); if ([...parlayPick.values()].some((one) => one.name && label.startsWith(one.name))) return; const lite = known.find((one) => one.name && label.startsWith(one.name)); if (lite) parlayPick.set(lite.key, people.find((who) => who.key === lite.key) || { ...lite, bets: [] }); });
  (entry.legs || []).forEach((bet) => {
    const live = entry.locked ? bet : (people.flatMap((who) => who.bets || []).find((row) => row.label === bet.label && row.market === bet.market && row.match === bet.match) || bet);
    parlayLeg.set(parlayKey(live), live);
  });
  window.parlayOpenId = id;
  window.parlayStake = Number(entry.stake) > 0 ? Number(entry.stake) : 5;
  window.parlayStakeTyped = !!entry.stakeTyped;
  saveCollapseForBet();
  if (typeof trayRoster === "function") trayRoster();
  paintParlay();
}

function saveDrop(id) {
  const row = saveList().find((item) => item.id === id);
  if (row && row.locked && typeof bankReturn === "function") bankReturn(id);
  const same = row && typeof parlayLeg !== "undefined" && saveSig(row.legs || []) && saveSig(row.legs || []) === saveSig([...parlayLeg.values()]);
  saveStore(saveList().filter((item) => item.id !== id));
  if (window.parlayOpenId === id || same) {
    window.parlayOpenId = "";
    window.parlayStake = 5;
    window.parlayStakeTyped = false;
    saveHeld = "";
    parlayPick.clear();
    parlayLeg.clear();
    if (typeof trayRoster === "function") trayRoster();
  }
  paintParlay();
}

function saveNew() {
  saveLeave();
  parlayPick.clear(); parlayLeg.clear();
  window.parlayStake = 5;
  window.parlayStakeTyped = false;
  if (typeof trayRoster === "function") trayRoster();
  paintParlay();
}

function savePrice(legs) {
  const dec = legs.reduce((p, leg) => p * (1 + findRank(leg.odds)), 1);
  if (!(dec > 1)) return "";
  const price = dec >= 2 ? Math.round((dec - 1) * 100) : Math.round(-100 / (dec - 1));
  return price > 0 ? `+${price}` : String(price);
}

function saveChipSaid(row) {
  const who = (row.picks || []).map((lite) => String(lite.name || "").replace(/[\s\-–—:]+$/, "").split(" ").pop()).filter(Boolean);
  if (who.length) return `${who.slice(0, 2).join(", ")}${row.legs.length > 2 ? ` +${row.legs.length - 2}` : ""}`;
  if (row.group && row.legs.length < 3) return row.legs.map((bet) => String(bet.label || "").replace(/\s+spread$/i, "")).join(", ");
  return `${row.legs.length} ${row.legs.length === 1 ? "leg" : "legs"}`;
}

function saveMoneySaid(n) {
  const v = Math.round(Number(n) * 100) / 100;
  if (!Number.isFinite(v)) return "";
  return Math.abs(v - Math.round(v)) < 0.005 ? String(Math.round(v)) : v.toFixed(2);
}

function saveRowStake(row) {
  return Number(row && row.stake) > 0 ? Number(row.stake) : 5;
}

function saveRowWin(row) {
  const price = (row && row.locked && row.lockedOdds) || (row && row.slipOdds) || savePrice((row && row.legs) || []);
  const n = Number(String(price).replace("+", ""));
  const stake = saveRowStake(row);
  if (!Number.isFinite(n) || !n || !(stake > 0)) return 0;
  return Math.round(stake * (n < 0 ? 100 / -n : n / 100) * 100) / 100;
}

function savePackTally(list) {
  const rows = (list || []).filter((row) => (row.legs || []).length);
  return {
    n: rows.length,
    stake: Math.round(rows.reduce((sum, row) => sum + saveRowStake(row), 0) * 100) / 100,
    profit: Math.round(rows.reduce((sum, row) => sum + saveRowWin(row), 0) * 100) / 100,
  };
}

function saveAllShareTicket(rows) {
  const legs = (rows || []).filter((row) => (row.legs || []).length).map((row) => {
    const games = typeof gameShortList === "function" ? gameShortList(row.legs) : "";
    const price = savePrice(row.legs), n = Number(String(price).replace("+", ""));
    const stake = saveRowStake(row);
    const pct = Number.isFinite(n) && typeof findPct === "function" ? findPct(n) : "";
    const cash = Number.isFinite(n) && n && typeof findCash === "function" ? findCash(n, stake) : "";
    return { label: saveChipSaid(row), odds: Number.isFinite(n) ? n : 0, pct, cash, stake, form: games || (row.legs.length > 1 ? `${row.legs.length}-leg` : ""), kickoff: (row.legs[0] || {}).kickoff || "" };
  });
  const tally = savePackTally(rows);
  return { title: "My bets", american: "", impliedPct: "", legs, card: "mine", pack: true, stake: tally.stake, profit: tally.profit };
}

function saveStep(dir) {
  const list = saveList();
  const at = list.findIndex((row) => row.id === window.parlayOpenId);
  const next = at + dir;
  if (next < 0 || next >= list.length) return;
  saveOpen(list[next].id);
}

function savePaint() {
  if (parlayLeg.size || parlayPick.size) document.querySelectorAll(".find-tips").forEach((node) => node.remove());
  else {
    const board = document.querySelector("#desk-glass-in .find-board");
    if (board && !board.tipsSeen && board.querySelector(":scope > .find-tray")) {
      board.tipsSeen = true;
      setTimeout(saveTips);
    }
  }
  const list = saveList();
  const open = list.find((row) => row.id === window.parlayOpenId);
  const same = open && saveSig(open.legs) === saveSig([...parlayLeg.values()]);
  document.querySelectorAll(".find-tray").forEach((tray) => {
    const ticket = tray.querySelector(".find-ticket");
    if (ticket && parlayLeg.size && !tray.querySelector("button.find-save")) {
      const save = document.createElement("button");
      save.type = "button";
      save.className = "find-save";
      save.textContent = save.title = same ? "Saved ✓" : open ? "Save changes" : "Save";
      save.classList.toggle("on", Boolean(same));
      save.addEventListener("click", () => { saveNow(); paintParlay(); });
      const edit = ticket.querySelector("button.share-bet");
      if (!same) { if (edit) edit.before(save); else ticket.append(save); }
      const wipe = document.createElement("button");
      wipe.type = "button";
      wipe.className = "find-save find-save-wipe";
      wipe.textContent = "Delete";
      wipe.setAttribute("aria-label", "Delete this whole parlay"); wipe.title = "Delete this parlay";
      wipe.addEventListener("click", () => {
        if (window.parlayOpenId && saveList().some((row) => row.id === window.parlayOpenId) && !window.confirm("Delete this saved parlay?")) return;
        if (window.parlayOpenId) saveStore(saveList().filter((row) => row.id !== window.parlayOpenId));
        window.parlayOpenId = "";
        parlayPick.clear(); parlayLeg.clear();
        if (typeof trayRoster === "function") trayRoster();
        paintParlay();
      });
      const locked = Boolean(open && open.locked);
      const lock = document.createElement("button");
      lock.type = "button";
      lock.className = "find-save find-bet-lock";
      lock.classList.toggle("on", locked);
      lock.title = locked ? "Locked in" : "Lock this bet in";
      lock.setAttribute("aria-label", lock.title);
      lock.setAttribute("aria-pressed", String(locked));
      lock.addEventListener("click", () => {
        const row = window.parlayOpenId && saveList().find((item) => item.id === window.parlayOpenId);
        if (row && row.locked) { saveUnlock(row.id); paintParlay(); return; }
        const saved = saveNow();
        const id = (saved && saved.id) || window.parlayOpenId;
        if (id) saveLock(id);
        paintParlay();
      });
      const last = same ? edit : save;
      if (last) last.before(wipe); else ticket.append(wipe);
      wipe.before(lock);
      const pin = () => {
        if (!edit || getComputedStyle(edit).position !== "absolute") return;
        if (!same) { save.classList.add("find-save-pin"); save.style.right = `${ticket.clientWidth - edit.offsetLeft + 6}px`; }
        wipe.classList.add("find-save-pin"); wipe.style.right = `${ticket.clientWidth - last.offsetLeft + 6}px`;
        lock.classList.add("find-save-pin"); lock.style.right = `${ticket.clientWidth - wipe.offsetLeft + 6}px`;
        const text = ticket.querySelector(":scope > b");
        const crowd = lock.offsetLeft - text.offsetLeft - 6;
        if (text && (text.lastElementChild || text).getBoundingClientRect().right - text.getBoundingClientRect().left > crowd) {
          save.style.top = wipe.style.top = lock.style.top = `${edit.offsetHeight + 6}px`; save.style.right = "0px";
          wipe.style.right = same ? "0px" : `${ticket.clientWidth - save.offsetLeft + 6}px`;
          lock.style.right = `${ticket.clientWidth - wipe.offsetLeft + 6}px`;
          ticket.style.paddingBottom = `${edit.offsetHeight + 8}px`;
        } else ticket.style.paddingRight = `${ticket.clientWidth - lock.offsetLeft + 6}px`;
      };
      const fold = tray.querySelector(".find-fold");
      if (edit && fold && !edit.getClientRects().length) fold.addEventListener("click", function later() { if (!edit.isConnected || edit.getClientRects().length) { fold.removeEventListener("click", later); if (edit.isConnected) pin(); } });
      else pin();
    }
    const say = !tray.hidden && tray.querySelector(".find-say");
    if (say && !say.querySelector("button.find-close")) {
      const mine = saveList();
      if (mine.length > 1) {
        const at = mine.findIndex((row) => row.id === window.parlayOpenId);
        const fold = say.querySelector(".find-fold");
        [["find-step-prev", "Previous", -1, at <= 0], ["find-step-next", "Next", 1, at >= mine.length - 1]].forEach(([kind, label, dir, off]) => {
          const go = document.createElement("button");
          go.type = "button";
          go.className = `find-step ${kind}`;
          go.textContent = label;
          go.title = `${label} bet`;
          go.setAttribute("aria-label", go.title);
          go.disabled = off;
          go.addEventListener("click", () => saveStep(dir));
          if (fold) fold.before(go); else say.append(go);
        });
      }
      const close = document.createElement("button");
      close.type = "button";
      close.className = "find-close";
      close.textContent = "×";
      close.setAttribute("aria-label", "Close this parlay"); close.title = "Close this parlay";
      close.addEventListener("click", () => { saveBetsRest(); saveNew(); });
      say.append(close);
    }
    const board = tray.closest(".find-board");
    if (board && (board.dataset.page === "rec" || board.classList.contains("find-rec-page"))) {
      tray.parentElement.querySelectorAll(":scope > .find-saved").forEach((node) => node.remove());
      return;
    }
    const old = [...tray.parentElement.querySelectorAll(":scope > .find-saved")]; let box = old.shift(); old.forEach((node) => node.remove());
    if (!box) { box = document.createElement("div"); box.className = "find-saved"; } if (box.nextElementSibling !== tray) tray.before(box);
    box.replaceChildren();
    box.hidden = false; box.classList.toggle("find-saved-gone", !!window.saveGone);
    box.classList.remove("find-saved-shut", "find-saved-slim", "find-saved-panel");
    const back = document.createElement("button"); back.type = "button"; back.className = "find-saved-back"; back.textContent = `My bets (${list.length}) ▾`;
    back.addEventListener("click", () => { window.saveGone = false; paintParlay(); }); box.append(back);
    const betOpen = saveBetOpen(tray);
    const head = document.createElement("p"); head.className = "find-say";
    const title = document.createElement("b"); title.className = "find-saved-title"; title.textContent = "MY BETS"; head.append(title);
    const hide = document.createElement("button");
    hide.type = "button";
    hide.className = "find-saved-quick find-saved-hide";
    hide.textContent = "Hide";
    hide.addEventListener("click", () => { window.saveGone = true; paintParlay(); });
    const quick = document.createElement("button");
    quick.type = "button";
    quick.className = "find-saved-quick";
    quick.textContent = "Quick Add";
    quick.addEventListener("click", () => { if (typeof quickAddOpen === "function") quickAddOpen(); });
    const share = document.createElement("button");
    share.type = "button";
    share.className = "share-bet find-saved-share";
    share.title = "Share all my bets";
    share.setAttribute("aria-label", share.title);
    share.dataset.share = "rec";
    const pack = saveAllShareTicket(list);
    share.dataset.shareId = String((window.recTickets = window.recTickets || []).push({ ticket: pack, name: "My bets" }) - 1);
    share.hidden = !pack.legs.length;
    const acts = document.createElement("span");
    acts.className = "find-saved-acts";
    acts.append(hide, quick);
    if (!betOpen) acts.append(share);
    head.append(acts); box.append(head);
    const bag = document.createElement("div");
    bag.className = "find-saved-list manage-pick";
    if (typeof manageFill === "function") manageFill(bag, { inline: true });
    box.append(bag);
  });
}

function saveStacks(box) {
  const go = document.createElement("button");
  go.type = "button";
  go.className = "find-saved-st";
  go.textContent = window.saveStacksOpen ? "Hide strategies" : "Strategies";
  go.setAttribute("aria-expanded", String(Boolean(window.saveStacksOpen)));
  go.addEventListener("click", () => { window.saveStacksOpen = !window.saveStacksOpen; paintParlay(); });
  box.append(go);
  if (!window.saveStacksOpen || typeof paintGameStacks !== "function") return;
  const picked = saveStacksPicked(), teams = document.querySelector("#desk-glass-in .find-teams");
  if (teams && !teams.stackWatch) {
    teams.stackWatch = true;
    new MutationObserver(() => { const panel = window.saveStacksPanel; if (window.saveStacksOpen && panel && panel.isConnected && panel.dataset.picked !== saveStacksPicked()) saveStacksSync(); }).observe(teams, { childList: true, subtree: true });
  }
  const games = picked ? [picked] : [...new Set([...parlayLeg.values()].map((bet) => bet.match).filter(Boolean))];
  const key = `${picked ? "pick:" : ""}${games.join("|")}`, kept = window.saveStacksPanel;
  if (kept && kept.dataset.key === key) { box.append(kept); return; }
  const panel = document.createElement("div");
  panel.className = "find-saved-stacks";
  panel.dataset.key = key;
  panel.dataset.picked = picked;
  if (!games.length) {
    const host = document.createElement("div");
    host.className = "find-stack-host";
    panel.append(host);
    paintGameStacks(host, { match: "" });
    const open = host.querySelector("details");
    if (open) { open.open = true; open.querySelector("summary b").textContent = "Parlay strategies for every game"; }
  }
  games.forEach((match) => {
    const host = document.createElement("div");
    host.className = "find-stack-host";
    panel.append(host);
    paintGameStacks(host, { match });
    const open = host.querySelector("details");
    if (!open) return;
    open.open = true;
    if (games.length > 1) open.querySelector("summary b").textContent = `Parlay strategies for ${typeof gameShort === "function" ? gameShort(match) : match}`;
  });
  window.saveStacksPanel = panel;
  box.append(panel);
}

function saveStacksPicked() {
  const box = [...document.querySelectorAll("#desk-glass-in .find-teams .find-stacks[data-match]")].pop();
  return box ? box.dataset.match : "";
}

function saveStacksSync() {
  const box = document.querySelector("#desk-glass-in .find-saved");
  const go = box && box.querySelector(":scope > .find-saved-st");
  if (!go) return;
  const old = box.querySelector(":scope > .find-saved-stacks"), spot = document.createComment(""), temp = document.createElement("div");
  if (old) old.replaceWith(spot); else box.append(spot);
  saveStacks(temp);
  const [fresh, panel] = [...temp.children];
  go.replaceWith(fresh);
  if (panel) spot.replaceWith(panel); else spot.remove();
}

async function saveFillOdds() {
  if (saveFillOdds.busy || saveFillOdds.done) return;
  const list = saveList();
  const legs = [];
  list.forEach((row) => (row.legs || []).forEach((leg) => { if (leg && leg.label && !Number(leg.odds)) legs.push(leg); }));
  if (!legs.length) return;
  saveFillOdds.busy = true;
  try {
    const response = await fetch("/api/choose", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ list: "slip", legs }) });
    if (!response.ok) { saveFillOdds.done = true; return; }
    const data = await response.json();
    const by = new Map(((data && data.legs) || []).filter((leg) => Number(leg.odds)).map((leg) => [String(leg.label || "").toLowerCase(), leg]));
    let changed = false;
    list.forEach((row) => (row.legs || []).forEach((leg) => {
      const hit = by.get(String(leg.label || "").toLowerCase());
      if (!hit || Number(leg.odds)) return;
      leg.odds = Number(hit.odds);
      if (hit.match) leg.match = hit.match;
      if (hit.kickoff) leg.kickoff = hit.kickoff;
      if (hit.sport) leg.sport = hit.sport;
      changed = true;
    }));
    saveFillOdds.done = true;
    if (changed) { saveStore(list); if (typeof paintParlay === "function") paintParlay(); }
  } catch (error) {
    saveFillOdds.busy = false;
    console.log("[parlay-save] could not price a pasted leg", error);
  }
}

if (typeof paintParlay === "function") {
  const paintParlayBase = paintParlay;
  paintParlay = function () {
    saveSortOpen();
    paintParlayBase.apply(this, arguments);
    saveFillOdds();
    const sig = saveSig([...parlayLeg.values()]), open = saveList().find((row) => row.id === window.parlayOpenId);
    if (window.parlayOpenId && open && !parlayLeg.size) {
      saveStore(saveList().filter((row) => row.id !== window.parlayOpenId));
      window.parlayOpenId = "";
      saveHeld = "";
    } else if (parlayLeg.size && sig !== saveHeld && (!open || saveSig(open.legs) !== sig)) { saveHeld = ""; const saved = saveNow(); if (saved && typeof manageReveal === "function") manageReveal(saved); }
    savePaint();
  };
}

const saveScrollTop = new WeakMap(), saveAutoShut = new Set(); let saveFoldAt = 0;

function saveBetOpen(tray) {
  return !!(tray && !tray.hidden && !tray.classList.contains("find-shut") && (typeof parlayLeg !== "undefined" && parlayLeg.size || typeof parlayPick !== "undefined" && parlayPick.size));
}

function saveBetsRest() {
  window.saveGone = false;
  window.savePeek = false;
  window.saveShut = true;
  try { localStorage.setItem("savedShut", "1"); } catch (error) { console.log("[parlay-save] could not keep fold", error); }
}

function saveCollapseForBet() {}

window.saveCollapseForBet = saveCollapseForBet;
window.saveBetOpen = saveBetOpen;
function saveReopen(box) {
  if (box.scrollTop > 2 || Date.now() - saveFoldAt < 700 || (box !== document.scrollingElement && !/auto|scroll/.test(getComputedStyle(box).overflowY))) return;
  const shut = [...saveAutoShut].find((node) => node.isConnected && box.contains(node) && node.classList.contains("find-shut")); const fold = shut && shut.querySelector(".find-fold");
  if (fold) { saveAutoShut.delete(shut); fold.click(); }
}
document.addEventListener("wheel", (event) => { const box = event.deltaY < 0 && event.target.closest && event.target.closest("#desk-glass-in"); if (box) saveReopen(box); }, { passive: true });
document.addEventListener("scroll", (event) => {
  const box = event.target === document ? document.scrollingElement : event.target;
  if (!box || !box.querySelector || box.closest(".find-tray")) return;
  const top = box.scrollTop;
  saveReopen(box);
  if (!saveScrollTop.has(box) || top < saveScrollTop.get(box)) { saveScrollTop.set(box, top); return; }
  saveScrollTop.set(box, top);
  const board = box.querySelector(".find-board");
  if (!board || typeof whereFind !== "function") return;
  const tray = box.querySelector(".find-tray:not([hidden]):not(.find-shut):not(.find-edit)");
  const fold = tray && tray.querySelector(".find-fold");
  if (!fold) return;
  let next = tray.nextElementSibling; while (next && !next.getClientRects().length) next = next.nextElementSibling;
  if (!next) return;
  const start = next.classList.contains("find-start");
  if (!start && !board.querySelector(".find-teams .find-match, .find-list > h3")) return;
  const rect = tray.getBoundingClientRect(), at = next.getBoundingClientRect().top;
  const past = at <= rect.top + 1, stuck = at < rect.bottom - 1;
  const end = tray.scrollTop + tray.clientHeight >= tray.scrollHeight - 2, long = tray.scrollHeight > tray.clientHeight + 2;
  if (past || (stuck && (start || (long && end)))) { saveFoldAt = Date.now(); fold.click(); saveAutoShut.add(tray); }
}, true);
document.addEventListener("click", (event) => {
  const go = event.target.closest && event.target.closest(".find-games-go");
  if (!go || !window.saveStacksOpen) return;
  window.saveStacksOpen = false;
  paintParlay();
  setTimeout(() => { const span = document.querySelector("#desk-glass-in .find-span"); if (span) span.scrollIntoView({ block: "start", behavior: "smooth" }); }, 50);
});
document.addEventListener("click", (event) => { const fold = event.target.closest && event.target.closest(".find-fold"); if (!fold) return; if (event.isTrusted) saveAutoShut.delete(fold.closest(".find-tray")); for (let node = fold; node; node = node.parentElement) saveScrollTop.delete(node); }, true);

function saveTips() {
  document.querySelectorAll(".find-tips").forEach((node) => node.remove());
}
