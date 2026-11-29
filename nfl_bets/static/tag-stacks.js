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
  return { n: 0, won: 0, cash: 0 };
}

function tagStackAdd(bag, cash, won) {
  bag.n += 1;
  if (won) bag.won += 1;
  bag.cash = Math.round((bag.cash + cash) * 100) / 100;
}

const TAG_ORDER = ["Safe", "Balanced", "Payout", "Good bet", "Math", "Script", "Steady role", "Thin role", "Cushion"];
const TAG_SAY = {
  Safe: "The price is −150 or shorter. Picked to hit, and judged by how often it wins.",
  Balanced: "The price runs from −149 to +100. Near even money, judged by the wins and the dollars.",
  Payout: "The price is longer than +100. Picked for the payout, and judged by the dollars over many bets.",
  "Good bet": "The record clears the price. A short record, an edge that looks too big, or a long price keeps it off the recommended list.",
  Math: "His record beats the price.",
  Script: { league: "NBA", text: "The game script points to it." },
  "Steady role": { league: "NBA", text: "He starts, or he plays 28 minutes off the bench. His minutes look locked in." },
  "Thin role": { league: "NBA", text: "He comes off the bench and plays under 24 minutes. The line can be right and the coach can still sit him." },
  Cushion: { league: "NBA", text: "His average clears the line by 2 and by 15 percent, with a price between −220 and +120. A quiet night can still cash." },
};

function tagStackLine(part) {
  const row = TAG_SAY[part];
  if (!row) return "";
  const text = typeof row === "string" ? row : row.text;
  return row.league ? `${row.league}. ${text}` : text;
}

function tagStackNote(name, escHtml) {
  const parts = String(name || "").split(" · ").filter((part) => TAG_SAY[part]);
  if (parts.length === 1) return escHtml(tagStackLine(parts[0]));
  return parts.map((part) => `<span><b>${escHtml(part)}.</b> ${escHtml(tagStackLine(part))}</span>`).join("");
}

function tagStackTags(pick) {
  const tags = [];
  if (pick.tier === "good") tags.push("Good bet");
  else if (pick.kind === "safe") tags.push("Safe");
  else if (pick.kind === "balanced") tags.push("Balanced");
  else if (pick.kind === "payout") tags.push("Payout");
  if (pick.basis === "math" || pick.basis === "both") tags.push("Math");
  if (pick.basis === "script" || pick.basis === "both") tags.push("Script");
  if (pick.role === "solid") tags.push("Steady role");
  if (pick.role === "thin") tags.push("Thin role");
  if (pick.cushion === true) tags.push("Cushion");
  return tags;
}

function tagStackWalk(history, onPick) {
  const cut = tagStackCut();
  (history || []).forEach((row) => {
    const day = tagStackDay(row && row.kickoff);
    (row && row.picks || []).forEach((pick) => {
      if (!pick || (pick.result !== "won" && pick.result !== "lost")) return;
      onPick(pick, day >= cut, tagStackCash(pick.odds, pick.result), pick.result === "won");
    });
  });
  return cut;
}

function tagStackRecent(history) {
  const names = { safe: "Safe", balanced: "Balanced", payout: "Payout" };
  const out = { "All time": tagStackBag(), Safe: tagStackBag(), Balanced: tagStackBag(), Payout: tagStackBag(), "Good bet": tagStackBag() };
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
  tagStackWalk(history, (pick, recent, cash, won) => {
    const tags = tagStackTags(pick);
    if (!tags.length) return;
    for (let mask = 1; mask < (1 << tags.length); mask += 1) {
      const stack = tags.filter((_, i) => mask & (1 << i));
      const key = stack.join(" · ");
      const bag = bags.get(key) || { name: key, tags: stack, all: tagStackBag(), recent: tagStackBag() };
      tagStackAdd(bag.all, cash, won);
      if (recent) tagStackAdd(bag.recent, cash, won);
      bags.set(key, bag);
    }
  });
  const rows = [...bags.values()].filter((row) => row.all.n > 0);
  const singles = TAG_ORDER.map((name) => rows.find((row) => row.name === name)).filter(Boolean);
  const rest = rows.filter((row) => row.tags.length > 1).sort((a, b) => b.recent.cash - a.recent.cash || b.all.cash - a.all.cash || a.name.localeCompare(b.name));
  return singles.concat(rest);
}

