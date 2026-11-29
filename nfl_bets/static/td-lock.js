/** Best anytime TD parlays that would get a Lock in. */

function tdLockRoll() {
  const on = document.querySelector(".find-list.find-td-board .find-td-span button.on");
  const span = on && /week/i.test(on.textContent) ? "week" : "today";
  const set = typeof manageBankRoll === "function" ? Number(manageBankRoll(span)) : 0;
  return set > 0 ? set : 100;
}

function tdLockMoney(n) {
  const v = Math.round(Number(n) * 100) / 100;
  if (!Number.isFinite(v)) return "0";
  return Math.abs(v - Math.round(v)) < 0.005 ? String(Math.round(v)) : v.toFixed(2);
}

function tdLockPct(rate) {
  const v = Math.round(Number(rate) * 1000) / 10;
  return Math.abs(v - Math.round(v)) < 0.05 ? String(Math.round(v)) : v.toFixed(1);
}

function tdLockPrice(odds) {
  const n = Number(odds);
  return n > 0 ? `+${n}` : String(n);
}

function tdLockSay(parlay, roll) {
  const bits = (parlay.legs || []).map((leg) => `${leg.name} scored in ${leg.hits} of ${leg.n}`);
  const list = bits.length < 2 ? (bits[0] || "") : bits.length === 2 ? `${bits[0]} and ${bits[1]}` : `${bits.slice(0, -1).join(", ")}, and ${bits[bits.length - 1]}`;
  return `Bet $${tdLockMoney(parlay.bet)} of the $${tdLockMoney(roll)}. ${list}. Together that is ${tdLockPct(parlay.p)}%, and the price needs ${tdLockPct(parlay.need)}%. A quarter of that edge is $${tdLockMoney(parlay.bet)}.`;
}

function tdLockAdd(box, parlay) {
  const list = box.closest(".find-list");
  const buttons = list ? [...list.querySelectorAll(".find-td-all:not(.find-td-few) button[data-who]")] : [];
  const hits = (parlay.legs || []).map((leg) => {
    const button = buttons.find((node) => node.dataset.who === leg.name && (node.dataset.match || "") === (leg.match || ""));
    if (!button || !button._person || typeof profileTdBet !== "function") return null;
    return profileTdBet(button._person, "Anytime TD", { match: button.dataset.match, kickoff: button.dataset.kickoff, odds: Number(button.dataset.odds) });
  }).filter(Boolean);
  if (hits.length < 2) return;
  if (typeof parlayLeg !== "undefined" && parlayLeg.size && typeof saveNew === "function") saveNew();
  if (typeof betFromSay === "function") betFromSay("Anytime TDs", true);
  hits.forEach((hit) => {
    if (typeof parlayLeg === "undefined" || parlayLeg.size >= 8) return;
    if (typeof parlayKey === "function" && parlayLeg.has(parlayKey(hit.bet))) return;
    if (typeof legSwapAdd === "function") legSwapAdd(hit.person, hit.bet);
  });
  document.querySelectorAll(".find-tray.find-shut").forEach((tray) => {
    const fold = tray.querySelector(".find-fold");
    if (fold) fold.click();
  });
}

function tdLockCard(box, parlay, roll) {
  const card = document.createElement("article");
  card.className = "td-lock-card";
  const head = document.createElement("p");
  head.className = "td-lock-head";
  (parlay.legs || []).forEach((leg, index) => {
    if (index) head.append(document.createTextNode(", "));
    const name = document.createElement("b");
    name.textContent = leg.name;
    const price = document.createElement("span");
    price.textContent = tdLockPrice(leg.odds);
    head.append(name, document.createTextNode(" "), price);
  });
  const tag = document.createElement("i");
  tag.className = "td-lock-tag";
  tag.textContent = "Lock in";
  const ticket = document.createElement("span");
  ticket.className = "td-lock-price";
  ticket.textContent = tdLockPrice(parlay.odds);
  head.append(tag, ticket);
  const why = document.createElement("p");
  why.className = "td-lock-why";
  why.textContent = tdLockSay(parlay, roll);
  const add = document.createElement("button");
  add.type = "button";
  add.className = "td-lock-add";
  add.textContent = "Add this parlay";
  add.addEventListener("click", () => tdLockAdd(box, parlay));
  card.append(head, why, add);
  return card;
}

