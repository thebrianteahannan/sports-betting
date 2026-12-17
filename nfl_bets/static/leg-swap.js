// The swap icon on a parlay leg lists bets in the same game at about the same chance, and one tap trades the leg for it.
// Tapping the prop itself lists the other numbers FanDuel has for that player and stat.
// Tapping the player's name lists that player's other stats in the game, each at the line closest to this price.
// Tapping a player's name on his tray row lists one line per stat, and one tap adds it.
const legSwapOpen = new Map(), legSwapDrill = new Map();
let legSwapRec = localStorage.getItem("legSwapRec") !== "0";

function legSwapBoard() {
  return document.querySelector("#desk-glass-in .find-board") || document.querySelector(".find-board");
}

function legSwapChance(odds) {
  const price = Number(odds);
  return price > 0 ? 100 / (price + 100) : price < 0 ? -price / (-price + 100) : 0;
}

function legSwapWhat(person, bet) {
  const rest = String(bet.label || "").replace(person.name, "").split(/\s+—\s+/)[0].trim();
  const market = String(bet.market || "").replace(person.name, "").replace(/^\s*-\s*/, "").trim();
  if (/^moneyline$/i.test(market)) return "to win";
  const part = (market.match(/^(1st|2nd|3rd|4th)\s+(qtr|half)\b/i) || [""])[0];
  if (part && rest && !rest.toLowerCase().includes(part.toLowerCase())) return `${part} ${rest}`;
  if ((/^most\s/i.test(market) && !/\d/.test(rest)) || /\b(in the first \d+ minutes|in each quarter)\b/i.test(market)) return market;
  return !rest || /^(over|under)(\s+[\d.]+)?$/i.test(rest) ? [rest, market.replace(/^alt\s+/i, "")].filter(Boolean).join(" ") : rest;
}

function legSwapFind(key) {
  const old = parlayLeg.get(key);
  const board = legSwapBoard();
  if (!old || !board) return [];
  const want = legSwapChance(old.odds), owner = String(old.label || "");
  const best = new Map();
  (board.people || []).forEach((person) => {
    if (person.kind !== "player" || owner.startsWith(person.name)) return;
    (person.bets || []).forEach((bet) => {
      if (bet.match !== old.match || bet.kickoff !== old.kickoff || parlayLeg.has(parlayKey(bet))) return;
      const chance = legSwapChance(bet.odds);
      const info = typeof scriptRecAll !== "undefined" && scriptRecAll.get(`${bet.label}|${bet.market}`);
      if (!chance || Math.abs(chance - want) > want * 0.06 || !info || info.tier === "good") return;
      const gap = Math.abs(chance - want), had = best.get(person.key);
      if (!had || gap < had.gap) best.set(person.key, { person, bet, gap });
    });
  });
  return [...best.values()].sort((a, b) => a.gap - b.gap).slice(0, 6);
}

function legSwapStat(person, bet) {
  const who = String((person && person.name) || "");
  let market = String(bet.market || "").replace(who, "").replace(/^\s*-\s*/, "").replace(/^(alt|total)\s+/i, "").trim().toLowerCase();
  if (!market) {
    market = String(bet.label || "")
      .replace(who, "")
      .replace(/^\s*(over|under)\s+[\d.]+\s*/i, "")
      .replace(/^\s*(over|under)\s*/i, "")
      .replace(/^\s*[\d.]+\+?\s*/i, "")
      .trim()
      .toLowerCase();
  }
  if (/^(any ?time touchdown scorer|anytime td|to score \d+\+ touchdowns)$/.test(market)) return "touchdowns";
  return market.replace(/\d+\+/g, "n+").replace(/^n\+\s+/, "").replace(/^made threes$/, "threes");
}

function legClearKey(bet) {
  const text = `${(bet && bet.label) || ""} ${(bet && bet.market) || ""}`;
  if (/\byard reception\b/i.test(text)) return "";
  const plus = text.match(/(\d+(?:\.\d+)?)\s*\+/);
  const over = text.match(/\bover\s+(\d+(?:\.\d+)?)/i);
  let need = null;
  if (plus) need = Number(plus[1]);
  else if (over) {
    const n = Number(over[1]);
    if (Math.abs((n % 1) - 0.5) < 0.01) need = Math.round(n + 0.5);
  }
  return Number.isFinite(need) ? `over|${need}` : "";
}

function legDropTwins(rows, betOf) {
  const seen = new Set();
  return (rows || []).filter((row) => {
    const key = legClearKey(betOf(row));
    if (!key || seen.has(key)) return !key;
    seen.add(key);
    return true;
  });
}

function legLineFind(key) {
  const old = parlayLeg.get(key);
  const board = legSwapBoard();
  if (!old || !board) return [];
  const person = legSwapPerson(key, "line");
  if (!person) return legGameFind(key);
  const stat = (bet) => legSwapStat(person, bet);
  const under = (bet) => /\bunder\b/i.test(bet.label || "");
  const num = (bet) => Number((String(bet.label || "").replace(person.name, "").match(/\d+(?:\.\d+)?/) || String(bet.market || "").match(/\d+(?:\.\d+)?/) || [])[0]) || (stat(bet) === "touchdowns" ? 1 : 0);
  const seen = new Set(), same = (bet) => bet.label === old.label && bet.market === old.market;
  const rows = (person.bets || []).filter((bet) => {
    const id = `${bet.label}|${bet.market}`;
    if (bet.match !== old.match || bet.kickoff !== old.kickoff || stat(bet) !== stat(old) || under(bet) !== under(old) || !Number(bet.odds) || seen.has(id)) return false;
    if (!same(bet) && parlayLeg.has(parlayKey(bet))) return false;
    seen.add(id);
    return true;
  }).map((bet) => ({ person, bet, now: same(bet) })).sort((a, b) => num(a.bet) - num(b.bet));
  return legDropTwins(rows, (row) => row.bet);
}

