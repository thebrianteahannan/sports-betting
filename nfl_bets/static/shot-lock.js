/** When a pasted slip matches a bet already in My Bets, ask to lock that bet at the slip's odds and stake. */

function shotLockEsc(value) {
  return String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function shotLockGame(bet) {
  const raw = String((bet && bet.match) || "").trim();
  if (!raw) return "";
  const short = typeof gameShort === "function" ? gameShort(raw) : raw;
  return String(short || raw).toLowerCase().replace(/\s+/g, "");
}

function shotLockWho(bet) {
  const raw = String(bet.label || "").split(/\s+—\s+/)[0].trim();
  if (/^(over|under)\b/i.test(raw)) return shotLockGame(bet);
  const cut = raw.split(/\s+(?=(?:over|under)\b|\d+\+|anytime\b|any\s*time\b|first\b|1st\b)/i)[0].replace(/\s*[-–—]\s*$/, "").trim();
  const words = cut.split(/\s+/).filter(Boolean);
  if (words.length >= 2 && words.length <= 4 && !/\d/.test(cut)) return typeof plainName === "function" ? plainName(cut) : cut.toLowerCase();
  const loose = typeof legLoose === "function" ? legLoose(bet) : null;
  const who = loose && loose.who && !/@/.test(loose.who) ? loose.who : "";
  return who ? (typeof plainName === "function" ? plainName(who) : who.toLowerCase()) : "";
}

function shotLockKind(bet) {
  const blob = `${bet.label || ""} ${bet.market || ""}`.toLowerCase().replace(/\btds\b/g, "touchdown").replace(/\btd\b/g, "touchdown");
  if (/any\s*time|anytime/.test(blob) && /touchdown/.test(blob) && !/\b[23]\s*\+/.test(blob) && !/\bfirst\b|\b1st\b/.test(blob)) return "anytime";
  if (/touchdown scorer/.test(blob) && !/\bfirst\b|\b1st\b/.test(blob) && !/\b[23]\s*\+/.test(blob)) return "anytime";
  if (/\bover\s+0\.5\b/.test(blob) && /touchdown/.test(blob) && !/rush|receiv|pass/.test(blob)) return "anytime";
  if (/\b(first|1st)\b/.test(blob) && /touchdown/.test(blob)) return "first";
  const plus = blob.match(/(\d+(?:\.\d+)?)\+/);
  const ou = blob.match(/\b(over|under)\s+(-?\d+(?:\.\d+)?)/);
  const line = plus ? plus[1] : ou ? ou[2] : "";
  const side = ou ? ou[1] : plus ? "over" : "";
  const stat = typeof shotSig === "function" ? shotSig(blob) : "";
  return line || stat ? [side, line, stat].filter(Boolean).join(" ") : "";
}

function shotLockMark(bet) {
  const who = shotLockWho(bet), kind = shotLockKind(bet);
  return who && kind ? `${who}|${kind}|${shotLockGame(bet)}` : "";
}

function shotLockSame(a, b) {
  const left = shotLockMark(a), right = shotLockMark(b);
  if (!left || !right) return false;
  const [aw, ak] = left.split("|"), [bw, bk] = right.split("|");
  return aw === bw && ak === bk;
}

function shotLockPieces(row) {
  const found = (row.found || []).map((hit) => hit.bet).filter(Boolean);
  const loose = row.loose || [];
  const drafts = (row.drafts || []).map((one) => (typeof shotLoose === "function" ? shotLoose(one.leg) : null)).filter(Boolean);
  const bets = [...found, ...loose, ...drafts];
  const need = (row.legs || []).length;
  if (!bets.length || (need && bets.length !== need) || bets.some((bet) => !shotLockMark(bet))) return [];
  return bets;
}

function shotLockSlip(row) {
  const legs = (row && row.legs) || [];
  const slips = legs.map((leg) => {
    let norm = typeof shotNorm === "function" ? shotNorm(leg) : leg;
    const market = String((norm && norm.market) || "");
    const bare = legs.length > 1 && typeof shotSig === "function" && !shotSig(market) && (Number(norm && norm.line) === 0.5 || /\bover\s+0\.5\b/i.test(market)) && !/yard|point|rebound|assist|reception|pass|rush/i.test(market);
    if (bare) norm = { ...norm, market: "anytime touchdown", side: "", line: null };
    return typeof shotLoose === "function" ? shotLoose(norm) : null;
  }).filter(Boolean);
  if (slips.length === legs.length && slips.every((bet) => shotLockMark(bet))) return slips;
  return shotLockPieces(row);
}

function shotLockFind(pieces) {
  if (typeof saveList !== "function" || !pieces.length) return null;
  const hits = saveList().filter((row) => {
    const legs = row.legs || [];
    if (legs.length !== pieces.length) return false;
    const left = legs.slice();
    return pieces.every((piece) => {
      const at = left.findIndex((leg) => shotLockSame(leg, piece));
      if (at < 0) return false;
      left.splice(at, 1);
      return true;
    });
  });
  hits.sort((a, b) => (Number(b.at) || 0) - (Number(a.at) || 0));
  return hits[0] || null;
}

function shotLockName(bet) {
  const raw = String(bet.label || "").split(/\s+—\s+/)[0].trim();
  if (/^(over|under)\b/i.test(raw)) return raw;
  const cut = raw.split(/\s+(?=(?:over|under)\b|\d+\+|anytime\b|any\s*time\b|first\b|1st\b)/i)[0].replace(/\s*[-–—]\s*$/, "").trim();
  const words = cut.split(/\s+/).filter(Boolean);
  return words.length >= 2 && words.length <= 4 && !/\d/.test(cut) ? cut : raw;
}

function shotLockNames(row) {
  const names = (row.legs || []).map(shotLockName).filter(Boolean);
  if (names.length <= 1) return names[0] || "that bet";
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`;
}

function shotLockBook(text) {
  const raw = String(text || "").toLowerCase().replace(/[^a-z]/g, "");
  if (raw.includes("hardrock")) return "hardrock";
  if (raw.includes("fanduel")) return "fanduel";
  if (raw.includes("draftking")) return "draftkings";
  if (raw.includes("betmgm") || raw === "mgm") return "betmgm";
  if (raw.includes("thescore") || raw.includes("score")) return "thescore";
  return window.memberBook || "";
}

function shotLockPrice(data) {
  if (typeof manageLockOdds === "function") return manageLockOdds(data && data.odds);
  const n = typeof shotOdds === "function" ? shotOdds(data && data.odds) : null;
  return n ? (n > 0 ? `+${n}` : String(n)) : "";
}

function shotLockLine(bet) {
  const who = shotLockName(bet);
  const kind = shotLockKind(bet);
  const what = kind === "anytime" ? "anytime TD" : kind === "first" ? "first TD" : kind;
  const odds = Number(bet.odds);
  const price = odds > 0 ? `+${odds}` : (odds ? String(odds) : "");
  return [who, what, price].filter(Boolean).join(" ");
}

function shotLockOpen(legs) {
  if (typeof parlayLeg === "undefined" || typeof parlayKey !== "function") return;
  const owned = typeof legOwner !== "undefined" ? [...legOwner.entries()] : [];
  parlayLeg.clear();
  legs.forEach((bet) => {
    const key = parlayKey(bet);
    parlayLeg.set(key, bet);
    const prev = owned.find(([id]) => String(id).startsWith(`${bet.label}|`));
    if (prev && typeof legOwner !== "undefined") legOwner.set(key, prev[1]);
  });
}

function shotLockDo(saved, data, row, slips) {
  const odds = shotLockPrice(data);
  const stake = Number(row.stake) > 0 ? Number(row.stake) : 5;
  const left = (slips || []).slice();
  const legs = (saved.legs || []).map((leg) => {
    const at = left.findIndex((slip) => shotLockSame(leg, slip));
    if (at < 0) return leg;
    const slip = left.splice(at, 1)[0];
    const price = Number(slip.odds);
    return Number.isFinite(price) && price ? { ...leg, odds: price } : leg;
  });
  const board = typeof savePrice === "function" ? savePrice(legs) : "";
  const check = typeof manageLockBonus === "function" ? manageLockBonus(odds, board) : { bonus: false };
  const book = shotLockBook(data && data.book);
  const patch = { legs, stake, stakeTyped: true, lockedBonus: !!(check && check.bonus) };
  if (odds || board) patch.lockedOdds = odds || board;
  if (book) patch.lockedBook = book;
  if (typeof savePatch === "function") savePatch(saved.id, patch);
  if (window.parlayOpenId === saved.id) {
    shotLockOpen(legs);
    window.parlayStake = stake;
    window.parlayStakeTyped = true;
  }
  const fresh = () => (typeof saveList === "function" ? saveList().find((one) => one.id === saved.id) : null);
  if (saved.locked && typeof bankReturn === "function") {
    bankReturn(saved.id).then(() => { const row = fresh(); if (row && typeof bankSpend === "function") bankSpend(row); });
  } else if (typeof saveLock === "function") saveLock(saved.id);
  if (typeof saveOpen === "function" && window.parlayOpenId !== saved.id) saveOpen(saved.id);
  if (typeof paintParlay === "function") paintParlay();
  if (typeof manageRefresh === "function") manageRefresh();
}

function shotLockShow(box) {
  setTimeout(() => {
    box.style.scrollMarginTop = "5rem";
    const glass = document.getElementById("desk-glass-in");
    if (glass && glass.contains(box)) {
      const top = box.getBoundingClientRect().top - glass.getBoundingClientRect().top + glass.scrollTop - 72;
      glass.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
      return;
    }
    box.scrollIntoView({ block: "start", behavior: "smooth" });
  }, 80);
}

function shotLockAsk(board, row, data) {
  const slips = shotLockSlip(row);
  const saved = board && shotLockFind(slips);
  if (!saved) return null;
  const odds = shotLockPrice(data);
  const stake = Number(row.stake) > 0 ? Number(row.stake) : 5;
  const hold = typeof shotHold === "function" ? shotHold(board) : board;
  hold.querySelectorAll(":scope > .find-shot-lock").forEach((node) => node.remove());
  const box = document.createElement("div");
  box.className = "find-shot-odds find-shot-lock";
  const note = hold.querySelector(":scope > .find-shot-note");
  if (note) note.after(box); else hold.prepend(box);
  const button = (text) => Object.assign(document.createElement("button"), { type: "button", textContent: text });
  const askPrice = () => {
    box.replaceChildren();
    const say = document.createElement("p");
    say.textContent = `This matches ${shotLockNames(saved)} in My Bets. Lock it in at these prices?`;
    const list = document.createElement("ul");
    slips.forEach((bet) => {
      const item = document.createElement("li");
      item.textContent = shotLockLine(bet);
      list.append(item);
    });
    box.append(say, list);
    if (odds) {
      const ticket = document.createElement("p");
      ticket.textContent = `The ticket is ${odds}.`;
      box.append(ticket);
    }
    const yes = button("Lock these prices");
    const no = button("Add it as a new bet");
    yes.addEventListener("click", askStake);
    no.addEventListener("click", () => { box.remove(); done("new"); });
    box.append(yes, no);
    shotLockShow(box);
  };
  const askStake = () => {
    box.replaceChildren();
    const say = document.createElement("p");
    say.textContent = "How much did you bet?";
    const money = document.createElement("input");
    money.type = "number";
    money.min = "0";
    money.step = "0.01";
    money.inputMode = "decimal";
    money.value = String(stake);
    money.setAttribute("aria-label", "How much did you bet?");
    const yes = button("Lock it in");
    const back = button("Back");
    const finish = () => {
      const paid = Number(money.value);
      shotLockDo(saved, data, { ...row, stake: paid > 0 ? paid : stake }, slips);
      box.remove();
      done("lock");
    };
    yes.addEventListener("click", finish);
    money.addEventListener("keydown", (event) => { if (event.key === "Enter") { event.preventDefault(); finish(); } });
    back.addEventListener("click", askPrice);
    box.append(say, money, yes, back);
    shotLockShow(box);
    money.focus();
    money.select();
  };
  let done = () => {};
  askPrice();
  return new Promise((resolve) => { done = resolve; });
}
