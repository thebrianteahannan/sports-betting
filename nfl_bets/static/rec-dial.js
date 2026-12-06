/** Recommended dial: candidates on the left, recommended bets on the right.
 * Same drag pattern as Live Less↔More: step any, pointer capture, no rebuild while the thumb moves. */

const REC_DIAL_MAX = 5;
const REC_DIAL_DEFAULT = 2;
const REC_TICKET = [
  { name: "golden", min: -120, max: 120, rate: 0.6 },
  { name: "silver", min: -150, max: 150, rate: 0.55 },
  { name: "bronze", min: -200, max: 200, rate: 0.5 },
];

let recDial = (() => {
  try {
    const raw = localStorage.getItem("rec-dial");
    const stops = localStorage.getItem("rec-dial-stops");
    const saved = raw != null && raw !== "";
    let n = saved ? Math.round(Number(raw)) : REC_DIAL_DEFAULT;
    if (saved && stops !== "5" && stops !== "6") {
      if (stops !== "4") n = n <= 0 ? 0 : n === 1 ? 2 : 3;
      n = n <= 0 ? 0 : n === 1 ? 2 : 3;
      localStorage.setItem("rec-dial", String(n));
    }
    if (stops !== "6") localStorage.setItem("rec-dial-stops", "6");
    if (n >= 0 && n <= REC_DIAL_MAX) return n;
  } catch (error) {}
  return REC_DIAL_DEFAULT;
})();

let recDialDrag = false;
let recDialArrived = false;
let recDialHeld = false;

function recDialEdge(pick) {
  if (!pick || typeof edgeGap !== "function") return null;
  const row = edgeGap(pick.hits, pick.n, pick.need, pick.odds);
  if (!row) return null;
  const moved = typeof matchupUse === "function" ? matchupUse(row.pulled, pick.matchupShift) : null;
  const used = moved ? moved.used : row.pulled;
  return Math.round((used - row.price) * 1000) / 10;
}

function recDialRank(pick) {
  if (!pick) return 5;
  if (pick.golden || pick.silver || pick.bronze) return 0;
  const edge = recDialEdge(pick);
  if (edge == null) return 5;
  if (edge >= 10) return 1;
  if (edge >= 5) return 2;
  if (edge >= 0) return 3;
  if (edge >= -5) return 4;
  return 5;
}

function recTicketRank(pick) {
  if (pick && pick.golden) return 0;
  if (pick && pick.silver) return 1;
  if (pick && pick.bronze) return 2;
  return 3;
}

function recDialSort(a, b) {
  const metal = recTicketRank(a) - recTicketRank(b);
  if (metal) return metal;
  const ea = recDialEdge(a);
  const eb = recDialEdge(b);
  return (eb == null ? -999 : eb) - (ea == null ? -999 : ea);
}

function recDialRankList(counts) {
  const ranks = counts && counts.ranks;
  if (!Array.isArray(ranks)) return [0, 0, 0, 0, 0, 0];
  return [0, 1, 2, 3, 4, 5].map((i) => Math.max(0, Number(ranks[i]) || 0));
}

function recDialBest(counts) {
  const at = recDialRankList(counts).findIndex((n) => n > 0);
  return at < 0 ? null : at;
}

function recDialVisit() {
  recDialArrived = false;
  recDialHeld = false;
}

function recDialArrive(counts) {
  if (recDialHeld || recDialDrag) return;
  const best = recDialBest(counts);
  if (best == null) return;
  const showing = recDialShowingOf(recDial, recDialRankList(counts));
  recDialArrived = true;
  if (showing > 0 || best === recDial) return;
  recDialApply(best);
}

function recDialSeat(counts) {
  if (recDialDrag) return recDial;
  const best = recDialBest(counts);
  if (best == null) return recDial;
  recDialArrived = true;
  if (best !== recDial) recDialApply(best);
  return recDial;
}

function recDialInBand(odds) {
  const o = Number(odds);
  return Number.isFinite(o) && o >= -250 && o <= 100;
}

