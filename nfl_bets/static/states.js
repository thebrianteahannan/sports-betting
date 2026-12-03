const STATE_NAME = Object.fromEntries("AL=Alabama,AK=Alaska,AZ=Arizona,AR=Arkansas,CA=California,CO=Colorado,CT=Connecticut,DE=Delaware,DC=Washington D.C.,FL=Florida,GA=Georgia,HI=Hawaii,ID=Idaho,IL=Illinois,IN=Indiana,IA=Iowa,KS=Kansas,KY=Kentucky,LA=Louisiana,ME=Maine,MD=Maryland,MA=Massachusetts,MI=Michigan,MN=Minnesota,MS=Mississippi,MO=Missouri,MT=Montana,NE=Nebraska,NV=Nevada,NH=New Hampshire,NJ=New Jersey,NM=New Mexico,NY=New York,NC=North Carolina,ND=North Dakota,OH=Ohio,OK=Oklahoma,OR=Oregon,PA=Pennsylvania,RI=Rhode Island,SC=South Carolina,SD=South Dakota,TN=Tennessee,TX=Texas,UT=Utah,VT=Vermont,VA=Virginia,WA=Washington,WV=West Virginia,WI=Wisconsin,WY=Wyoming".split(",").map((row) => row.split("=")));
const STATE_KIND = {
  none: { level: "none", note: "No extra limit on these bets, including college player props." },
  props: { level: "some", note: "College player props stay off because of the state you live in. Spreads, totals, and moneylines can still be bet." },
  home: { level: "some", note: "Bets on in-state college teams stay off. College player props on other teams can still be bet." },
  live: { level: "some", note: "Live college player props stay off. Pre-game college props can still be bet." },
  both: { level: "some", note: "College player props stay off because of the state you live in, and bets on in-state colleges stay off." },
  tourney: { level: "some", note: "College player props stay off because of the state you live in. In-state colleges are limited to tournament games." },
  off: { level: "lot", note: "FanDuel Sportsbook is not offered here, so these lines cannot be placed in this state." },
};
const STATE_GROUP = {
  none: "AR KS KY MI NC WV WY",
  props: "AZ CO LA MD OH PA TN",
  home: "CT DC IA IL MO NJ",
  live: "IN",
  both: "MA NY VA",
  tourney: "VT",
};
const STATE_LAW = {};
Object.entries(STATE_GROUP).forEach(([kind, codes]) => {
  codes.split(" ").forEach((code) => { STATE_LAW[code] = { code, name: STATE_NAME[code], kind, ...STATE_KIND[kind] }; });
});
Object.keys(STATE_NAME).forEach((code) => {
  if (!STATE_LAW[code]) STATE_LAW[code] = { code, name: STATE_NAME[code], kind: "off", ...STATE_KIND.off };
});
STATE_LAW.FL.kind = "props";
STATE_LAW.FL.level = "some";
STATE_LAW.FL.note = "Hard Rock is your sportsbook. We use FanDuel for the odds and prices. Your sportsbook is different, and the numbers are usually close. College player props stay off because of the state you live in.";
const BOOKS = [
  { id: "fanduel", name: "FanDuel", href: "https://sportsbook.fanduel.com/", states: "AZ AR CO CT DC IL IN IA KS KY LA MD MA MI MO NJ NY NC OH PA TN VT VA WV WY" },
  { id: "hardrock", name: "Hard Rock", href: "https://www.hardrock.bet/", states: "AZ CO FL IL IN MI NJ OH TN VA" },
  { id: "draftkings", name: "DraftKings", href: "https://sportsbook.draftkings.com/", states: "AZ AR CO CT DC IL IN IA KS KY LA ME MD MA MI MO NH NJ NY NC OH OR PA TN VT VA WV WY" },
  { id: "betmgm", name: "BetMGM", href: "https://sports.betmgm.com/", states: "AZ CO DC IL IN IA KS KY LA MD MA MI MO NC NJ NV NY OH PA TN VA WV WY" },
  { id: "thescore", name: "theScore", href: "https://www.thescore.bet/", states: "AZ CO DC IA IL IN KS KY LA MA MD MI MO NC NJ NY OH PA TN VA WV" },
];

