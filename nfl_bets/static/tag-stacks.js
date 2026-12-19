/** Profit for a stack of tags, last 3 days and the whole record. A $5 bet on every settled recommendation in the stack. */

function tagStackDay(when) {
  return new Date(new Date(when).getTime() - 6 * 3600000).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
}

function tagStackCut() {
  const today = tagStackDay(Date.now()).split("-").map(Number);
  const at = new Date(Date.UTC(today[0], today[1] - 1, today[2]));
  at.setUTCDate(at.getUTCDate() - 2);
  return at.toISOString().slice(0, 10);
}

function tagStackCash(odds, result) {
  const o = Number(odds);
  if (result === "won") return 5 * (o > 0 ? o / 100 : 100 / -o);
  if (result === "lost") return -5;
  return 0;
}

function tagStackBag() {
  return { n: 0, won: 0, cash: 0, need: 0 };
}

function tagStackAdd(bag, cash, won, need) {
  bag.n += 1;
  if (won) bag.won += 1;
  bag.cash = Math.round((bag.cash + cash) * 100) / 100;
  if (need) bag.need = Math.round(((bag.need || 0) + need) * 1000) / 1000;
}

function tagStackNeed(odds) {
  const price = Number(odds);
  if (!Number.isFinite(price) || !price) return 0;
  return price < 0 ? Math.abs(price) / (Math.abs(price) + 100) : 100 / (price + 100);
}

const TAG_ORDER = ["Safe", "Balanced", "EV", "Good bet", "Math", "Script", "Steady role", "Thin role", "Cushion", "Game flow", "Weather", "Pace", "Usage"];
const TAG_ENOUGH = 8;
const TAG_LEAGUE = new Set(["Script", "Steady role", "Thin role", "Cushion", "Game flow", "Weather", "Pace", "Usage"]);
const TAG_SAY = {
  Safe: "The price is −150 or shorter. Picked to hit, and judged by how often it wins.",
  Balanced: "The price runs from −149 to +100. Near even money, judged by the wins and the dollars.",
  EV: "The price is longer than +100. Picked for the price, and judged by the dollars over many bets.",
  "Good bet": "The record clears the price. A short record, an edge that looks too big, or a long price keeps it off the recommended list.",
  Math: "His record beats the price.",
  Script: { NBA: "The game script points to it. Paint, threes, free throws, and extra possessions.", NFL: "The defense allows more of that stat than usual. Passing yards, rushing yards, or that position's receiving yards.", NHL: "The other team allows more of that stat than usual. Shots on goal, goals, or points." },
  "Steady role": { NBA: "He starts, or he plays 28 minutes off the bench. His minutes look locked in.", NFL: "He has the job and the touches have held. The quarterback starts, the back is around 12 carries, or the receiver is around 6 targets." },
  "Thin role": { NBA: "He comes off the bench and plays under 24 minutes. The line can be right and the coach can still sit him.", NFL: "The touches are easy to take away. A back under about 8 carries, the second back in a split, or a receiver under about 4 targets." },
  Cushion: { NBA: "His average clears the line by 2 and by 15 percent, with a price between −220 and +120. A quiet night can still cash.", NFL: "His average clears the line by 15 percent. Yards need about 10 yards of room. Catches need about 1. Passing touchdowns do not get this." },
  "Game flow": { NFL: "The favorite is laying 6.5 or more, so his team leans on the run and the other team throws to catch up." },
  Weather: { NFL: "It is outdoors, with wind around 15 mph, freezing cold, or a real chance of rain or snow. That backs the run." },
  Pace: { NFL: "Both offenses run a lot of plays, so a yardage over has more snaps." },
  Usage: { NFL: "A starter is out, and his throws, targets, or carries are the ones this player can take." },
};

function tagStackSport(pick) {
  const sport = String((pick && (pick.sport || pick.league)) || "").toUpperCase();
  return sport === "NBA" || sport === "NFL" || sport === "NHL" ? sport : "";
}

function tagStackBit(label, sport) {
  if (!TAG_LEAGUE.has(label) || !sport) return label;
  return `${label} - ${sport}`;
}