function recDialTone(level) {
  return ["golden", "edge", "edge", "hot", "hot", "history"][Math.max(0, Math.min(REC_DIAL_MAX, Math.round(Number(level) || 0)))] || "golden";
}

function recDialSay(level, showing) {
  const n = Number(showing);
  const count = Number.isFinite(n) ? ` · ${Math.max(0, Math.round(n))}` : "";
  if (level <= 0) return `Parlay's Picks${count}`;
  return `Candidates${count}`;
}

function recDialShowingOf(level, ranks) {
  const at = Math.max(0, Math.min(REC_DIAL_MAX, Math.round(Number(level) || 0)));
  const rows = Array.isArray(ranks) ? ranks : [];
  let sum = 0;
  for (let i = 0; i <= at && i < rows.length; i += 1) sum += Number(rows[i]) || 0;
  return sum;
}

function recDialSave(level) {
  recDial = Math.max(0, Math.min(REC_DIAL_MAX, Math.round(Number(level) || 0)));
  window.recDial = recDial;
  try { localStorage.setItem("rec-dial", String(recDial)); } catch (error) {}
  return recDial;
}

function recDialClose(pick) {
  if (!pick || pick.golden || pick.silver || pick.bronze) return false;
  const rate = recDialRate(pick);
  const odds = Number(pick.odds);
  if (rate == null || !Number.isFinite(odds)) return false;
  return REC_TICKET.some((bar) => {
    const priceOff = recDialFit(odds, bar.min, bar.max);
    const short = bar.rate - rate;
    if (short <= 0 && priceOff > 0 && priceOff <= 40) return true;
    return priceOff === 0 && short > 0 && short <= 0.08;
  });
}

function recDialStyle(pick) {
  return !!(pick && typeof edgeStyleMatch === "function" && edgeStyleMatch(pick));
}

function recDialHot(pick) {
  const edge = recDialEdge(pick);
  return edge != null && edge >= 10;
}

function recDialOk(pick) {
  return !!pick && recDialRank(pick) <= recDial;
}

function recDialPrice(odds) {
  const n = Number(odds);
  if (!Number.isFinite(n) || !n) return "";
  return n > 0 ? `+${n}` : `−${Math.abs(n)}`;
}

function recDialRate(pick) {
  const hits = Number(pick && pick.hits);
  const n = Number(pick && pick.n);
  if (!(n >= 5) || !Number.isFinite(hits)) return null;
  return hits / n;
}

function recDialFit(odds, min, max) {
  const o = Number(odds);
  if (!Number.isFinite(o)) return Infinity;
  if (o < min) return min - o;
  if (o > max) return o - max;
  return 0;
}

function recDialDay(pick) {
  const at = Date.parse(pick && pick.kickoff);
  if (!Number.isFinite(at)) return "";
  return new Date(at - 6 * 3600000).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
}

function recDialWhen(pick) {
  const at = Date.parse(pick && pick.kickoff);
  if (!Number.isFinite(at)) return "";
  return new Date(at).toLocaleDateString("en-US", { weekday: "short", timeZone: "America/New_York" });
}

let recDialPicks = [];