function booksHere(code) {
  const state = String(code || window.memberState || "").toUpperCase();
  return BOOKS.filter((book) => book.states.split(" ").includes(state));
}

function stateName(code) {
  return (STATE_LAW[String(code || window.memberState || "").toUpperCase()] || {}).name || "your state";
}

function memberBooks() {
  const raw = Array.isArray(window.memberBookList) && window.memberBookList.length ? window.memberBookList : (window.memberBook ? [window.memberBook] : []);
  return [...new Set(raw.map((id) => String(id || "").trim().toLowerCase()).filter(Boolean))];
}

function usesBook(id) {
  return memberBooks().includes(id);
}

function bookLink() {
  const open = booksHere();
  const mine = memberBooks().map((id) => BOOKS.find((book) => book.id === id)).find((book) => book && open.some((item) => item.id === book.id));
  return mine || open[0] || BOOKS[0];
}

function fillBookChecks(node) {
  if (!node) return;
  const picked = new Set(memberBooks());
  const open = booksHere();
  const admin = !!(window.memberAdmin || (window.state && window.state.admin));
  const openIds = new Set(open.map((book) => book.id));
  node.replaceChildren(...(admin ? BOOKS : open).map((book) => {
    const label = document.createElement("label");
    const box = document.createElement("input");
    box.type = "checkbox";
    box.value = book.id;
    box.checked = picked.has(book.id);
    label.append(box, document.createTextNode(admin && !openIds.has(book.id) ? `${book.name} (not available in your state)` : book.name));
    return label;
  }));
}

function bookChecks(node) {
  return node ? [...node.querySelectorAll("input:checked")].map((input) => input.value) : [];
}

function fillBookSelect(node) {
  if (!node || node.tagName !== "SELECT") return;
  const picked = window.memberBook || "";
  const openIds = new Set(booksHere().map((book) => book.id));
  node.innerHTML = `<option value="">Choose your sportsbook</option>${BOOKS.map((book) => {
    const open = openIds.has(book.id);
    const label = open ? book.name : `${book.name} (not available in your state)`;
    return `<option value="${book.id}"${open ? "" : " disabled"}${open && book.id === picked ? " selected" : ""}>${label}</option>`;
  }).join("")}`;
}

function stateOptions(selected) {
  const rows = Object.values(STATE_LAW).sort((a, b) => a.name.localeCompare(b.name));
  return `<option value="">Choose your state</option>${rows.map((row) => `<option value="${row.code}"${row.code === selected ? " selected" : ""}>${row.name}</option>`).join("")}`;
}

function fillStateSelect(node, selected) {
  if (!node) return;
  node.innerHTML = stateOptions(selected || window.memberState || "");
}

function lawDay() {
  return `${window.memberState || ""}:${new Date().toLocaleDateString("en-CA")}`;
}

function lawNote() {
  let seen = false;
  try { seen = localStorage.getItem("parlay-law-day") === lawDay(); } catch (error) { seen = false; }
  return window.lawShut === window.memberState || seen ? "" : lawText();
}

function lawText() {
  const row = STATE_LAW[window.memberState || ""];
  if (!row) return "";
  const other = booksHere().filter((book) => book.id !== "fanduel");
  if (row.kind === "off" && other.length) return `${row.name}: FanDuel Sportsbook is not offered. You can place these FanDuel prices on ${other.map((book) => book.name).join(", ")}. The number is usually close, and sometimes the same. Check it before you bet.`;
  if (row.level === "none") return "";
  const book = BOOKS.find((item) => item.id === window.memberBook);
  const extra = book && book.id !== "fanduel" && !row.note.includes("usually close") ? ` ${book.name} is your sportsbook. We use FanDuel for the odds and prices. Your sportsbook is different, and the numbers are usually close.` : "";
  return `${row.name}: ${row.note.replaceAll("because of the state you live in", `because you live in ${row.name}`)}${extra}`;
}

function blockCollege(card) {
  if (!["props", "both", "tourney", "off"].includes(window.memberLaw || "")) return false;
  const legs = [...(card.legs || []), ...((card.groups || []).flatMap((group) => group.legs || []))];
  return legs.some((leg) => /NCAA/.test(`${leg.sport || ""} ${leg.label || ""}`));
}