function legGameWhat(bet) {
  const market = String(bet.market || "");
  const rest = String(bet.label || "").split(/\s+—\s+/)[0].replace(/^[^:]*:\s*/, "").trim();
  if (/^moneyline$/i.test(market)) return `${rest} to win`.trim();
  return /^(over|under)(\s+[\d.]+)?$/i.test(rest) ? `${rest} ${market.replace(/^alternate\s+/i, "").toLowerCase()}`.trim() : rest;
}

function legGameChoices(key) {
  const old = parlayLeg.get(key);
  const board = legSwapBoard();
  if (!old || !board) return [];
  const kindOf = (bet) => {
    const market = String(bet.market || "");
    if (/quarter|half|1st|2nd|3rd|4th|alternate|special/i.test(market)) return "";
    if (/^moneyline$/i.test(market)) return "money";
    if (/^spread$/i.test(market)) return "spread";
    if (/^total$/i.test(market)) return "total";
    return "";
  };
  const seen = new Set(), rows = [];
  (board.people || []).filter((one) => one.kind === "team").forEach((team) => (team.bets || []).forEach((bet) => {
    const kind = kindOf(bet);
    if (!kind || bet.match !== old.match || (old.kickoff && bet.kickoff && bet.kickoff !== old.kickoff) || !Number(bet.odds)) return;
    const id = kind === "spread" ? `spread|${String(bet.label || "").replace(/\s+spread.*/i, "").trim()}` : kind === "money" ? `money|${String(bet.label || "").trim()}` : `${bet.label}|${bet.market}`;
    if (seen.has(id)) return;
    const same = bet.label === old.label && bet.market === old.market;
    if (!same && parlayLeg.has(parlayKey(bet))) return;
    seen.add(id);
    rows.push({ person: null, bet, now: same, kind });
  }));
  const order = { money: 0, spread: 1, total: 2 };
  return rows.sort((a, b) => Number(b.now) - Number(a.now) || order[a.kind] - order[b.kind] || /\bunder\b/i.test(a.bet.label || "") - /\bunder\b/i.test(b.bet.label || "") || String(a.bet.label).localeCompare(String(b.bet.label)));
}

function legGameFind(key) {
  const old = parlayLeg.get(key);
  const board = legSwapBoard();
  if (!old || !board) return [];
  const fam = (bet) => { const market = String(bet.market || ""); return /^(total|alternate total points?)$/i.test(market) ? "total" : /^(spread|alternate spread)$/i.test(market) ? "spread" : /^moneyline$/i.test(market) ? "money" : ""; };
  const kind = fam(old);
  if (!kind) return [];
  const side = (bet) => (kind === "total" ? "" : String(bet.label || "").replace(/\s[+-]?\d.*$/, "").trim());
  const num = (bet) => Number((String(bet.label || "").match(/[+-]?\d+(?:\.\d+)?/g) || []).pop()) || 0;
  const seen = new Set(), same = (bet) => bet.label === old.label && bet.market === old.market, rows = [];
  (board.people || []).filter((one) => one.kind === "team").forEach((team) => (team.bets || []).forEach((bet) => {
    const id = `${bet.label}|${bet.market}`;
    if (bet.match !== old.match || bet.kickoff !== old.kickoff || fam(bet) !== kind || side(bet) !== side(old) || !Number(bet.odds) || seen.has(id)) return;
    if (!same(bet) && parlayLeg.has(parlayKey(bet))) return;
    seen.add(id);
    rows.push({ person: null, bet, now: same(bet) });
  }));
  return rows.sort((a, b) => /\bunder\b/i.test(a.bet.label || "") - /\bunder\b/i.test(b.bet.label || "") || num(a.bet) - num(b.bet));
}

function legKindFind(key) {
  const old = parlayLeg.get(key);
  const board = legSwapBoard();
  if (!old || !board) return [];
  const person = legSwapPerson(key, "kind");
  if (!person) return [];
  const stat = (bet) => legSwapStat(person, bet);
  const want = legSwapChance(old.odds), best = new Map();
  (person.bets || []).forEach((bet) => {
    if (bet.match !== old.match || bet.kickoff !== old.kickoff || stat(bet) === stat(old) || parlayLeg.has(parlayKey(bet))) return;
    const chance = legSwapChance(bet.odds);
    if (!chance) return;
    const gap = Math.abs(chance - want), had = best.get(stat(bet));
    if (!had || gap < had.gap) best.set(stat(bet), { person, bet, gap });
  });
  return [...best.values()].sort((a, b) => a.gap - b.gap);
}

function legWhoFind(key) {
  const person = parlayPick.get(key.replace(/^who:/, ""));
  if (!person) return [];
  const mine = [...parlayLeg.values()].find((bet) => typeof legOwns === "function" ? legOwns(person, bet) : String(bet.label || "").startsWith(person.name));
  const want = mine ? legSwapChance(mine.odds) : legSwapChance(-110), best = new Map();
  (person.bets || []).forEach((bet) => {
    const chance = legSwapChance(bet.odds);
    if (!chance || parlayLeg.has(parlayKey(bet))) return;
    const group = `${legSwapStat(person, bet)}|${/\bunder\b/i.test(bet.label || "")}|${bet.match}|${bet.kickoff}`;
    const gap = Math.abs(chance - want), had = best.get(group), rec = typeof scriptRecAll !== "undefined" && scriptRecAll.has(`${bet.label}|${bet.market}`);
    if (!had || (rec && !had.rec) || (rec === had.rec && gap < had.gap)) best.set(group, { person, bet, gap, rec });
  });
  const rank = ({ bet, rec }) => (typeof shotWantHit === "function" && shotWantHit(person, bet) ? -8 : 0) + (rec ? -4 : 0) + (/^(1st|2nd|3rd|4th)\s+(qtr|half|quarter)\b|\b(first \d+ minutes|each quarter|first basket)\b/i.test(String(bet.market || "").replace(person.name, "").replace(/^\s*-\s*/, "")) ? 2 : 0) + (/\bunder\b/i.test(bet.label || "") ? 1 : 0);
  return [...best.values()].sort((a, b) => rank(a) - rank(b) || a.gap - b.gap);
}

