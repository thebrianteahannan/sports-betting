// Roster names with props: grouped by position, most bets first. Defense and bench can be hidden per member.
function rosterGroup(roster, names, lined, rows, team) {
  const bare = (name) => plainName(String(name || "").replace(/, out$/, "")).replace(/ (jr|sr|ii|iii|iv|v)$/, "");
  const info = new Map(rows.filter((row) => row && row.name).map((row) => [bare(row.name), row]));
  if (team && team.name) rows.forEach((row) => { if (row && row.name) clubOf.set(bare(row.name), team.name); if (row && row.name && row.pos && typeof clubSpot !== "undefined") clubSpot.set(bare(row.name), String(row.pos)); });
  if (roster && team && team.name) roster.dataset.team = team.name;
  const tag = (node, row) => { if (row.def) node.dataset.def = "1"; if (row.bench) node.dataset.bench = "1"; };
  const buttons = [...names.querySelectorAll(":scope > button")];
  const groups = new Map();
  const top = Math.max(0, ...lined.map((hit) => (hit.bets || []).length));
  lined.forEach((hit, at) => {
    const button = buttons[at];
    if (!button) return;
    const row = info.get(bare(hit.name)) || {};
    const pos = String(row.pos || "");
    tag(button, row);
    if (pos) button.dataset.pos = pos;
    const count = (hit.bets || []).length;
    if (count * 3 < top) button.dataset.fringe = "1";
    const group = groups.get(pos) || { pos, total: 0, list: [] };
    group.total += count;
    group.list.push({ button, count, name: hit.name, hit });
    groups.set(pos, group);
  });
  names.querySelectorAll(":scope > span, :scope > details > span").forEach((span) => tag(span, info.get(bare(span.textContent)) || {}));
  const boxes = [...groups.values()].sort((a, b) => b.total - a.total || a.pos.localeCompare(b.pos)).map((group) => {
    const box = document.createElement("div");
    box.className = "find-group";
    group.list.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).forEach((item) => box.append(item.button));
    return box;
  });
  names.prepend(...boxes);
  groups.forEach((group) => group.list.forEach((item) => rosterPlus(item.button, item.hit)));
  const outs = [...names.querySelectorAll(":scope > span.find-absent")];
  if (outs.length) {
    const box = document.createElement("div");
    box.className = "find-group find-outs";
    box.append(...outs);
    if (boxes.length) boxes[boxes.length - 1].after(box); else names.prepend(box);
  }
  const hasDef = rows.some((row) => row && row.def), hasBench = rows.some((row) => row && row.bench);
  const kinds = [];
  if (hasDef || hasBench) kinds.push(hasDef ? ["defense", " Hide defense"] : ["bench", " Hide bench"]);
  if (names.querySelector(":scope > span, :scope > details > span:not(.find-absent)")) kinds.push(["empty", " Hide no-bet players"]);
  if (outs.length) kinds.push(["out", " Hide out players"]);
  if (names.querySelector('[data-fringe="1"]')) kinds.push(["stars", " Show only stars"]);
  if (!kinds.length) return;
  const bar = document.createElement("div");
  bar.className = "find-hides";
  kinds.forEach(([kind, text]) => {
    const label = document.createElement("label");
    label.className = "find-hide";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.dataset.kind = kind;
    box.checked = !!rosterFlags(roster)[kind];
    label.append(box, text);
    box.addEventListener("change", () => {
      const hide = window.memberHide || {}, name = roster.dataset.team;
      if (name) { const base = rosterFlags(roster), own = Object.fromEntries(["defense", "bench", "empty", "out", "stars"].map((key) => [key, !!base[key]])); window.memberHide = { ...hide, teams: { ...(hide.teams || {}), [name]: { ...own, [kind]: box.checked } } }; }
      else window.memberHide = { ...hide, [kind]: box.checked };
      rosterHide();
      fetch("/api/book", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ hide: window.memberHide }) }).catch(() => {});
    });
    bar.append(label);
  });
  names.prepend(bar);
  rosterHide();
}

const clubOf = new Map();
const CLUB_KEY = "pod-clubs";

function clubRemember() {
  try {
    const saved = JSON.parse(localStorage.getItem(CLUB_KEY) || "{}");
    clubOf.forEach((team, name) => { if (name && team) saved[name] = team; });
    localStorage.setItem(CLUB_KEY, JSON.stringify(saved));
  } catch (error) {}
}

try {
  const saved = JSON.parse(localStorage.getItem(CLUB_KEY) || "{}");
  Object.entries(saved).forEach(([name, team]) => { if (name && team) clubOf.set(name, team); });
} catch (error) {}

function rosterBareBet(row, person) {
  const legs = (row && row.legs) || [];
  if (legs.length !== 1 || row.locked) return false;
  const leg = legs[0];
  if (Number(leg.odds) || String(leg.market || "").trim()) return false;
  const name = String(person && person.name || "");
  return !!name && (String(leg.label || "") === name || String(leg.player || "") === name);
}