function tagStackRead(bit) {
  const hit = String(bit || "").match(/^(.*) - (NBA|NFL|NHL)$/);
  return hit ? { label: hit[1], league: hit[2] } : { label: bit, league: "" };
}

function tagStackLine(bit) {
  const { label, league } = tagStackRead(bit);
  const row = TAG_SAY[label];
  if (!row) return "";
  if (typeof row === "string") return row;
  return row[league] || "";
}

function tagStackNote(name, escHtml) {
  const parts = String(name || "").split(" · ").filter((bit) => tagStackLine(bit));
  if (parts.length === 1) return escHtml(tagStackLine(parts[0]));
  return parts.map((bit) => `<span><b>${escHtml(tagStackRead(bit).label)}.</b> ${escHtml(tagStackLine(bit))}</span>`).join("");
}

function tagStackTags(pick) {
  const sport = tagStackSport(pick);
  const tags = [];
  if (pick.tier === "good") tags.push("Good bet");
  else if (pick.kind === "safe") tags.push("Safe");
  else if (pick.kind === "balanced") tags.push("Balanced");
  else if (pick.kind === "payout") tags.push("EV");
  if (pick.basis === "math" || pick.basis === "both") tags.push("Math");
  if (pick.basis === "script" || pick.basis === "both") tags.push(tagStackBit("Script", sport));
  if (pick.role === "solid") tags.push(tagStackBit("Steady role", sport));
  if (pick.role === "thin") tags.push(tagStackBit("Thin role", sport));
  if (pick.cushion === true) tags.push(tagStackBit("Cushion", sport));
  if (pick.flow) tags.push(tagStackBit("Game flow", sport));
  if (pick.weather) tags.push(tagStackBit("Weather", sport));
  if (pick.pace) tags.push(tagStackBit("Pace", sport));
  if (pick.usage) tags.push(tagStackBit("Usage", sport));
  return tags;
}

function tagStackWalk(history, onPick) {
  const cut = tagStackCut();
  (history || []).forEach((row) => {
    const day = tagStackDay(row && row.kickoff);
    (row && row.picks || []).forEach((pick) => {
      if (!pick || (pick.result !== "won" && pick.result !== "lost")) return;
      onPick({ ...pick, sport: pick.sport || row.sport || "" }, day >= cut, tagStackCash(pick.odds, pick.result), pick.result === "won", tagStackNeed(pick.odds));
    });
  });
  return cut;
}

function tagStackRecent(history) {
  const names = { safe: "Safe", balanced: "Balanced", payout: "EV" };
  const out = { "All time": tagStackBag(), Safe: tagStackBag(), Balanced: tagStackBag(), EV: tagStackBag(), "Good bet": tagStackBag() };
  (history || []).forEach((row) => {
    const recent = tagStackDay(row && row.kickoff) >= tagStackCut();
    (row && row.picks || []).forEach((pick) => {
      if (!pick || (pick.result !== "won" && pick.result !== "lost") || !recent) return;
      const cash = tagStackCash(pick.odds, pick.result);
      const won = pick.result === "won";
      if (pick.tier === "good") { tagStackAdd(out["Good bet"], cash, won); return; }
      tagStackAdd(out["All time"], cash, won);
      const name = names[pick.kind];
      if (name) tagStackAdd(out[name], cash, won);
    });
  });
  return out;
}

function tagStackRows(history) {
  const bags = new Map();
    tagStackWalk(history, (pick, recent, cash, won, need) => {
    const tags = tagStackTags(pick);
    if (!tags.length) return;
    for (let mask = 1; mask < (1 << tags.length); mask += 1) {
      const stack = tags.filter((_, i) => mask & (1 << i));
      const key = stack.join(" · ");
      const bag = bags.get(key) || { name: key, tags: stack, all: tagStackBag(), recent: tagStackBag() };
      tagStackAdd(bag.all, cash, won, need);
      if (recent) tagStackAdd(bag.recent, cash, won, need);
      bags.set(key, bag);
    }
  });
  const rows = [...bags.values()].filter((row) => row.all.n > 0);
  const up = (row) => row.all.n && row.all.cash > 0.004 && row.all.won / row.all.n > (row.all.need || 0) / row.all.n;
  rows.sort((a, b) => (up(b) - up(a)) || (b.all.cash - a.all.cash) || (b.all.n - a.all.n));
  return rows;
}