function recDialWhy(kind) {
  const bar = kind === "bronze" ? REC_TICKET[2] : kind === "silver" ? REC_TICKET[1] : REC_TICKET[0];
  const rows = (recDialPicks || []).filter((pick) => pick && pick.label && recDialRate(pick) != null);
  const days = rows.map(recDialDay).filter(Boolean).sort();
  const slate = days[0] || "";
  const here = slate ? rows.filter((pick) => recDialDay(pick) === slate) : rows;
  const hot = here.filter((pick) => recDialRate(pick) >= bar.rate).sort((a, b) => recDialFit(a.odds, bar.min, bar.max) - recDialFit(b.odds, bar.min, bar.max) || recDialRate(b) - recDialRate(a));
  const inside = here.filter((pick) => recDialFit(pick.odds, bar.min, bar.max) === 0).sort((a, b) => recDialRate(b) - recDialRate(a));
  const later = rows.filter((pick) => recDialFit(pick.odds, bar.min, bar.max) === 0 && recDialRate(pick) >= bar.rate && (!slate || recDialDay(pick) !== slate));
  let lead = "No pick on the next slate has 5 games on the record.";
  if (hot[0] && recDialFit(hot[0].odds, bar.min, bar.max) > 0) lead = `${hot[0].label} has hit in ${hot[0].hits} of ${hot[0].n}. The price is ${recDialPrice(hot[0].odds)}.`;
  else if (inside[0]) lead = `${inside[0].label} is ${recDialPrice(inside[0].odds)} and has hit ${Math.round(recDialRate(inside[0]) * 100)}%.`;
  const rule = kind === "bronze"
    ? "A Bronze Ticket is −200 to +200, and it has to have hit 50% or more."
    : kind === "silver"
      ? "A Silver Ticket is −150 to +150, and it has to have hit 55% or more."
      : "A Golden Ticket is −120 to +120, and it has to have hit 60% or more.";
  const next = later[0];
  const after = next ? ` ${next.label} is ${recDialPrice(next.odds)} and has hit in ${next.hits} of ${next.n}${recDialWhen(next) ? ` on ${recDialWhen(next)}` : ""}.` : "";
  return `${lead} ${rule}${after}`;
}

function recDialEmptySay() {
  if (recDial <= 0) return "There is no ticket right now.";
  return "There are no recommended bets right now.";
}

function recDialEmptyText(node) {
  const box = node && node.closest(".rec-parlay");
  const n = Number(box && box.dataset.legs);
  if (!box) return recDialEmptySay();
  if (!n) return recDial <= 0 ? "There is no parlay ticket right now." : "There are no parlays on this list right now.";
  const word = `${n}-leg`;
  if (recDial <= 0) return `There is no ${word} ticket parlay right now.`;
  return `There are no ${word} recommended parlays right now.`;
}

function recDialCardOn(card) {
  if (!card) return false;
  const box = card.closest(".rec-parlay");
  if (!box) return true;
  const legs = box.dataset.legs;
  if (legs && legs !== "0" && card.dataset.legs !== legs) return false;
  if (box.dataset.teams !== "1" && card.dataset.team === "1") return false;
  return true;
}

function recDialMark(card, pick) {
  if (!card || !pick) return card;
  card.dataset.recRank = String(recDialRank(pick));
  if (recDialHot(pick)) card.dataset.recHot = "1";
  else delete card.dataset.recHot;
  if (pick.golden) card.dataset.recGolden = "1";
  else delete card.dataset.recGolden;
  if (pick.silver) card.dataset.recSilver = "1";
  else delete card.dataset.recSilver;
  if (pick.golden || pick.silver || pick.bronze) card.dataset.recMetal = "1";
  else delete card.dataset.recMetal;
  if (recDialClose(pick)) card.dataset.recClose = "1";
  else delete card.dataset.recClose;
  if (recDialStyle(pick)) card.dataset.recStyle = "1";
  else delete card.dataset.recStyle;
  const band = typeof recStyleBand === "function" ? recStyleBand(pick) : 0;
  if (band) card.dataset.styleHit = String(band);
  else delete card.dataset.styleHit;
  return card;
}

function recDialHosts() {
  return [...document.querySelectorAll(".find-start, #desk-games")].filter((box) => !box.hidden);
}

function recDialSyncInputs(level, quiet) {
  const showing = recDialShowingPaint(level);
  const say = recDialSay(level, showing);
  document.querySelectorAll("input.rec-dial-range").forEach((box) => {
    if (!(quiet || recDialDrag)) box.value = String(level);
    box.setAttribute("aria-valuenow", String(level));
    box.setAttribute("aria-valuetext", say);
    box.title = say;
  });
}