function legSwapTrade(key, person, bet) {
  const old = parlayLeg.get(key);
  if (!old) return;
  const next = parlayKey(bet);
  const keepHist = typeof legHistOpen !== "undefined" && legHistOpen.has(key);
  legSwapOpen.delete(key);
  legSwapDrill.delete(key);
  const owned = typeof legOwner !== "undefined" ? legOwner.get(key) : "";
  parlayLeg.delete(key);
  if (typeof legOwner !== "undefined") legOwner.delete(key);
  parlayLeg.set(next, bet);
  if (person && person.name && typeof legOwner !== "undefined") legOwner.set(next, person.name);
  if (person && !parlayPick.has(person.key)) parlayPick.set(person.key, person);
  [...parlayPick.entries()].forEach(([pick, who]) => { const was = String(old.label || "").startsWith(who.name) || owned === who.name; const left = [...parlayLeg.values()].some((row) => typeof legOwns === "function" ? legOwns(who, row) : String(row.label || "").startsWith(who.name)); if (was && !left) parlayPick.delete(pick); });
  if (keepHist) {
    legHistOpen.delete(key);
    legHistOpen.add(next);
    if (typeof legHistBox !== "undefined") {
      const box = legHistBox.get(key);
      if (box) box.remove();
      legHistBox.delete(key);
    }
  }
  if (typeof legMoreOpen !== "undefined" && legMoreOpen.has(key)) { legMoreOpen.delete(key); legMoreOpen.add(next); }
  if (typeof legMenuKey !== "undefined" && legMenuKey === key) legMenuKey = next;
  paintParlay();
}

function legSwapAdd(person, bet) {
  const live = document.querySelector("#desk-glass-in .find-teams .find-match:not(.find-game-shut)");
  const name = (bet && bet.match) || (live && live.dataset.parlayMatch) || window.parlayGameWatch || "";
  const stay = !!(name && (live || window.parlayGameWatch));
  if (stay && typeof parlayGameHold === "function") parlayGameHold(name);
  parlayLeg.set(parlayKey(bet), bet);
  if (person && person.name && typeof legOwner !== "undefined") legOwner.set(parlayKey(bet), person.name);
  if (person && !parlayPick.has(person.key)) parlayPick.set(person.key, person);
  paintParlay();
  if (stay && typeof parlayGameRelease === "function") parlayGameRelease();
}

function legSwapClose(key) {
  legSwapOpen.delete(key);
  legSwapDrill.delete(key);
  legSwapPaint();
}

function legIsRec(bet) {
  return typeof scriptRecAll !== "undefined" && scriptRecAll.has(`${bet.label}|${bet.market}`);
}

function legRecFind(key, mode) {
  const person = legSwapPerson(key, mode);
  if (!person) return [];
  const old = mode === "who" ? null : parlayLeg.get(key);
  const wantMatch = old ? old.match : "", wantKick = old ? old.kickoff : "";
  const seen = new Set(), rows = [];
  (person.bets || []).forEach((bet) => {
    if (!Number(bet.odds)) return;
    if (old && (bet.match !== wantMatch || bet.kickoff !== wantKick)) return;
    const same = !!(old && bet.label === old.label && bet.market === old.market);
    if (!legIsRec(bet) && !same) return;
    if (!same && parlayLeg.has(parlayKey(bet))) return;
    const id = `${bet.label}|${bet.market}`;
    if (seen.has(id)) return;
    seen.add(id);
    rows.push({ person, bet, now: same });
  });
  return rows.sort((a, b) => Number(b.now) - Number(a.now) || Number(a.bet.odds) - Number(b.bet.odds) || legSwapWhat(a.person, a.bet).localeCompare(legSwapWhat(b.person, b.bet)));
}

function legSwapCatKey(person, bet) {
  return legSwapStat(person, bet);
}

function legSwapCatSay(person, bet) {
  const raw = String(legSwapStat(person, bet) || "").replace(/\bn\+\b/g, "").trim();
  if (raw === "player to record a n+ yard reception") return "Long reception";
  return raw.replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\bTds\b/g, "TDs") || "Prop";
}

function legSwapRoster() {
  const board = legSwapBoard();
  const live = (board && board.people) || [];
  const week = typeof findParts !== "undefined" && findParts.week && findParts.week.data;
  const extra = week && typeof unpackFind === "function" ? unpackFind(week) : [];
  if (!extra.length) return live;
  const seen = new Set(live.map((person) => person.key || person.name));
  return live.concat(extra.filter((person) => person && !seen.has(person.key || person.name)));
}

const legSwapWeekWait = new Set();

function legSwapWeekAsk(key) {
  if (!key || typeof loadFind !== "function") return false;
  const part = typeof findParts !== "undefined" && findParts.week;
  if (part && part.data) return false;
  if (legSwapWeekWait.has(key)) return true;
  legSwapWeekWait.add(key);
  const job = part && part.pending ? part.pending : loadFind("week");
  Promise.resolve(job).then(() => { if (typeof legSwapPaint === "function") legSwapPaint(); }).catch(() => legSwapWeekWait.delete(key));
  return true;
}