function applyMember(code) {
  const row = STATE_LAW[String(code || "").toUpperCase()];
  window.memberState = row ? row.code : "";
  window.memberLaw = row ? row.kind : "";
  ["member-state", "laws-state"].forEach((id) => fillStateSelect(document.getElementById(id), window.memberState));
  const callPick = document.getElementById("call-state-pick");
  if (callPick && window.saveState) paintStatePick(callPick, saveState, window.memberState);
  fillBookChecks(document.getElementById("call-book"));
  if (document.getElementById("pane-laws") && !document.getElementById("pane-laws").hidden) paintLaws();
}

let lawsMap = "";
function paintLaws() {
  const map = document.getElementById("laws-map");
  const you = document.getElementById("laws-you");
  const detail = document.getElementById("laws-detail");
  if (!map || !you || !detail) return;
  const mine = STATE_LAW[window.memberState || ""];
  you.textContent = mine ? `Your state is ${mine.name}.` : "Your state is not set yet. Set it on your membership.";
  fillStateSelect(document.getElementById("laws-state"), window.memberState);
  const show = (code) => {
    const row = STATE_LAW[code];
    if (!row) return;
    detail.textContent = `${row.name}. ${row.note}`;
    map.querySelectorAll("[data-code]").forEach((node) => node.classList.toggle("on", node.dataset.code === code.toLowerCase()));
  };
  const draw = () => {
    map.querySelectorAll("path, circle").forEach((node) => {
      const code = (node.getAttribute("class") || "").toLowerCase().split(/\s+/).find((bit) => STATE_LAW[bit.toUpperCase()] && !bit.includes("-"));
      if (!code) return;
      const row = STATE_LAW[code.toUpperCase()];
      node.dataset.law = row.level;
      node.dataset.code = code;
      node.setAttribute("role", "button");
      node.setAttribute("aria-label", row.name);
      if (mine && code === mine.code.toLowerCase()) node.classList.add("you");
    });
    if (mine) show(mine.code); else detail.textContent = "Click a state to read its rule.";
  };
  if (lawsMap) { map.innerHTML = lawsMap; draw(); return; }
  fetch("/us-map.svg").then((response) => response.text()).then((text) => { lawsMap = text; map.innerHTML = text; draw(); }).catch(() => { map.textContent = "The map did not load."; });
}

function paintStatePick(row, save, current) {
  const names = Object.values(STATE_LAW).sort((a, b) => a.name.localeCompare(b.name));
  row.innerHTML = `<div class="state-combo"><input id="bird-state" type="text" placeholder="Type your state" autocomplete="off" spellcheck="false"><button type="button" class="state-combo-drop" aria-label="Show all states">▾</button><div class="state-combo-list" hidden></div></div><button type="button" id="bird-state-go">That's my state</button><div id="bird-map"></div>`;
  const input = row.querySelector("#bird-state"), list = row.querySelector(".state-combo-list"), map = row.querySelector("#bird-map");
  let picked = "";
  const match = (text) => { const q = String(text || "").trim().toLowerCase(); return names.find((item) => item.name.toLowerCase() === q || item.code.toLowerCase() === q); };
  const mark = () => map.querySelectorAll("[data-code]").forEach((node) => node.classList.toggle("on", node.dataset.code === picked.toLowerCase()));
  const choose = (code) => { const item = STATE_LAW[code]; if (!item) return; picked = item.code; input.value = item.name; input.classList.remove("bad"); list.hidden = true; mark(); };
  const show = (text) => {
    const q = String(text || "").trim().toLowerCase();
    const hits = q ? [...names.filter((item) => item.name.toLowerCase().startsWith(q) || item.code.toLowerCase() === q), ...names.filter((item) => !item.name.toLowerCase().startsWith(q) && item.code.toLowerCase() !== q && item.name.toLowerCase().includes(q))] : names;
    list.innerHTML = hits.map((item) => `<button type="button" data-state-pick="${item.code}">${item.name}</button>`).join("");
    list.hidden = !hits.length;
  };
  const send = () => { const item = STATE_LAW[picked] || match(input.value) || (list.hidden ? null : STATE_LAW[(list.querySelector("[data-state-pick]") || {}).dataset?.statePick]); if (!item) { input.classList.add("bad"); input.focus(); return; } choose(item.code); save(item.code); };
  input.addEventListener("focus", () => show(input.value === (STATE_LAW[picked] || {}).name ? "" : input.value));
  input.addEventListener("input", () => { picked = (match(input.value) || {}).code || ""; input.classList.remove("bad"); mark(); show(input.value); });
  input.addEventListener("keydown", (event) => { if (event.key === "Escape") list.hidden = true; if (event.key === "Enter") send(); });
  input.addEventListener("blur", () => setTimeout(() => { if (!row.contains(document.activeElement)) list.hidden = true; }, 150));
  row.querySelector(".state-combo-drop").addEventListener("click", () => { if (list.hidden) { show(""); input.focus(); } else list.hidden = true; });
  list.addEventListener("pointerdown", (event) => { const hit = event.target.closest("[data-state-pick]"); if (!hit) return; event.preventDefault(); choose(hit.dataset.statePick); });
  row.querySelector("#bird-state-go").addEventListener("click", send);
  map.addEventListener("click", (event) => { const node = event.target.closest("[data-code]"); if (node) choose(node.dataset.code.toUpperCase()); });
  const draw = (text) => {
    map.innerHTML = text;
    map.querySelectorAll("path, circle").forEach((node) => {
      const code = (node.getAttribute("class") || "").toLowerCase().split(/\s+/).find((bit) => STATE_LAW[bit.toUpperCase()] && !bit.includes("-"));
      if (!code) return;
      node.dataset.code = code; node.setAttribute("role", "button"); node.setAttribute("aria-label", STATE_LAW[code.toUpperCase()].name);
    });
    mark();
    if (window.labelOnlineMap) labelOnlineMap(map);
  };
  if (current) choose(current);
  if (lawsMap) draw(lawsMap); else fetch("/us-map.svg").then((response) => response.text()).then((text) => { lawsMap = text; draw(text); }).catch(() => { map.hidden = true; });
}