let tagStackPay = null;
let tagStackPayMiss = false;

function tagStackPayReady() {
  return tagStackPay != null || tagStackPayMiss;
}

function tagStackBooks(history) {
  const books = new Map();
  const groups = new Map();
  (history || []).forEach((row) => {
    const sport = String((row && row.sport) || "").toUpperCase();
    if (!sport) return;
    if (!groups.has(sport)) groups.set(sport, []);
    groups.get(sport).push(row);
  });
  groups.forEach((rows, sport) => {
    const up = new Set();
    const byName = new Map();
    tagStackRows(rows).forEach((row) => {
      if (!row.all.n) return;
      byName.set(row.name, row);
      if (row.all.cash > 0.004) up.add(row.name);
    });
    books.set(sport, { up, byName });
  });
  return books;
}

function tagStackPayFill(history) {
  tagStackPay = tagStackBooks(history);
  tagStackPayMiss = false;
  return tagStackPay;
}

function tagStackPayLoad() {
  if (tagStackPay) return Promise.resolve(tagStackPay);
  if (tagStackPayLoad.wait) return tagStackPayLoad.wait;
  tagStackPayLoad.wait = fetch("/api/live?all=1&list=1", { credentials: "same-origin" })
    .then((res) => (res.ok ? res.json() : Promise.reject(new Error("tags"))))
    .then((data) => {
      tagStackPayLoad.wait = null;
      const history = (data && data.tally && data.tally.history) || [];
      const up = tagStackPayFill(history);
      if (typeof edgeStyleFill === "function") edgeStyleFill(history);
      if (typeof startPaint === "function" && document.querySelector("#desk-glass-in .find-start")) startPaint(1);
      return up;
    })
    .catch(() => { tagStackPayLoad.wait = null; tagStackPayMiss = true; if (typeof startPaint === "function" && document.querySelector("#desk-glass-in .find-start")) startPaint(1); return null; });
  return tagStackPayLoad.wait;
}

function tagStackName(pick) {
  return tagStackTags(pick).join(" · ");
}

function tagStackBook(pick) {
  if (!tagStackPay || !pick) return null;
  const sport = tagStackSport(pick);
  return sport ? tagStackPay.get(sport) || null : null;
}

function tagStackOf(pick) {
  const book = tagStackBook(pick);
  const name = pick ? tagStackName(pick) : "";
  return book && name ? book.byName.get(name) || null : null;
}

function tagStackPays(pick) {
  if (tagStackPayMiss || !tagStackPay || !pick) return !tagStackPay;
  const name = tagStackName(pick);
  if (!name) return false;
  const book = tagStackBook(pick);
  return !!(book && book.up.has(name));
}

function tagStackSay(pick) {
  const row = tagStackOf(pick);
  if (!row || !row.all || row.all.n < TAG_ENOUGH) return null;
  const sport = tagStackSport(pick);
  const cash = row.all.cash;
  const tone = cash > 0.004 ? "up" : cash < -0.004 ? "down" : "flat";
  const money = typeof startMoney === "function" ? startMoney(cash) : `${cash < 0 ? "-" : cash > 0 ? "+" : ""}$${Math.abs(cash).toFixed(2)}`;
  const bets = `${row.all.n} bet${row.all.n === 1 ? "" : "s"}`;
  const where = sport && !row.name.endsWith(` - ${sport}`) ? ` in the ${sport}` : "";
  const hit = Math.round((100 * row.all.won) / row.all.n);
  const need = row.all.need ? Math.round((100 * row.all.need) / row.all.n) : null;
  const rate = need == null ? `They hit ${hit}%.` : `They hit ${hit}%. The price needs ${need}%.`;
  return { name: row.name, cash, tone, text: `${row.name}${where} is ${money} all time on ${bets}, $5 on each. ${rate}` };
}