function rosterSavePlayer(person) {
  if (typeof saveList !== "function" || typeof saveStore !== "function" || !person || !person.name) return;
  const list = saveList();
  if (list.some((row) => rosterBareBet(row, person))) return;
  const sample = ((person.bets || [])[0]) || {};
  const leg = { label: person.name, player: person.name, odds: "", market: "", match: sample.match || "", kickoff: sample.kickoff || "", sport: sample.sport || person.sport || "" };
  const entry = { id: `p${Date.now()}`, at: Date.now(), stake: 5, legs: [leg], picks: [{ key: person.key, name: person.name, kind: "player" }] };
  saveStore([entry, ...list].slice(0, 20));
}

function rosterDropPlayer(person) {
  if (typeof saveList !== "function" || typeof saveStore !== "function" || !person) return;
  const list = saveList();
  const next = list.filter((row) => !rosterBareBet(row, person));
  if (next.length !== list.length) saveStore(next);
}

function rosterPlus(button, person) {
  if (!button || !person || !button.parentElement) return;
  const chip = document.createElement("span");
  chip.className = "find-chip";
  if (button.dataset.def) chip.dataset.def = button.dataset.def;
  if (button.dataset.bench) chip.dataset.bench = button.dataset.bench;
  if (button.dataset.fringe) chip.dataset.fringe = button.dataset.fringe;
  const info = document.createElement("button");
  info.type = "button";
  info.className = "find-info";
  info.title = `About ${person.name}`;
  info.setAttribute("aria-label", info.title);
  info.addEventListener("click", (event) => {
    event.stopPropagation();
    if (typeof showCardInGame === "function" && showCardInGame(info, person)) return;
    const board = info.closest(".find-board");
    const list = board && board.querySelector(".find-list");
    if (typeof openPlayerPop === "function") openPlayerPop(person, list);
  });
  const plus = document.createElement("button");
  plus.type = "button";
  plus.className = "find-plus";
  plus.setAttribute("aria-label", `Add ${person.name} to the parlay`);
  plus.addEventListener("click", () => {
    if (parlayPick.has(person.key)) {
      parlayPick.delete(person.key);
      [...parlayLeg.entries()].forEach(([key, bet]) => { if (String(bet.label || "").startsWith(person.name)) parlayLeg.delete(key); });
      rosterDropPlayer(person);
      if (typeof trayRoster === "function") trayRoster();
      paintParlay();
      return;
    }
    if (parlayPick.size >= 8) return;
    parlayPick.set(person.key, person);
    rosterSavePlayer(person);
    const row = (typeof saveList === "function" ? saveList() : []).find((item) => rosterBareBet(item, person));
    if (row && typeof manageEditSet === "function") {
      manageEditSet(row.id);
      window.manageEditLevel = { id: row.id, level: 2 };
      if (typeof manageShown === "function" && !manageShown(row)) {
        if (typeof manageFilter !== "undefined" && manageFilter === "locked") manageFilter = "all";
        if (typeof manageWhen !== "undefined") { manageWhen = "all"; if (typeof manageWhenHeld !== "undefined") manageWhenHeld = true; }
      }
    }
    window.saveGone = false;
    window.saveShut = false;
    const playing = plus.closest(".find-match");
    if (playing) {
      const posted = ((person.bets || []).find((bet) => bet.match) || {}).match || playing.dataset.parlayMatch || "";
      if (typeof parlayGameHold === "function") parlayGameHold(posted);
      if (typeof paintParlay === "function") paintParlay();
      if (typeof parlayGameRelease === "function") parlayGameRelease();
      return;
    }
    if (typeof birdMenu === "function") birdMenu("manage");
    const id = row && row.id;
    if (!id) return;
    let tries = 0;
    const look = () => {
      const card = document.querySelector(`.manage-card[data-id="${window.CSS && CSS.escape ? CSS.escape(id) : id}"]`);
      if (card) { card.scrollIntoView({ block: "center" }); return; }
      if (++tries < 30) setTimeout(look, 100);
    };
    look();
  });
  button.replaceWith(chip);
  chip.append(button, info, plus);
}

function rosterFlags(roster) {
  const hide = window.memberHide || {}, name = roster && roster.dataset.team;
  const own = (name && hide.teams && hide.teams[name]) || {};
  const pick = (key, on) => Object.prototype.hasOwnProperty.call(own, key) ? !!own[key] : on;
  return { defense: pick("defense", true), bench: pick("bench", false), empty: pick("empty", false), out: pick("out", false), stars: pick("stars", true) };
}

function rosterHide() {
  document.querySelectorAll(".find-roster").forEach((roster) => {
    const hide = rosterFlags(roster);
    roster.classList.toggle("hide-def", !!hide.defense);
    roster.classList.toggle("hide-bench", !!hide.bench);
    roster.classList.toggle("hide-empty", !!hide.empty);
    roster.classList.toggle("hide-out", !!hide.out);
    roster.classList.toggle("hide-fringe", !!hide.stars);
    roster.querySelectorAll(".find-hide input").forEach((box) => { box.checked = !!hide[box.dataset.kind]; });
  });
}