const profileBetWho = new Map();
window.profileBetWho = profileBetWho;

function legSwapPerson(key, mode) {
  if (mode === "who") {
    const id = key.replace(/^who:/, "");
    const pick = parlayPick.get(id) || profileBetWho.get(id) || null;
    if (!pick) return null;
    const full = legSwapRoster().find((one) => one.kind === "player" && one.name === pick.name);
    return full || pick;
  }
  const old = parlayLeg.get(key);
  if (!old) return null;
  const people = legSwapRoster();
  const owned = typeof legOwner !== "undefined" ? legOwner.get(key) : "";
  const label = String(old.label || "");
  const named = people.filter((one) => one.kind === "player" && one.name && (one.name === owned || label.startsWith(one.name))).sort((a, b) => b.name.length - a.name.length);
  const hit = named.find((one) => (one.bets || []).some((bet) => bet.match === old.match)) || named[0] || null;
  if (!hit || !(hit.bets || []).some((bet) => bet.match === old.match)) legSwapWeekAsk(key);
  return hit;
}

function legSwapSaid(key, mode) {
  if (mode === "who") {
    const person = legSwapPerson(key, mode);
    return person ? person.name : "Props";
  }
  const old = parlayLeg.get(key);
  if (!old) return "";
  const person = legSwapPerson(key, mode);
  return person ? legSwapWhat(person, old) : legGameWhat(old);
}

function legCatFind(key, mode) {
  const person = legSwapPerson(key, mode);
  if (!person) return [];
  const old = mode === "who" ? null : parlayLeg.get(key);
  const wantMatch = old ? old.match : "", wantKick = old ? old.kickoff : "";
  const nowCat = old ? legSwapCatKey(person, old) : "";
  const best = new Map();
  (person.bets || []).forEach((bet) => {
    if (!Number(bet.odds)) return;
    if (old && (bet.match !== wantMatch || bet.kickoff !== wantKick)) return;
    if (!old && parlayLeg.has(parlayKey(bet))) return;
    const cat = legSwapCatKey(person, bet), same = !!(old && bet.label === old.label && bet.market === old.market);
    const had = best.get(cat), rec = typeof scriptRecAll !== "undefined" && scriptRecAll.has(`${bet.label}|${bet.market}`);
    if (!had) best.set(cat, { person, bet, cat, now: cat === nowCat, count: 1, rec: !!rec, same });
    else {
      had.count += 1;
      if (same) { had.bet = bet; had.same = true; had.now = true; }
      else if (!had.same && rec && !had.rec) { had.bet = bet; had.rec = true; }
    }
  });
  return [...best.values()]
    .filter((row) => mode === "who" || row.now || row.count > 1)
    .sort((a, b) => Number(b.now) - Number(a.now) || b.count - a.count || legSwapCatSay(a.person, a.bet).localeCompare(legSwapCatSay(b.person, b.bet)));
}

function legCatLines(key, mode, cat) {
  const person = legSwapPerson(key, mode);
  if (!person || !cat) return [];
  const old = mode === "who" ? null : parlayLeg.get(key);
  const wantMatch = old ? old.match : "", wantKick = old ? old.kickoff : "";
  const stat = String(cat).includes("|") ? cat.slice(0, cat.lastIndexOf("|")) : cat;
  const num = (bet) => Number((String(bet.label || "").replace(person.name, "").match(/\d+(?:\.\d+)?/) || String(bet.market || "").match(/\d+(?:\.\d+)?/) || [])[0]) || (stat === "touchdowns" ? 1 : 0);
  const seen = new Set(), rows = [];
  (person.bets || []).forEach((bet) => {
    const id = `${bet.label}|${bet.market}`;
    if (!Number(bet.odds) || seen.has(id)) return;
    if (old && (bet.match !== wantMatch || bet.kickoff !== wantKick)) return;
    if (legSwapStat(person, bet) !== stat) return;
    const same = !!(old && bet.label === old.label && bet.market === old.market);
    if (!same && parlayLeg.has(parlayKey(bet))) return;
    seen.add(id);
    rows.push({ person, bet, now: same });
  });
  return rows.sort((a, b) => num(a.bet) - num(b.bet) || /\bunder\b/i.test(a.bet.label || "") - /\bunder\b/i.test(b.bet.label || ""));
}

function legUsualNorm(stat) {
  return String(stat || "").toLowerCase().replace(/\byards\b/g, "yds").replace(/\s+/g, " ").trim();
}

function legUsualOrder(person) {
  const sport = String(((person.bets || []).find((bet) => bet.sport) || {}).sport || person.sport || "").toUpperCase();
  const pos = String((person && person.pos) || (typeof quickAddPersonPos === "function" ? quickAddPersonPos(person) : "") || "").toUpperCase();
  if (/NHL|HOCKEY/.test(sport)) return pos === "G" ? ["saves", "goals against"] : ["shots on goal", "shots", "goals", "assists", "points", "anytime goal scorer"];
  if (/NBA|NCAAB|WNBA|BASKET/.test(sport)) return ["points", "rebounds", "assists", "threes", "pts + reb + ast"];
  if (pos === "QB") return ["passing tds", "passing yds", "touchdowns", "rushing yds", "passing + rushing yds"];
  if (pos === "RB" || pos === "FB") return ["rushing yds", "touchdowns", "receptions", "receiving yds", "rushing attempts", "rushing + receiving yds"];
  if (pos === "WR" || pos === "TE") return ["receptions", "receiving yds", "touchdowns", "player to record a n+ yard reception", "rushing yds"];
  if (pos === "K" || pos === "PK") return ["kicking points", "field goals made", "extra points made"];
  if (/^(LB|ILB|OLB|MLB|DT|DE|DL|NT|EDGE|CB|S|FS|SS|DB)$/.test(pos)) return ["player to record a sack", "tackles"];
  return ["touchdowns", "receiving yds", "receptions", "rushing yds", "passing yds"];
}