function tdLockPaint(box, data) {
  box.replaceChildren();
  const roll = Number(data && data.roll) || tdLockRoll();
  [["twos", "2 legs we would lock in"], ["threes", "3 legs we would lock in"]].forEach(([key, title]) => {
    const rows = data && Array.isArray(data[key]) ? data[key] : [];
    const block = document.createElement("section");
    block.className = "td-lock-set";
    const head = document.createElement("h4");
    head.textContent = title;
    block.append(head);
    if (!rows.length) {
      const empty = document.createElement("p");
      empty.className = "td-lock-empty";
      empty.textContent = key === "twos" ? "No 2-leg anytime TD parlay clears a lock in." : "No 3-leg anytime TD parlay clears a lock in.";
      block.append(empty);
    } else rows.forEach((parlay) => block.append(tdLockCard(box, parlay, roll)));
    box.append(block);
  });
}

function tdLockStyle() {
  if (document.getElementById("td-lock-style")) return;
  const style = document.createElement("style");
  style.id = "td-lock-style";
  style.textContent = ".find-td-locks { display: flex; flex-direction: column; gap: 0.85rem; margin: 0.2rem 0 0.9rem; } .td-lock-set { display: flex; flex-direction: column; gap: 0.45rem; } .td-lock-set h4 { margin: 0; color: #f4f7fb; font-size: 15px; } .td-lock-empty { margin: 0; color: #9fb3c8; font-size: 13px; font-weight: 650; } .td-lock-card { display: flex; flex-direction: column; gap: 0.35rem; padding: 0.65rem 0.75rem; border: 1px solid rgba(61, 255, 110, 0.35); border-radius: 12px; background: #07140f; } .td-lock-head { display: flex; flex-wrap: wrap; align-items: center; gap: 0.25rem 0.45rem; margin: 0; color: #f4f7fb; font-size: 14px; } .td-lock-head b { font-weight: 800; } .td-lock-head span { color: #3dff6e; font-weight: 800; } .td-lock-tag { padding: 0 0.42rem; border-radius: 999px; background: #3dff6e; color: #04140c; font-size: 0.62rem; font-style: normal; font-weight: 800; letter-spacing: 0.04em; line-height: 1.5; text-transform: uppercase; } .td-lock-price { margin-left: auto; } .td-lock-why { margin: 0; color: #d5e2ea; font-size: 13px; font-weight: 650; line-height: 1.35; } #desk.tv-full #desk-glass .find-td-locks button.td-lock-add, .find-td-locks button.td-lock-add { align-self: flex-start; width: auto !important; min-width: 0 !important; min-height: 0 !important; height: auto !important; margin: 0.15rem 0 0 !important; padding: 0.22rem 0.7rem !important; border: 0 !important; border-radius: 999px !important; background: #3dff6e !important; box-shadow: none !important; color: #04140c !important; font-family: inherit !important; font-size: 13px !important; font-weight: 800 !important; letter-spacing: 0 !important; line-height: 1.2 !important; text-transform: none !important; cursor: pointer; }";
  document.head.append(style);
}

function tdLockShow(box) {
  if (!box) return;
  tdLockStyle();
  const list = box.closest(".find-list");
  const all = list && list.querySelector(".find-td-all:not(.find-td-few)");
  const rows = all ? [...all.querySelectorAll("button[data-who]")].map((button) => ({ name: button.dataset.who, odds: Number(button.dataset.odds), match: button.dataset.match || "", kickoff: button.dataset.kickoff || "" })).filter((row) => row.name && row.odds) : [];
  if (rows.length < 2) { box.replaceChildren(); return; }
  const roll = tdLockRoll();
  const key = `${roll}|` + rows.map((row) => `${row.name}|${row.odds}|${row.match}`).join(",");
  if (box.dataset.key === key && box.childElementCount) return;
  box.dataset.key = key;
  let cached = null;
  try { cached = JSON.parse(sessionStorage.getItem(`td-lock-kick:${key}`) || "null"); } catch (error) {}
  if (cached && Date.now() - Number(cached.at) < 10 * 60 * 1000) { tdLockPaint(box, cached.data); return; }
  box.replaceChildren(Object.assign(document.createElement("p"), { className: "td-lock-empty", textContent: "Looking up which parlays lock in." }));
  fetch("/api/choose", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ list: "tdlock", rows, roll }) }).then((res) => res.json()).then((data) => {
    if (!box.isConnected || box.dataset.key !== key) return;
    try { sessionStorage.setItem(`td-lock-kick:${key}`, JSON.stringify({ at: Date.now(), data })); } catch (error) {}
    tdLockPaint(box, data || {});
  }).catch(() => {
    if (!box.isConnected || box.dataset.key !== key) return;
    box.replaceChildren(Object.assign(document.createElement("p"), { className: "td-lock-empty", textContent: "The lock-in parlays did not load." }));
  });
}

window.tdLockShow = tdLockShow;
