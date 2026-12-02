/** Players and Parlays: show bets whose style is still up and hits 60% or 70%. Biggest dollar edge first. */

let recHitFloor = (() => {
  try {
    const n = Math.round(Number(localStorage.getItem("rec-hit")));
    if (n === 60 || n === 70) return n;
  } catch (error) {}
  return 0;
})();

function recStyleRead(pick) {
  if (!pick || typeof edgeStyleMatch !== "function") return null;
  const book = edgeStyleMatch(pick);
  if (!book || !book.all || !(book.all.n > 0) || !(book.all.cash > 0)) return null;
  return { cash: book.all.cash, hit: book.all.won / book.all.n, n: book.all.n, name: book.name };
}

function recStylePct(item) {
  if (item && Array.isArray(item.legs)) {
    const rates = item.legs.map((leg) => recStylePct(leg && leg.pick));
    if (!rates.length || rates.some((n) => n == null)) return null;
    return Math.min(...rates);
  }
  const read = recStyleRead(item);
  return read ? Math.round(read.hit * 100) : null;
}

function recStyleBand(item) {
  if (item && Array.isArray(item.legs)) {
    const bands = item.legs.map((leg) => recStyleBand(leg && leg.pick));
    if (!bands.length || bands.some((n) => !n)) return 0;
    return Math.min(...bands);
  }
  const read = recStyleRead(item);
  if (!read) return 0;
  const pct = Math.round(read.hit * 100);
  if (pct >= 70) return 70;
  if (pct >= 60) return 60;
  return 0;
}

function recHitSort(a, b) {
  const metal = (typeof recTicketRank === "function" ? recTicketRank(a) : 3) - (typeof recTicketRank === "function" ? recTicketRank(b) : 3);
  if (metal) return metal;
  const floor = recHitFloor || 0;
  const fa = recStyleBand(a) >= floor ? 1 : 0;
  const fb = recStyleBand(b) >= floor ? 1 : 0;
  if (fb !== fa) return fb - fa;
  const ra = recStyleRead(a);
  const rb = recStyleRead(b);
  const cash = ((rb && rb.cash) || -1) - ((ra && ra.cash) || -1);
  if (cash) return cash;
  return ((rb && rb.hit) || 0) - ((ra && ra.hit) || 0);
}

function recHitSay() {
  if (recHitFloor >= 70) return "Nothing on the board hits 70% and is still up.";
  if (recHitFloor >= 60) return "Nothing on the board hits 60% and is still up.";
  return "";
}

function recHitMark() {
  const floor = recHitFloor || 0;
  document.querySelectorAll(".find-start, #desk-games").forEach((box) => {
    if (floor) box.dataset.recHit = String(floor);
    else delete box.dataset.recHit;
  });
  document.querySelectorAll(".rec-hit button").forEach((btn) => {
    btn.classList.toggle("on", Number(btn.dataset.hit) === floor);
  });
  document.querySelectorAll("button.rec-dial-next").forEach((node) => {
    if (floor) node.hidden = true;
  });
  document.querySelectorAll(".find-start-recs .rec-dial-empty").forEach((node) => {
    if (!floor) return;
    const host = node.closest(".find-start, #desk-games");
    if (!host || host.hidden) return;
    const cards = [...host.querySelectorAll("button.desk-rec")].filter((card) => (Number(card.dataset.styleHit) || 0) >= floor);
    const show = !cards.length;
    node.hidden = !show;
    if (show) node.textContent = recHitSay();
  });
}

function recHitSet(next) {
  recHitFloor = next === 70 ? 70 : next === 60 ? 60 : 0;
  window.recHitFloor = recHitFloor;
  try { localStorage.setItem("rec-hit", String(recHitFloor)); } catch (error) {}
  if (typeof startShow === "function") startShow();
  else recHitMark();
}

function recHitBar() {
  const row = document.createElement("div");
  row.className = "rec-hit";
  row.append(Object.assign(document.createElement("i"), { textContent: "Hit rate" }));
  [[0, "All"], [60, "60% and up"], [70, "70% and up"]].forEach(([n, label]) => {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.hit = String(n);
    button.textContent = label;
    if (recHitFloor === n) button.className = "on";
    button.addEventListener("click", () => recHitSet(n));
    row.append(button);
  });
  return row;
}

window.recHitFloor = recHitFloor;
window.recStyleRead = recStyleRead;
window.recStylePct = recStylePct;
window.recStyleBand = recStyleBand;
window.recHitSort = recHitSort;
window.recHitBar = recHitBar;
window.recHitMark = recHitMark;
window.recHitSet = recHitSet;
window.recHitSay = recHitSay;