function legUsualSide(stat) {
  const text = legUsualNorm(stat);
  return /\b(1st|2nd|3rd|4th)\s+(qtr|quarter|half)\b/.test(text) || /^(anytime|any time)\s/.test(text) || /^(1st|first|last|second|third|most)\b/.test(text);
}

function legUsualFind(key, mode) {
  const rows = legCatFind(key, mode);
  if (!rows.length) return [];
  const person = rows[0].person;
  const order = legUsualOrder(person);
  const rank = new Map(order.map((name, at) => [name, at]));
  const sport = String(((person.bets || []).find((bet) => bet.sport) || {}).sport || person.sport || "").toUpperCase();
  const foot = !/NBA|NCAAB|WNBA|NHL|HOCKEY|MLB/.test(sport);
  const hit = (row) => rank.has(legUsualNorm(row.cat));
  const ranked = rows.filter(hit).sort((a, b) => rank.get(legUsualNorm(a.cat)) - rank.get(legUsualNorm(b.cat)));
  const rest = rows.filter((row) => !hit(row) && !(foot && legUsualSide(row.cat))).sort((a, b) => b.count - a.count || legSwapCatSay(a.person, a.bet).localeCompare(legSwapCatSay(b.person, b.bet)));
  return ranked.concat(rest).slice(0, 5);
}

function legSwapBox(key, mode) {
  const box = document.createElement("div");
  box.className = "find-tray-swap";
  box.dataset.key = key;
  const cats = mode === "who" || mode === "kind";
  const usedRec = !!(cats && legSwapRec);
  const recRows = usedRec ? legRecFind(key, mode) : null;
  const usual = !!(usedRec && recRows && !recRows.length);
  const drill = cats && (!usedRec || usual) ? legSwapDrill.get(key) || "" : "";
  const top = document.createElement("div");
  top.className = "find-swap-top";
  const title = document.createElement("b");
  title.className = "find-swap-name";
  title.textContent = mode === "swap" ? "Swaps" : mode === "line" ? "Numbers" : "Props";
  top.append(title);
  const said = legSwapSaid(key, mode);
  if (said && mode !== "swap") {
    const hold = document.createElement("span");
    hold.className = "find-swap-held";
    hold.textContent = mode === "who" ? said : `Selected · ${said}`;
    top.append(hold);
  }
  if (cats) {
    const label = document.createElement("label");
    label.className = "find-swap-rec";
    const check = document.createElement("input");
    check.type = "checkbox";
    check.checked = legSwapRec;
    const saveRec = () => {
      legSwapRec = check.checked;
      try { localStorage.setItem("legSwapRec", legSwapRec ? "1" : "0"); } catch (error) {}
      if (legSwapRec) legSwapDrill.delete(key);
      legSwapPaint();
    };
    label.addEventListener("click", (event) => event.stopPropagation());
    check.addEventListener("click", (event) => event.stopPropagation());
    check.addEventListener("change", saveRec);
    label.append(check, document.createTextNode("Show Recommended"));
    top.append(label);
  }
  const shut = document.createElement("button");
  shut.type = "button";
  shut.className = "find-swap-x";
  shut.textContent = "Close";
  shut.setAttribute("aria-label", "Close");
  shut.addEventListener("click", () => legSwapClose(key));
  top.append(shut);
  box.append(top);
  if (drill) {
    const back = document.createElement("button");
    back.type = "button";
    back.className = "find-swap-back";
    const person = legSwapPerson(key, mode), sample = person && (person.bets || []).find((bet) => legSwapCatKey(person, bet) === drill);
    back.textContent = `◂ ${sample ? legSwapCatSay(person, sample) : "Props"}`;
    back.addEventListener("click", () => { legSwapDrill.delete(key); legSwapPaint(); });
    box.append(back);
  }
  let rows, listMode = mode;
  if (cats && drill) { rows = legCatLines(key, mode, drill); listMode = "line"; }
  else if (usedRec && !usual) { rows = recRows; listMode = "line"; }
  else if (usual) { rows = legUsualFind(key, mode); listMode = "cat"; }
  else if (cats) { rows = legCatFind(key, mode); listMode = "cat"; }
  else rows = mode === "line" ? legLineFind(key) : legSwapFind(key);
  if ((mode === "kind" || mode === "line") && !legSwapPerson(key, mode) && !rows.some((row) => !row.now)) {
    const game = legGameChoices(key);
    if (game.some((row) => !row.now)) { rows = game; listMode = "line"; }
  }
  if (typeof trayLockEdit === "function" && (mode === "line" || mode === "kind")) trayLockEdit(box, key);
  if (!rows.length || (mode === "swap" && !rows.some((row) => !row.now))) {
    const none = document.createElement("p");
    none.textContent = legSwapWeekWait.has(key) ? "Looking up the rest of the week." : usedRec ? "No recommended props for this player in this game." : mode === "who" ? "FanDuel has no props posted for this player." : mode === "line" || listMode === "line" ? "FanDuel has no other numbers on this prop." : mode === "kind" || listMode === "cat" ? "FanDuel has no other props for this player in this game." : "No recommended bet in this game sits at this price.";
    box.append(none);
    return box;
  }
  rows.forEach((row) => {
    const { person, bet, now, cat, count } = row;
    const price = Number(bet.odds);
    const go = document.createElement("button");
    go.type = "button";
    go.className = now ? "find-swap-go now" : "find-swap-go";
    if (listMode === "cat") {
      go.title = now ? "Selected prop" : "Pick a number";
      go.innerHTML = [`<i class="prop">${esc(legSwapCatSay(person, bet))}</i>`, count > 1 && `<i class="pct">${esc(`${count} lines`)}</i>`, now && `<i class="held">Selected</i>`].filter(Boolean).join("");
      go.addEventListener("click", () => { legSwapDrill.set(key, cat); legSwapPaint(); });
    } else {
      go.title = now ? "Selected · in the parlay" : mode === "who" ? "Add to the parlay" : mode === "line" || (listMode === "line" && !usedRec) ? "Change to this number" : mode === "kind" || usedRec ? "Change to this prop" : `Trade this leg for ${person.name}`;
      go.innerHTML = [`<i class="px">${esc(price > 0 ? `+${price}` : String(price))}</i>`, typeof findPct === "function" && findPct(price) && `<i class="pct">${esc(findPct(price))}</i>`, mode === "swap" && `<i class="who">${esc(person.name)}</i>`, `<i class="prop">${esc(person ? legSwapWhat(person, bet) : legGameWhat(bet))}</i>`, now && `<i class="held">Selected</i>`].filter(Boolean).join("");
      const proof = person && bet.sport === "NBA" && typeof proofOf === "function" && proofOf(person.name, bet.market, bet.label, bet.odds);
      const rec = typeof scriptRecPill === "function" && scriptRecPill(bet);
      if (rec) go.append(rec);
      if (proof) go.append(proofPill(proof));
    }
    const line = document.createElement("div");
    line.className = "find-swap-row";
    line.append(go);
    if (listMode !== "cat") {
      go.addEventListener("click", () => {
        if (now) { legSwapClose(key); return; }
        if (mode === "who") {
          const put = (fresh) => {
            legSwapOpen.delete(key);
            legSwapDrill.delete(key);
            document.querySelectorAll(".find-profile > .find-tray-swap").forEach((node) => { if (node.dataset.key === key) node.remove(); });
            if (fresh && parlayLeg.size && typeof saveNew === "function") saveNew();
            legSwapAdd(person, bet);
            if (typeof parlayOpenTray === "function") parlayOpenTray();
          };
          if (parlayLeg.size) {
            box.querySelectorAll(".desk-rec-ask").forEach((node) => node.remove());
            const ask = document.createElement("span");
            ask.className = "desk-rec-ask";
            ask.innerHTML = `<i>You have a bet open.</i><span role="button" tabindex="0" data-bet-go="add">Add to this bet</span><span role="button" tabindex="0" data-bet-go="new">Start a new bet</span>`;
            ask.addEventListener("click", (event) => {
              const goAsk = event.target.closest("[data-bet-go]");
              if (!goAsk) return;
              event.preventDefault();
              event.stopPropagation();
              ask.remove();
              put(goAsk.dataset.betGo === "new");
            });
            line.append(ask);
            return;
          }
          put(false);
          return;
        }
        legSwapTrade(key, person, bet);
      });
    }
    if (!now && listMode !== "cat" && mode !== "who") {
      const add = document.createElement("button");
      add.type = "button";
      add.className = "find-swap-add";
      add.title = "Add to the parlay";
      add.setAttribute("aria-label", "Add to the parlay");
      add.addEventListener("click", () => legSwapAdd(person, bet));
      line.append(add);
    }
    box.append(line);
  });
  return box;
}