function recDialShowingPaint(level) {
  const at = level == null ? recDial : Math.max(0, Math.min(REC_DIAL_MAX, Math.round(Number(level) || 0)));
  let showing = 0;
  document.querySelectorAll(".rec-dial").forEach((bar) => {
    const ranks = String(bar.dataset.ranks || "").split(",").map((n) => Number(n) || 0);
    showing = recDialShowingOf(at, ranks);
    const now = bar.querySelector(".rec-dial-now");
    if (now) now.textContent = String(showing);
    const parlayTab = document.querySelector(".rec-parlay-list") && document.querySelector('[data-start="parlays"] .desk-tab-n');
    if (parlayTab) parlayTab.textContent = String(showing);
    bar.dataset.showing = String(showing);
    bar.dataset.level = String(at);
    bar.dataset.tone = recDialTone(at);
  });
  return showing;
}

function recDialApply(next, opts) {
  const quiet = !!(opts && opts.quiet);
  const level = Math.max(0, Math.min(REC_DIAL_MAX, Math.round(Number(next) || 0)));
  if (quiet && recDialDrag) {
    recDial = level;
    window.recDial = recDial;
    recDialHosts().forEach((box) => { box.dataset.recDial = String(recDial); });
    const showing = recDialShowingPaint(recDial);
    document.querySelectorAll(".rec-dial-empty").forEach((node) => {
      const show = !(showing > 0);
      if (node.hidden === !show) return;
      node.hidden = !show;
      if (show) node.textContent = recDialEmptyText(node);
    });
    return;
  }
  recDialSave(level);
  recDialHosts().forEach((box) => { box.dataset.recDial = String(recDial); });
  recDialSyncInputs(recDial, quiet);
  const showing = recDialShowingPaint(recDial);
  document.querySelectorAll(".rec-dial-empty").forEach((node) => {
    const host = node.closest(".find-start, #desk-games");
    if (host && host.hidden) return;
    const show = !(showing > 0);
    if (node.hidden === !show && !show) return;
    node.hidden = !show;
    if (show) node.textContent = recDialEmptyText(node);
  });
  document.querySelectorAll(".find-start-recs").forEach((wrap) => {
    if (typeof wrap._recMoreSync === "function") wrap._recMoreSync();
  });
  document.querySelectorAll("button.rec-dial-next").forEach((node) => {
    node.hidden = recDial >= REC_DIAL_MAX - 1;
    node.textContent = recDialNextSay(recDial);
  });
  recDialCharts();
  if (typeof recHitMark === "function") recHitMark();
  if (!quiet && typeof opts?.onCommit === "function") opts.onCommit(recDial);
}

function recDialCharts() {
  if (recDialDrag) return;
  recDialHosts().forEach((host) => host.querySelectorAll(".desk-rec").forEach((card) => {
    const input = card.querySelector(".desk-rec-range");
    const last = input && Number(input.value) >= Number(input.max);
    const show = !!last;
    const mine = card.querySelector(":scope > .manage-price-chart.price-chart-dial");
    if (!show) {
      if (mine) mine.remove();
      return;
    }
    if (card.querySelector(":scope > .manage-price-chart")) return;
    if (typeof priceMoveInline !== "function") return;
    priceMoveInline(card);
    const box = card.querySelector(":scope > .manage-price-chart");
    if (box) box.classList.add("price-chart-dial");
  }));
}

function recDialNextSay() {
  return "Show more";
}

function recDialNext() {
  const go = document.createElement("button");
  go.type = "button";
  go.className = "rec-dial-next";
  go.textContent = recDialNextSay(recDial);
  go.hidden = recDial >= REC_DIAL_MAX - 1;
  go.addEventListener("click", () => {
    if (recDial >= REC_DIAL_MAX - 1) return;
    recDialArrived = true;
    recDialApply(recDial + 1);
  });
  return go;
}

function recDialEmptyNote() {
  const line = document.createElement("p");
  line.className = "desk-games-note rec-dial-empty";
  line.hidden = true;
  return line;
}

function recDialCountOf(picks) {
  const rows = picks || [];
  recDialPicks = rows;
  const ranks = [0, 0, 0, 0, 0, 0];
  let golden = 0;
  rows.forEach((pick) => {
    if (!pick) return;
    ranks[recDialRank(pick)] += 1;
    if (pick.golden) golden += 1;
  });
  return { golden, ranks, all: ranks.reduce((sum, n) => sum + n, 0) };
}