let tagStackPay = null;
let tagStackPayMiss = false;

function tagStackPayReady() {
  return tagStackPay != null || tagStackPayMiss;
}

function tagStackPayFill(history) {
  const up = new Set();
  tagStackRows(history).forEach((row) => { if (row.all.n && row.all.cash > 0.004) up.add(row.name); });
  tagStackPay = up;
  tagStackPayMiss = false;
  return up;
}

function tagStackPayLoad() {
  if (tagStackPay) return Promise.resolve(tagStackPay);
  if (tagStackPayLoad.wait) return tagStackPayLoad.wait;
  tagStackPayLoad.wait = fetch("/api/live?all=1", { credentials: "same-origin" })
    .then((res) => (res.ok ? res.json() : Promise.reject(new Error("tags"))))
    .then((data) => {
      tagStackPayLoad.wait = null;
      const up = tagStackPayFill((data && data.tally && data.tally.history) || []);
      if (typeof startPaint === "function" && document.querySelector("#desk-glass-in .find-start")) startPaint(1);
      return up;
    })
    .catch(() => { tagStackPayLoad.wait = null; tagStackPayMiss = true; if (typeof startPaint === "function" && document.querySelector("#desk-glass-in .find-start")) startPaint(1); return null; });
  return tagStackPayLoad.wait;
}

function tagStackPays(pick) {
  if (tagStackPayMiss || !tagStackPay || !pick) return !tagStackPay;
  const name = tagStackTags(pick).join(" · ");
  return !!name && tagStackPay.has(name);
}

function tagStackHtml(history) {
  const rows = tagStackRows(history);
  if (!rows.length) return "";
  const escHtml = (text) => (typeof esc === "function" ? esc(text) : String(text == null ? "" : text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])));
  const money = (n) => (typeof startMoney === "function" ? startMoney(n) : (n < 0 ? "-" : "+") + "$" + Math.abs(n).toFixed(2));
  const tone = (cash) => (cash > 0.004 ? "up" : cash < -0.004 ? "down" : "flat");
  const hit = (bag) => (bag.n ? `${Math.round((100 * bag.won) / bag.n)}% · ` : "");
  const side = (bag, say) => `<span class="${tone(bag.cash)}"><b>${escHtml(money(bag.cash))}</b> <i>${escHtml(say)} · ${hit(bag)}${bag.n} bets</i></span>`;
  let mixed = false;
  const items = rows.map((row) => {
    const lead = row.recent.n ? row.recent.cash : row.all.cash;
    const mix = row.tags.length > 1;
    const start = mix && !mixed;
    mixed = mixed || mix;
    const note = tagStackNote(row.name, escHtml);
    const rowHtml = `<b>${escHtml(row.name)}</b>${side(row.recent, "last 3 days")}${side(row.all, "all time")}`;
    return `<li class="${tone(lead)}${start ? " mix" : ""}">${note ? `<details><summary>${rowHtml}</summary><p class="tag-stack-say">${note}</p></details>` : rowHtml}</li>`;
  }).join("");
  return `<section class="tag-stacks"><h3>Which tags are paying</h3><ul>${items}</ul></section>`;
}

if (typeof document !== "undefined") document.addEventListener("toggle", (event) => {
  const details = event.target;
  if (!details.open || !details.closest || !details.closest(".tag-stacks")) return;
  const list = details.closest("ul");
  if (!list) return;
  list.querySelectorAll("details[open]").forEach((node) => { if (node !== details) node.open = false; });
}, true);

const tagStackRoot = typeof window === "undefined" ? globalThis : window;
tagStackRoot.tagStackRecent = tagStackRecent;
tagStackRoot.tagStackHtml = tagStackHtml;
tagStackRoot.tagStackPays = tagStackPays;
tagStackRoot.tagStackPayReady = tagStackPayReady;
tagStackRoot.tagStackPayLoad = tagStackPayLoad;