let betActs = 1;
try {
  if (localStorage.getItem("betActsVer") === "2") {
    const saved = Number(localStorage.getItem("betActs"));
    if (Number.isFinite(saved)) betActs = Math.max(0, Math.min(5, Math.round(saved)));
  } else {
    localStorage.setItem("betActsVer", "2");
    localStorage.setItem("betActs", "1");
  }
} catch (error) {}
const legActsPick = new Map();

function legActsOf(line) {
  const key = line && line.dataset.key;
  if (key && legActsPick.has(key)) return legActsPick.get(key);
  return betActs;
}

function legActsBar(line) {
  if (!line || line.querySelector(":scope > .leg-acts")) return;
  const level = legActsOf(line);
  line.dataset.acts = String(level);
  const bar = document.createElement("label");
  bar.className = "leg-acts";
  bar.innerHTML = `<span>Less</span><input type="range" min="0" max="5" step="1" value="${level}" aria-label="Show more of this leg"><span>More</span>`;
  const box = bar.querySelector("input");
  line.append(bar);
  if (typeof rowSlide === "function") rowSlide(box);
  bar.addEventListener("click", (event) => event.stopPropagation());
  const remember = () => {
    const next = Math.max(0, Math.min(5, Math.round(Number(box.value) || 0)));
    if (line.dataset.key) legActsPick.set(line.dataset.key, next);
    line.dataset.acts = String(next);
  };
  const show = () => {
    remember();
    if (typeof legSwapPaint === "function") legSwapPaint();
    if (typeof legHistPaint === "function") legHistPaint();
    if (typeof legMenuPaint === "function") legMenuPaint();
  };
  box.addEventListener("input", show);
  box.addEventListener("change", remember);
}

function betActsSync() {
  window.betActsNow = betActs;
  if (typeof legSwapOpen === "undefined") return;
  document.querySelectorAll(".find-tray .find-chose[data-key]").forEach((line) => {
    const key = line.dataset.key;
    if (!key || typeof parlayLeg === "undefined" || !parlayLeg.has(key)) return;
    const level = legActsOf(line);
    line.dataset.acts = String(level);
    if (level === 5) legSwapOpen.set(key, "swap");
    else if (line.dataset.swapHeld === "1" && legSwapOpen.get(key) === "swap") legSwapOpen.delete(key);
    line.dataset.swapHeld = level === 5 ? "1" : "";
  });
}