function recDialCountPaint(counts) {
  const ranks = recDialRankList(counts);
  const tickets = ranks[0] || 0;
  const rest = ranks.reduce((sum, n) => sum + n, 0) - tickets;
  document.querySelectorAll(".rec-dial").forEach((bar) => {
    const less = bar.querySelector(".rec-dial-less .rec-dial-n");
    const more = bar.querySelector(".rec-dial-more .rec-dial-n");
    if (less) less.textContent = String(rest);
    if (more) more.textContent = String(tickets);
    bar.dataset.ranks = ranks.join(",");
    bar.dataset.all = String(tickets + rest);
  });
  recDialShowingPaint(recDial);
  document.querySelectorAll(".rec-dial-empty").forEach((node) => {
    if (node.hidden) return;
    node.textContent = recDialEmptyText(node);
  });
  recDialArrive(counts);
}

function recDialBar(onCommit) {
  const bar = document.createElement("label");
  bar.className = "rec-dial";
  const less = document.createElement("span");
  less.className = "rec-dial-less";
  less.innerHTML = `Candidates <i class="rec-dial-n">0</i>`;
  const more = document.createElement("span");
  more.className = "rec-dial-more";
  more.innerHTML = `Parlay's Picks <i class="rec-dial-n">0</i>`;
  const slide = document.createElement("span");
  slide.className = "rec-dial-slide";
  const input = document.createElement("input");
  input.type = "range";
  input.className = "rec-dial-range";
  input.min = "0";
  input.max = String(REC_DIAL_MAX);
  input.step = "any";
  input.value = String(recDial);
  input.setAttribute("aria-valuemin", "0");
  input.setAttribute("aria-valuemax", String(REC_DIAL_MAX));
  input.setAttribute("aria-valuenow", String(recDial));
  input.setAttribute("aria-valuetext", recDialSay(recDial));
  input.setAttribute("aria-label", "Candidates on the left, Parlay's Picks on the right");
  input.title = recDialSay(recDial);
  const now = document.createElement("i");
  now.className = "rec-dial-now";
  now.textContent = "0";
  now.setAttribute("aria-hidden", "true");
  const end = () => {
    recDialArrived = true;
    recDialDrag = false;
    const snapped = Math.max(0, Math.min(REC_DIAL_MAX, Math.round(Number(input.value) || 0)));
    input.value = String(snapped);
    recDialApply(snapped, { onCommit });
  };
  input.addEventListener("pointerdown", () => {
    recDialArrived = true;
    recDialHeld = true;
    recDialDrag = true;
  });
  input.addEventListener("pointerup", end);
  input.addEventListener("pointercancel", end);
  input.addEventListener("input", () => {
    recDialDrag = true;
    const level = Math.max(0, Math.min(REC_DIAL_MAX, Math.round(Number(input.value) || 0)));
    recDialApply(level, { quiet: true });
  });
  input.addEventListener("change", end);
  slide.append(input, now);
  bar.append(less, slide, more);
  if (typeof rowSlide === "function") rowSlide(input);
  const wrap = document.createElement("div");
  wrap.className = "rec-dial-wrap";
  wrap.append(bar);
  if (typeof recHitBar === "function") wrap.append(recHitBar());
  return wrap;
}

window.recDial = recDial;
window.recDialOk = recDialOk;
window.recDialHot = recDialHot;
window.recDialBar = recDialBar;
window.recDialApply = recDialApply;
window.recDialEmptySay = recDialEmptySay;
window.recDialEmptyNote = recDialEmptyNote;
window.recDialNext = recDialNext;
window.recDialInBand = recDialInBand;
window.recDialMark = recDialMark;
window.recDialSave = recDialSave;
window.recDialSay = recDialSay;
window.recDialCountOf = recDialCountOf;
window.recDialCountPaint = recDialCountPaint;
window.recDialCharts = recDialCharts;
window.recDialVisit = recDialVisit;
window.recDialArrive = recDialArrive;
window.recDialSeat = recDialSeat;
window.recDialShowingOf = recDialShowingOf;
window.recDialShowingPaint = recDialShowingPaint;