function recordListHtml(title, rows) {
  if (!rows || !rows.length) return "";
  const escHtml = (text) => (typeof esc === "function" ? esc(text) : String(text == null ? "" : text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])));
  const items = rows.map((row) => {
    const tone = row.tone === "down" || row.tone === "flat" ? row.tone : "up";
    const rowHtml = `<b>${escHtml(row.name)}</b><span class="${tone}"><b>${escHtml(row.money)}</b> <i>${escHtml(row.line)}</i></span>`;
    return `<li class="${tone}"><details><summary>${rowHtml}</summary>${row.note ? `<p class="tag-stack-say">${row.note}</p>` : ""}${row.more || ""}</details></li>`;
  }).join("");
  return `<section class="tag-stacks edge-styles"><h3>${escHtml(title)}</h3><ul>${items}</ul></section>`;
}

function tagStackHtml(history, min) {
  const need = Number(min) || 0;
  const rows = tagStackRows(history).filter((row) => !need || row.all.n >= need);
  if (!rows.length || typeof recordListHtml !== "function") return "";
  const escHtml = (text) => (typeof esc === "function" ? esc(text) : String(text == null ? "" : text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])));
  const money = (n) => (typeof startMoney === "function" ? startMoney(n) : (n < 0 ? "-" : "+") + "$" + Math.abs(n).toFixed(2));
  return recordListHtml("Tags", rows.map((row) => {
    const hit = row.all.n ? Math.round((100 * row.all.won) / row.all.n) : 0;
    const price = row.all.n && row.all.need ? Math.round((100 * row.all.need) / row.all.n) : null;
    const bets = `${row.all.n} bet${row.all.n === 1 ? "" : "s"}`;
    const ahead = row.all.n && row.all.cash > 0.004 && row.all.won / row.all.n > (row.all.need || 0) / row.all.n;
    const tone = ahead ? "up" : row.all.cash < -0.004 ? "down" : "flat";
    return { name: row.name, money: money(row.all.cash), line: `${bets}, $5 on each · hit ${hit}%${price == null ? "" : ` · the price needs ${price}%`}`, tone, note: tagStackNote(row.name, escHtml) };
  }));
}

function strategyBetsMore(list) {
  [...list.querySelectorAll(":scope > li[hidden]")].slice(0, 4).forEach((node) => { node.hidden = false; });
}

function strategyBetsFill(list) {
  if (!list) return;
  let guard = 0;
  while (guard++ < 40 && list.querySelector(":scope > li[hidden]")) {
    const shown = [...list.querySelectorAll(":scope > li:not([hidden])")];
    const last = shown[shown.length - 1];
    if (last && last.getBoundingClientRect().bottom > window.innerHeight + 48) return;
    strategyBetsMore(list);
  }
}

if (typeof document !== "undefined") {
  document.addEventListener("toggle", (event) => {
    const details = event.target;
    if (!details.open || !details.closest || !details.closest(".tag-stacks")) return;
    const list = details.closest("ul");
    if (!list) return;
    list.querySelectorAll("details[open]").forEach((node) => { if (node !== details) node.open = false; });
    const bets = details.querySelector(".strategy-bets");
    if (bets) requestAnimationFrame(() => strategyBetsFill(bets));
  }, true);
  document.addEventListener("scroll", () => {
    document.querySelectorAll(".strategy-bets").forEach((list) => {
      if (!list.querySelector(":scope > li[hidden]")) return;
      const shown = [...list.querySelectorAll(":scope > li:not([hidden])")];
      const last = shown[shown.length - 1];
      if (!last) return;
      if (last.getBoundingClientRect().bottom < window.innerHeight + 120) strategyBetsMore(list);
    });
  }, true);
}

const tagStackRoot = typeof window === "undefined" ? globalThis : window;
tagStackRoot.tagStackRecent = tagStackRecent;
tagStackRoot.tagStackHtml = tagStackHtml;
tagStackRoot.recordListHtml = recordListHtml;
tagStackRoot.tagStackEnough = TAG_ENOUGH;
tagStackRoot.tagStackPays = tagStackPays;
tagStackRoot.tagStackSay = tagStackSay;
tagStackRoot.tagStackPayReady = tagStackPayReady;
tagStackRoot.tagStackPayLoad = tagStackPayLoad;