function betSeekTools(box, line) {
  const acts = box.querySelector(".find-profile-acts");
  if (!acts) return;
  let tools = acts.querySelector(".find-seek-tools");
  if (!tools) {
    tools = document.createElement("span");
    tools.className = "find-seek-tools";
    acts.append(tools);
  }
  [["find-leg-seek", "Search"], ["find-leg-hist", "History"], ["find-leg-to", "Add"], ["find-out", "Remove this leg"]].forEach(([cls, label]) => {
    if (tools.querySelector(`button.${cls}`)) return;
    if (!line.querySelector(`button.${cls}`)) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = cls;
    button.title = label;
    button.setAttribute("aria-label", label);
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const live = line.querySelector(`button.${cls}`);
      if (live) live.click();
    });
    tools.append(button);
  });
}

function betActsSeek() {
  const keep = new Set();
  document.querySelectorAll(".find-tray .find-chose[data-key]").forEach((line) => {
    if (legActsOf(line) !== 2) return;
    const who = line.querySelector("span i.who");
    const name = who ? who.textContent : "";
    if (!name || !line.dataset.key) return;
    keep.add(line.dataset.key);
    let box = line.nextElementSibling;
    if (!box || !box.classList.contains("bet-acts-seek")) {
      box = document.createElement("div");
      box.className = "bet-acts-seek";
      line.after(box);
    }
    if (!(box.dataset.who === name && box.querySelector(".find-profile"))) {
      box.dataset.who = name;
      const person = typeof legSeekPerson === "function" ? legSeekPerson(name) : null;
      const board = line.closest(".find-board");
      if (person && typeof openPlayerPop === "function") openPlayerPop(person, board && board.querySelector(".find-list"), null, null, box);
    }
    if (!box.querySelector(":scope > .find-seek-name")) {
      const title = document.createElement("b");
      title.className = "find-seek-name";
      title.textContent = "Search";
      box.prepend(title);
    }
    betSeekTools(box, line);
  });
  document.querySelectorAll(".find-tray .bet-acts-seek").forEach((node) => {
    const line = node.previousElementSibling;
    if (!line || !keep.has(line.dataset.key)) node.remove();
  });
}

function betActsApply() {
  document.querySelectorAll(".find-tray").forEach((tray) => {
    const say = tray.querySelector(":scope > .find-say");
    if (say && !say.querySelector(".bet-acts")) {
      const bar = document.createElement("label");
      bar.className = "bet-acts";
      bar.innerHTML = `<span>Less</span><input type="range" min="0" max="5" step="1" value="${betActs}" aria-label="Show more of the leg tools"><span>More</span>`;
      const box = bar.querySelector("input");
      if (typeof rowSlide === "function") rowSlide(box);
      const remember = (event) => {
        betActs = Math.max(0, Math.min(5, Math.round(Number(event.target.value) || 0)));
        window.betActsNow = betActs;
        legActsPick.clear();
        document.querySelectorAll(".find-tray").forEach((node) => { node.dataset.acts = String(betActs); });
        document.querySelectorAll(".find-tray .find-chose[data-key]").forEach((line) => {
          line.dataset.acts = String(betActs);
          const input = line.querySelector(".leg-acts input");
          if (input) input.value = String(betActs);
        });
        document.querySelectorAll(".find-say .bet-acts input").forEach((other) => { if (other !== event.target) other.value = String(betActs); });
      };
      const show = (event) => {
        remember(event);
        if (typeof legSwapPaint === "function") legSwapPaint();
        if (typeof legHistPaint === "function") legHistPaint();
        if (typeof legMenuPaint === "function") legMenuPaint();
      };
      box.addEventListener("input", show);
      box.addEventListener("change", (event) => {
        remember(event);
        try { localStorage.setItem("betActsVer", "2"); localStorage.setItem("betActs", String(betActs)); } catch (error) {}
      });
      const fold = say.querySelector(".find-fold");
      if (fold) fold.before(bar); else say.append(bar);
    }
    tray.dataset.acts = String(betActs);
    tray.querySelectorAll(".find-chose[data-key]").forEach((line) => {
      line.dataset.acts = String(legActsOf(line));
      legActsBar(line);
    });
    tray.querySelectorAll(".find-chose > button").forEach((button) => {
      const say = button.classList.contains("find-leg-seek") ? "Search" : button.classList.contains("find-leg-hist") ? "History" : button.classList.contains("find-leg-to") ? "Add" : button.classList.contains("find-leg-swap") ? "Swap" : "";
      if (say) button.dataset.say = say;
    });
  });
  betActsSeek();
  if (typeof legMenuPaint === "function") legMenuPaint();
}
window.betActsNow = betActs;
window.betActsApply = betActsApply;