document.getElementById("laws-map").addEventListener("click", (event) => {
  const node = event.target.closest("[data-code]");
  if (!node) return;
  const row = STATE_LAW[node.dataset.code.toUpperCase()];
  const detail = document.getElementById("laws-detail");
  if (row && detail) detail.textContent = `${row.name}. ${row.note}`;
  document.querySelectorAll("#laws-map [data-code]").forEach((item) => item.classList.toggle("on", item === node || item.dataset.code === node.dataset.code));
});

const priorTab = showTab;
showTab = (name) => { priorTab(name); if (name === "laws") paintLaws(); };
window.lawNote = lawNote;
window.lawText = lawText;
window.lawMarkToday = () => { try { localStorage.setItem("parlay-law-day", lawDay()); } catch (error) {} };
document.getElementById("banner-x").addEventListener("click", () => {
  window.lawShut = window.memberState || "";
  document.getElementById("banner").hidden = true;
  document.getElementById("banner-x").hidden = true;
});
function mountUsMap(node, ready) {
  if (!node) return;
  const draw = (text) => {
    node.innerHTML = text;
    node.querySelectorAll("path, circle").forEach((shape) => {
      const code = (shape.getAttribute("class") || "").toLowerCase().split(/\s+/).find((bit) => STATE_LAW[bit.toUpperCase()] && !bit.includes("-"));
      if (!code) return;
      shape.dataset.code = code;
    });
    if (ready) ready();
  };
  if (lawsMap) { draw(lawsMap); return; }
  fetch("/us-map.svg").then((response) => response.text()).then((text) => { lawsMap = text; draw(text); }).catch(() => { node.textContent = "The map did not load."; });
}

window.mountUsMap = mountUsMap;
window.paintLaws = paintLaws;
window.blockCollege = blockCollege;
window.applyMember = applyMember;
window.fillStateSelect = fillStateSelect; window.paintStatePick = paintStatePick;
window.booksHere = booksHere;
window.bookRoster = () => BOOKS.slice();
window.bookLink = bookLink;
window.fillBookSelect = fillBookSelect;
window.fillBookChecks = fillBookChecks;
window.bookChecks = bookChecks;
window.usesBook = usesBook;
window.stateName = stateName;
fillStateSelect(document.getElementById("member-state"));
fillBookChecks(document.getElementById("call-book"));
