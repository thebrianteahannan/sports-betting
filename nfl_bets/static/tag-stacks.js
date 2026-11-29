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
  return { n: 0, cash: 0 };
}

function tagStackAdd(bag, cash) {
  bag.n += 1;
  bag.cash = Math.round((bag.cash + cash) * 100) / 100;
}

const TAG_ORDER = ["Safe", "Balanced", "Payout", "Good bet", "Math", "Script", "Steady role", "Thin role", "Cushion"];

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
      onPick(pick, day >= cut, tagStackCash(pick.odds, pick.result));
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
      if (pick.tier === "good") { tagStackAdd(out["Good bet"], cash); return; }
      tagStackAdd(out["All time"], cash);
      const name = names[pick.kind];
      if (name) tagStackAdd(out[name], cash);
    });
  });
  return out;
}

function tagStackRows(history) {
  const bags = new Map();
  tagStackWalk(history, (pick, recent, cash) => {
    const tags = tagStackTags(pick);
    if (!tags.length) return;
    for (let mask = 1; mask < (1 << tags.length); mask += 1) {
      const stack = tags.filter((_, i) => mask & (1 << i));
      const key = stack.join(" · ");
      const bag = bags.get(key) || { name: key, tags: stack, all: tagStackBag(), recent: tagStackBag() };
      tagStackAdd(bag.all, cash);
      if (recent) tagStackAdd(bag.recent, cash);
      bags.set(key, bag);
    }
  });
  const rows = [...bags.values()].filter((row) => row.all.n > 0);
  const singles = TAG_ORDER.map((name) => rows.find((row) => row.name === name)).filter(Boolean);
  const rest = rows.filter((row) => row.tags.length > 1).sort((a, b) => b.recent.cash - a.recent.cash || b.all.cash - a.all.cash || a.name.localeCompare(b.name));
  return singles.concat(rest);
}

function tagStackHtml(history) {
  const rows = tagStackRows(history);
  if (!rows.length) return "";
  const escHtml = (text) => (typeof esc === "function" ? esc(text) : String(text == null ? "" : text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])));
  const money = (n) => (typeof startMoney === "function" ? startMoney(n) : (n < 0 ? "-" : "+") + "$" + Math.abs(n).toFixed(2));
  const tone = (cash) => (cash > 0.004 ? "up" : cash < -0.004 ? "down" : "flat");
  const side = (bag, say) => `<span class="${tone(bag.cash)}"><b>${escHtml(money(bag.cash))}</b> <i>${escHtml(say)} · ${bag.n} bets</i></span>`;
  let mixed = false;
  const items = rows.map((row) => {
    const lead = row.recent.n ? row.recent.cash : row.all.cash;
    const mix = row.tags.length > 1;
    const start = mix && !mixed;
    mixed = mixed || mix;
    return `<li class="${tone(lead)}${start ? " mix" : ""}"><b>${escHtml(row.name)}</b>${side(row.recent, "last 3 days")}${side(row.all, "all time")}</li>`;
  }).join("");
  return `<section class="tag-stacks"><h3>Which tags are paying</h3><ul>${items}</ul></section>`;
}

const tagStackRoot = typeof window === "undefined" ? globalThis : window;
tagStackRoot.tagStackRecent = tagStackRecent;
tagStackRoot.tagStackHtml = tagStackHtml;