function legSwapPaint() {
  betActsSync();
  document.querySelectorAll(".find-tray button.find-leg-hist").forEach((hist) => {
    const key = hist.dataset.key;
    let swap = hist.parentElement.querySelector("button.find-leg-swap");
    if (!swap) {
      swap = document.createElement("button");
      swap.type = "button";
      swap.className = "find-leg-swap";
      swap.dataset.key = key;
      swap.setAttribute("aria-label", "Show other bets at this price");
      hist.after(swap);
    }
    if (!hist.parentElement.querySelector("button.find-leg-more")) {
      const more = document.createElement("button");
      more.type = "button";
      more.className = "find-leg-more";
      more.dataset.key = key;
      more.textContent = "⋯";
      more.setAttribute("aria-label", "More for this leg");
      hist.parentElement.append(more);
    }
    const open = legMoreOpen.has(key), more = hist.parentElement.querySelector("button.find-leg-more");
    hist.parentElement.classList.toggle("acts-open", open);
    more.classList.toggle("on", open);
    more.setAttribute("aria-expanded", String(open));
    const mode = parlayLeg.has(key) ? legSwapOpen.get(key) : "", on = mode === "swap";
    swap.classList.toggle("on", on);
    swap.setAttribute("aria-expanded", String(on));
    swap.title = on ? "Hide the swaps" : "Swap for a bet at the same price";
    const line = hist.closest(".find-chose");
    const prop = line && line.querySelector("span i.prop");
    if (prop) { prop.dataset.key = key; prop.title = mode === "line" ? "Hide the other numbers" : "Change the number"; prop.classList.toggle("on", mode === "line"); }
    const who = line && line.querySelector("span i.who");
    if (who && String((parlayLeg.get(key) || {}).label || "").startsWith(who.textContent)) { who.dataset.key = key; who.title = mode === "kind" ? "Hide the other props" : "Other props for this player"; who.classList.toggle("on", mode === "kind"); }
    document.querySelectorAll(".find-tray .find-tray-swap").forEach((box) => { if (box.dataset.key === key) box.remove(); });
    if (mode && line) { const box = legSwapBox(key, mode); box.dataset.key = key; line.after(box); }
  });
  document.querySelectorAll(".find-tray .find-loose .find-chose[data-key]").forEach((line) => {
    const key = line.dataset.key, mode = parlayLeg.has(key) ? legSwapOpen.get(key) : "";
    const prop = line.querySelector("span i.prop");
    if (prop) { prop.dataset.key = key; prop.title = mode === "line" ? "Hide the other numbers" : "Change the number"; prop.classList.toggle("on", mode === "line"); }
    document.querySelectorAll(".find-tray .find-tray-swap").forEach((box) => { if (box.dataset.key === key) box.remove(); });
    if (mode === "line") { const box = legSwapBox(key, mode); box.dataset.key = key; line.after(box); }
  });
  document.querySelectorAll(".find-tray .find-in button.find-name[data-key]").forEach((name) => {
    const key = `who:${name.dataset.key}`, on = legSwapOpen.get(key) === "who";
    name.classList.toggle("on", on);
    name.setAttribute("aria-expanded", String(on));
    name.title = on ? "Hide his props" : "Show his props";
    document.querySelectorAll(".find-tray .find-tray-swap").forEach((box) => { if (box.dataset.key === key) box.remove(); });
    if (on) { const box = legSwapBox(key, "who"); box.dataset.key = key; name.closest(".find-in").after(box); }
  });
  betActsApply();
  document.querySelectorAll(".find-profile > .find-tray-swap").forEach((box) => {
    const key = box.dataset.key || "";
    if (!key.startsWith("who:") || legSwapOpen.get(key) !== "who") { box.remove(); return; }
    box.replaceWith(legSwapBox(key, "who"));
  });
  if (typeof manageSwapShow === "function") manageSwapShow();
}

const legMoreOpen = new Set();

document.addEventListener("click", (event) => {
  const more = event.target.closest && event.target.closest(".find-tray button.find-leg-more");
  if (!more) return;
  if (legMoreOpen.has(more.dataset.key)) legMoreOpen.delete(more.dataset.key);
  else {
    legMoreOpen.add(more.dataset.key);
    if (typeof legToolsSolo === "function") legToolsSolo(more.dataset.key, "more");
  }
  legSwapPaint();
});

document.addEventListener("click", (event) => {
  const hit = event.target.closest && event.target.closest(".find-tray button.find-leg-swap, .find-tray .find-chose i.prop[data-key], .find-tray .find-chose i.who[data-key], .find-tray .find-in button.find-name[data-key]");
  if (!hit) return;
  const name = hit.matches("button.find-name");
  const key = name ? `who:${hit.dataset.key}` : hit.dataset.key, mode = name ? "who" : hit.matches("i.prop") ? "line" : hit.matches("i.who") ? "kind" : "swap";
  const open = legSwapOpen.get(key) !== mode;
  if (legSwapOpen.get(key) === mode) { legSwapOpen.delete(key); legSwapDrill.delete(key); }
  else {
    legSwapOpen.set(key, mode);
    legSwapDrill.delete(key);
    if (!name && typeof legToolsSolo === "function") legToolsSolo(key, mode === "line" ? "line" : "swap");
  }
  if (open && name) {
    const glass = document.getElementById("desk-glass-in");
    if (glass) glass.scrollTo({ top: 0, behavior: "smooth" });
  }
  legSwapPaint();
  if (typeof legHistPaint === "function") legHistPaint();
  if (typeof legMenuPaint === "function") legMenuPaint();
});

document.addEventListener("click", (event) => {
  if (!legSwapOpen.size) return;
  const keep = event.target.closest && event.target.closest(".find-tray-swap, .find-profile, .find-tray button.find-leg-swap, .find-tray .find-chose i.prop[data-key], .find-tray .find-chose i.who[data-key], .find-tray .find-in button.find-name[data-key]");
  if (keep) return;
  legSwapOpen.clear();
  legSwapDrill.clear();
  legSwapPaint();
  if (typeof legHistPaint === "function") legHistPaint();
  if (typeof legMenuPaint === "function") legMenuPaint();
});

if (typeof paintParlay === "function") {
  const paintParlaySwaps = paintParlay;
  paintParlay = function () { paintParlaySwaps.apply(this, arguments); legSwapPaint(); };
}
