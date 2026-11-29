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
  const [aw, ak, ag] = left.split("|"), [bw, bk, bg] = right.split("|");
  return aw === bw && ak === bk && (!ag || !bg || ag === bg);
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

function shotLockFind(pieces) {
  if (typeof saveList !== "function" || !pieces.length) return null;
  const hits = saveList().filter((row) => {
    const legs = row.legs || [];
    if (row.locked || legs.length !== pieces.length) return false;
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

function shotLockDo(saved, data, row) {
  const odds = shotLockPrice(data);
  const stake = Number(row.stake) > 0 ? Number(row.stake) : 5;
  const board = typeof savePrice === "function" ? savePrice(saved.legs || []) : "";
  const check = typeof manageLockBonus === "function" ? manageLockBonus(odds, board) : { bonus: false };
  const book = shotLockBook(data && data.book);
  const patch = { stake, stakeTyped: true, lockedBonus: !!(check && check.bonus) };
  if (odds) patch.lockedOdds = odds;
  if (book) patch.lockedBook = book;
  if (typeof savePatch === "function") savePatch(saved.id, patch);
  if (typeof saveLock === "function") saveLock(saved.id);
  if (typeof saveOpen === "function" && window.parlayOpenId !== saved.id) saveOpen(saved.id);
  if (typeof paintParlay === "function") paintParlay();
  if (typeof manageRefresh === "function") manageRefresh();
}

function shotLockAsk(board, row, data) {
  const saved = board && shotLockFind(shotLockPieces(row));
  if (!saved) return null;
  const odds = shotLockPrice(data);
  const stake = Number(row.stake) > 0 ? Number(row.stake) : 5;
  const money = typeof saveMoneySaid === "function" ? saveMoneySaid(stake) : String(stake);
  const price = odds ? ` at ${odds}` : "";
  const hold = typeof shotHold === "function" ? shotHold(board) : board;
  hold.querySelectorAll(":scope > .find-shot-lock").forEach((node) => node.remove());
  const box = document.createElement("div");
  box.className = "find-shot-odds find-shot-lock";
  box.innerHTML = `<p>This matches ${shotLockEsc(shotLockNames(saved))} in My Bets. Lock it in${shotLockEsc(price)} for $${shotLockEsc(money)}?</p><button type="button">Lock it in${shotLockEsc(price)} for $${shotLockEsc(money)}</button><button type="button">Add it as a new bet</button>`;
  const note = hold.querySelector(":scope > .find-shot-note");
  if (note) note.after(box); else hold.prepend(box);
  return new Promise((resolve) => {
    const [yes, no] = box.querySelectorAll("button");
    yes.addEventListener("click", () => { shotLockDo(saved, data, row); box.remove(); resolve("lock"); });
    no.addEventListener("click", () => { box.remove(); resolve("new"); });
  });
}
