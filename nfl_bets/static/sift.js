/** Filters for a roster parlay list. Props, profit, and parlays close to a winning strategy. */
function winningKeys() {
  const archive = ((window.state && window.state.board && window.state.board.archive) || []);
  const keys = new Set();
  Object.keys(window.CARD_NAMES || {}).forEach((id) => {
    (id === "hits" ? ["five", "four"] : [""]).forEach((part) => {
      const rows = archive.filter((ticket) => ticket.card === id && (!part || (typeof hitsPart === "function" && hitsPart(ticket) === part)));
      const done = rows.filter((ticket) => ticket.result === "won" || ticket.result === "lost");
      if (done.length < 3) return;
      const hit = done.filter((ticket) => ticket.result === "won").length / done.length * 100;
      const needs = rows.map((ticket) => { const implied = Number(ticket.impliedPct); if (Number.isFinite(implied)) return implied; const price = Number(ticket.american); return price > 0 ? (100 / (price + 100)) * 100 : price < 0 ? (Math.abs(price) / (Math.abs(price) + 100)) * 100 : NaN; }).filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
      const need = needs.length ? needs[needs.length >> 1] : NaN;
      if (hit > need) keys.add(part ? `${id}|${part}` : id);
    });
  });
  return keys;
}
function siftParlays(list, pending, count) {
  const boxes = [...list.querySelectorAll(".rec-bet")];
  boxes.forEach((box, index) => { box.dataset.i = String(index); });
  const heading = list.querySelector("h3");
  if (!heading || !boxes.length) return;
  const props = document.createElement("details");
  props.className = "find-roster";
  const summary = document.createElement("summary");
  summary.textContent = "Props";
  props.append(summary);
  const book = new Map();
  boxes.forEach((box) => box.querySelectorAll(".rec-gist").forEach((line) => {
    const who = line.dataset.who;
    const key = line.dataset.key;
    if (!who || !key) return;
    if (!book.has(who)) book.set(who, new Map());
    if (!book.get(who).has(key)) book.get(who).set(key, line.dataset.said || line.textContent);
  }));
  book.forEach((legs, who) => {
    const name = document.createElement("p");
    name.className = "quiet";
    name.textContent = who;
    const names = document.createElement("div");
    names.className = "find-names";
    names.dataset.who = who;
    [...legs.entries()].sort((a, b) => findRank(Number(a[0].split("|").pop())) - findRank(Number(b[0].split("|").pop()))).forEach(([key, said]) => {
      const odds = Number(key.split("|").pop());
      const tag = Number.isFinite(odds) ? (odds > 0 ? `+${odds}` : String(odds)) : "";
      const prop = said.toLowerCase().startsWith(who.toLowerCase()) ? said.slice(who.length).trim() : said;
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.key = key;
      button.textContent = [tag, prop].filter(Boolean).join(" ");
      button.addEventListener("click", () => {
        const on = button.classList.toggle("on");
        button.setAttribute("aria-pressed", on ? "true" : "false");
        apply();
      });
      names.append(button);
    });
    props.append(name, names);
  });
  const money = document.createElement("label");
  money.className = "find";
  const profit = document.createElement("input");
  profit.type = "number";
  profit.min = "0";
  profit.step = "0.5";
  profit.placeholder = "any";
  profit.inputMode = "decimal";
  profit.addEventListener("input", () => apply());
  const word = document.createElement("span");
  word.textContent = "Profit $";
  money.append(word, profit);
  const row = document.createElement("div");
  row.className = "find-roster";
  const strategy = document.createElement("button");
  strategy.type = "button";
  strategy.textContent = "Close to a winner";
  strategy.addEventListener("click", () => {
    const on = strategy.classList.toggle("on");
    strategy.setAttribute("aria-pressed", on ? "true" : "false");
    apply();
  });
  row.append(strategy);
  const said = document.createElement("p");
  said.className = "find-why";
  said.hidden = true;
  const none = document.createElement("p");
  none.className = "quiet";
  none.hidden = true;
  none.textContent = "None of these fit.";
  heading.after(money, row, said, props, none);
  let at = 0;
  const winners = winningKeys();
  const apply = () => {
    const want = Number(profit.value);
    const nearOn = strategy.classList.contains("on");
    const chosen = new Map();
    props.querySelectorAll(".find-names").forEach((names) => {
      const on = [...names.querySelectorAll("button.on")].map((button) => button.dataset.key);
      if (on.length) chosen.set(names.dataset.who, new Set(on));
    });
    const scored = boxes.map((box) => {
      const propOk = [...box.querySelectorAll(".rec-gist")].every((line) => {
        const set = chosen.get(line.dataset.who);
        return !set || set.has(line.dataset.key);
      });
      const won = Number(box.dataset.won);
      const payOk = !(want > 0) || (Number.isFinite(won) && Math.abs(won - want) <= Math.max(1, want * 0.25));
      let rank = null;
      ((box._card && box._card.near) || []).forEach((item) => {
        const key = item.part ? `${item.id}|${item.part}` : item.id;
        if (!winners.has(key)) return;
        const score = (item.fit ? 0 : 50) + Number(item.miss || 0);
        if (rank == null || score < rank) rank = score;
      });
      return { box, propOk, payOk, rank };
    });
    let shown = 0;
    const keptWhy = new Set();
    scored.forEach((row) => {
      const keep = row.propOk && row.payOk && (!nearOn || row.rank != null);
      row.box._rank = row.rank;
      row.box.classList.toggle("find-off", !keep);
      if (!keep) return;
      shown += 1;
      if (nearOn && row.box._why) keptWhy.add(row.box._why);
    });
    const order = (box) => nearOn ? (box._rank == null ? 99 : box._rank) : (want > 0 ? Math.abs(Number(box.dataset.won) - want) : Number(box.dataset.i));
    boxes.filter((box) => !box.classList.contains("find-off")).sort((a, b) => order(a) - order(b) || Number(a.dataset.i) - Number(b.dataset.i)).forEach((box) => list.append(box));
    const n = boxes.length;
    heading.textContent = shown === n ? (n === 1 ? `1 ${count}-leg parlay` : `${n} ${count}-leg parlays`) : `${shown} of ${n} ${count}-leg parlays`;
    const picks = props.querySelectorAll("button.on").length;
    summary.textContent = picks ? `Props, ${picks} picked` : "Props";
    if (nearOn) { said.hidden = !keptWhy.size; said.textContent = [...keptWhy].join(" "); }
    none.textContent = nearOn ? "None of these are close to a winning strategy." : "None of these fit.";
    none.hidden = shown !== 0 || (nearOn && at < pending.length && !(want > 0) && !chosen.size);
  };
  apply();
  const stamp = markFind.stamp;
  const reasons = new Set();
  const step = () => {
    if (stamp !== markFind.stamp || !list.isConnected) return;
    const end = Math.min(at + 30, pending.length);
    for (; at < end; at += 1) {
      const near = rosterNear(pending[at][1]);
      pending[at][0]._card = pending[at][1];
      pending[at][0]._why = near;
      pending[at][0].classList.toggle("find-near", !!near);
      if (near) reasons.add(near);
    }
    if (!strategy.classList.contains("on")) { said.hidden = !reasons.size; said.textContent = [...reasons].join(" "); }
    if (strategy.classList.contains("on")) apply();
    if (at < pending.length) setTimeout(step, 30);
  };
  if (pending.length) setTimeout(step, 0);
}
const PROP_KINDS = [[/\b(?:pts?|points?).{0,16}(?:rebs?|rebounds?).{0,16}(?:asts?|assists?)\b/, "PRA"], [/\b(?:pts?|points?).{0,16}(?:rebs?|rebounds?)\b/, "Pts + Reb"], [/\b(?:pts?|points?).{0,16}(?:asts?|assists?)\b/, "Pts + Ast"], [/\b(?:rebs?|rebounds?).{0,16}(?:asts?|assists?)\b/, "Reb + Ast"], [/rush\w* \+ receiv|receiv\w* \+ rush|rush\w* and receiv|receiv\w* and rush/, "Rushing and receiving yards"], [/pass\w* \+ rush|rush\w* \+ pass|pass\w* and rush|rush\w* and pass/, "Passing + rushing yards"], [/receiving touchdowns?|rec(?:eiving)? touchdowns?/, "Receiving touchdowns"], [/rushing touchdowns?|rush touchdowns?/, "Rushing touchdowns"], [/passing touchdowns?|pass touchdowns?/, "Passing touchdowns"], [/touchdowns?|anytime touchdown/, "Touchdowns"], [/receiving yards?|rec(?:eiving)? yards?/, "Receiving yards"], [/rushing yards?|rush yards?/, "Rushing yards"], [/passing yards?|pass yards?/, "Passing yards"], [/rushing attempts?|carries/, "Rushing attempts"], [/passing attempts?/, "Passing attempts"], [/completions?/, "Completions"], [/interceptions?/, "Interceptions"], [/receptions?/, "Receptions"], [/home runs?/, "Home runs"], [/stolen bases?/, "Stolen bases"], [/strikeouts?/, "Strikeouts"], [/\brbis?\b/, "RBIs"], [/\bruns?\b/, "Runs"], [/\bhits?\b/, "Hits"], [/made threes|threes?|3pt|three pointers?/, "Threes"], [/rebounds?/, "Rebounds"], [/assists?/, "Assists"], [/steals?/, "Steals"], [/blocks?/, "Blocks"], [/points?|\bpts?\b/, "Points"], [/shots on goal|shots?/, "Shots"], [/saves?/, "Saves"], [/goals?/, "Goals"], [/tackles?/, "Tackles"], [/sacks?/, "Sacks"]];
function propKind(text) {
  const low = String(text || "").toLowerCase().replace(/\byds\b/g, "yards").replace(/\btds\b/g, "touchdowns").replace(/\btd\b/g, "touchdown");
  const hit = PROP_KINDS.find(([re]) => re.test(low));
  return hit ? hit[1] : "Other";
}
function kindOn(list) { const on = list && list.querySelector(".find-kinds button.on"); return !!(on && on.dataset.kind); }
function tdRecWho(name, match) {
  const fold = (text) => typeof plainName === "function" ? plainName(text) : String(text || "").toLowerCase();
  const who = fold(name);
  if (!who) return false;
  const td = (label, market) => {
    const mine = fold(label) === who || fold(label).startsWith(`${who} `) || fold(label).startsWith(who);
    return mine && /touchdown|anytime/i.test(`${label || ""} ${market || ""}`);
  };
  if (match && match.scriptRec) {
    if (match.scriptRec.names && match.scriptRec.names.has(who) && [...(match.scriptRec.bets || [])].some((key) => td(key, key))) return true;
    for (const key of match.scriptRec.bets || []) {
      if (td(key, key)) return true;
    }
  }
  if (typeof scriptRecAll !== "undefined") {
    for (const key of scriptRecAll.keys()) {
      if (td(key, key)) return true;
    }
  }
  if (typeof homeRecs !== "undefined" && homeRecs && Array.isArray(homeRecs.picks)) {
    if (homeRecs.picks.some((pick) => td(pick.label || pick.who || "", pick.market || ""))) return true;
  }
  return false;
}

function paintTdRec(match) {
  if (!match) return;
  match.querySelectorAll(":scope > .find-td .find-td-chip").forEach((chip) => {
    const on = tdRecWho(chip.dataset.who, match);
    chip.classList.toggle("find-td-rec", on);
    let tag = chip.querySelector(".find-td-rec-tag");
    if (on && !tag) {
      tag = document.createElement("i");
      tag.className = "find-td-rec-tag";
      tag.textContent = "Recommended";
      const top = chip.querySelector(".find-td-chip-top");
      if (top) top.append(tag); else chip.prepend(tag);
    } else if (!on && tag) tag.remove();
  });
  const box = match.querySelector(":scope > .find-td");
  if (box) {
    const head = box.querySelector(".find-script-head");
    const n = box.querySelectorAll(".find-td-chip.find-td-rec").length;
    if (head) head.innerHTML = `Touchdowns${n > 0 ? `<i class="find-script-count">${n}</i>` : ""}`;
  }
  if (box && typeof box._showTdChips === "function" && !box._tdChipBusy) box._showTdChips();
}

function paintScores(holder, game, people, list, hits) {
  const isTd = (bet) => { const text = `${bet.label || ""} ${bet.market || ""}`.toLowerCase(); return /anytime touchdown scorer|any time touchdown scorer/.test(text) && !/half|quarter|\b1st\b|first|last|either|\b[23]\+/.test(text); }, shot = (price) => price < 0 ? Math.abs(price) / (Math.abs(price) + 100) : 100 / (price + 100), best = new Map();
  (people || []).forEach((person) => { if (!person || person.kind !== "player") return; (person.bets || []).forEach((bet) => { if (bet.match !== game.match || bet.kickoff !== game.kickoff || !isTd(bet)) return; const price = Number(bet.odds); if (!price) return; const chance = shot(price); const had = best.get(person.name); if (!had || chance > had.chance) best.set(person.name, { person, chance, odds: price }); }); });
  const picked = [...best.values()].sort((a, b) => b.chance - a.chance);
  if (!picked.length) return;
  const box = document.createElement("details"); box.className = "find-score find-td find-team-bets"; box.open = true; box.style.gridColumn = "1 / -1";
  const title = document.createElement("summary"); title.innerHTML = `<b class="find-script-head">Touchdowns</b>`;
  const note = document.createElement("div"); note.className = "find-td-note";
  const paintNote = (team) => {
    const lines = new Map();
    picked.forEach((row) => {
      const extra = teamTd(people, row.person.name, game.match, game.kickoff).replace(/^\n/, "");
      if (!extra) return;
      const key = extra.replace(/, \d+% of those passes go to an RB$/, "");
      if (!lines.has(key) || /go to an RB/.test(extra)) lines.set(key, extra);
    });
    const rows = [...lines.values()].filter((line) => { const nick = line.split(" ")[0]; return !team || String(team).endsWith(nick); });
    note.replaceChildren(...rows.map((text) => Object.assign(document.createElement("p"), { textContent: text })));
  };
  const filter = document.createElement("label");
  filter.className = "find-td-filter";
  filter.innerHTML = `<input type="checkbox" checked> Recommended only`;
  filter.addEventListener("click", (event) => event.stopPropagation());
  const recOnly = filter.querySelector("input");
  const names = document.createElement("div"); names.className = "find-td-list";
  const empty = Object.assign(document.createElement("p"), { className: "find-td-empty quiet", hidden: true, textContent: "No recommended touchdowns in this game yet." });
  paintNote(); loadZone(people, names);
  const match = [...holder.querySelectorAll(".find-match")].pop();
  if (people && people.zoneJob) people.zoneJob.then(() => { if (note.isConnected) paintNote((((match && match.querySelector(".find-side-go.on")) || {}).textContent || "").split(",")[0].trim()); });
  const openPlayer = (person, from) => { if (typeof showCardInGame === "function" && showCardInGame(from || names, person)) return; const board = holder.closest(".find-board"); const roster = board && board.querySelector(":scope > .find-roster"); showFind(list, hits, person, roster, people || (board && board.people) || [], false, "Touchdowns"); };
  picked.forEach((row) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "find-td-chip";
    button.dataset.who = row.person.name;
    const price = Number(row.odds) > 0 ? `+${row.odds}` : String(row.odds);
    const pay = findCash(row.odds);
    button.innerHTML = `<span class="find-td-chip-top"><b>${esc(row.person.name)}</b></span><span class="find-td-chip-meta"><i class="px">${esc(price)}</i><i class="pct">${Math.round(row.chance * 100)}%</i>${pay ? `<i class="pay">$5 wins $${esc(pay)}</i>` : ""}</span>`;
    button.hidden = true;
    button.addEventListener("click", () => openPlayer(row.person, button));
    names.append(button);
  });
  const link = document.createElement("button");
  link.type = "button";
  link.className = "find-all-td";
  link.textContent = "See every NFL player most likely to score a touchdown";
  link.addEventListener("click", () => {
    const board = holder.closest(".find-board") || (list && list.closest(".find-board"));
    if (typeof startTdGo === "function") startTdGo(board, people);
    else openTdPage(list, people || (board && board.people) || [], hits);
  });
  box.append(title, filter, note, names, empty);
  if (String(game.sport || "").toUpperCase() === "NFL") box.append(link);
  if (match) {
    const bets = match.querySelector(":scope > .find-bets");
    const four = match.querySelector(":scope > .find-four");
    const script = match.querySelector(":scope > .find-script:not(.find-bets)");
    if (bets) bets.after(box);
    else if (four && four.parentElement === match) four.after(box);
    else if (script) script.after(box);
    else match.append(box);
    paintTdRec(match);
  } else holder.append(box);
  let chipBusy = false;
  const showChips = () => {
    if (chipBusy) return;
    chipBusy = true;
    box._tdChipBusy = true;
    try {
      const team = (((match && match.querySelector(".find-side-go.on")) || {}).textContent || "").split(",")[0].trim();
      paintNote(team);
      paintTdRec(match);
      const rows = [...names.querySelectorAll(".find-td-chip")];
      const panel = match && [...match.querySelectorAll(".find-side")].find((node) => !node.hidden);
      const everyone = match && match.querySelector(":scope > .find-everyone");
      const rosterRoot = (panel && !panel.hidden && panel) || everyone || null;
      const have = rosterRoot && [...rosterRoot.querySelectorAll(".find-roster .find-names button, .find-roster .find-names span, .find-roster .find-chip")].map((node) => (typeof plainName === "function" ? plainName((node.firstElementChild || node).textContent.replace(/, out$/, "")) : ""));
      const onTeam = (button) => {
        const who = typeof plainName === "function" ? plainName(button.dataset.who) : button.dataset.who;
        if (!team) return true;
        if (have && have.length) return have.some((name) => name === who || name.startsWith(`${who} `) || who.startsWith(`${name} `));
        const person = picked.find((row) => (typeof plainName === "function" ? plainName(row.person.name) : row.person.name) === who);
        const club = person && (person.person.team || "");
        return club && (typeof plainName === "function" ? plainName(team) === plainName(club) || plainName(team).endsWith(` ${plainName(club)}`) || plainName(club).endsWith(plainName(team).split(/\s+/).pop()) : String(team).endsWith(club));
      };
      const teamRows = rows.filter(onTeam);
      const recs = teamRows.filter((button) => button.classList.contains("find-td-rec"));
      rows.forEach((button) => { button.hidden = true; });
      const show = (recOnly.checked && recs.length ? recs : teamRows).slice(0, 8);
      show.forEach((button) => { button.hidden = false; });
      empty.hidden = show.length > 0;
    } finally {
      box._tdChipBusy = false;
      chipBusy = false;
    }
  };
  recOnly.addEventListener("change", showChips);
  box._showTdChips = showChips;
  showChips();
  if (match) {
    match.addEventListener("click", (event) => { if (event.target.closest(".find-side-go")) showChips(); });
    // Only watch roster fills — observing the whole match re-entered on our own chip updates and froze the page.
    const watch = match.querySelector(":scope > .find-everyone, :scope > .find-body") || match;
    new MutationObserver(() => { if (match.querySelector(".find-side-go.on")) showChips(); }).observe(watch, { childList: true, subtree: true });
  }
}
window.paintTdRec = paintTdRec;

function openTdFocus(board) {
  board.querySelectorAll(".find-tray:not([hidden])").forEach((tray) => {
    if (tray.classList.contains("find-shut")) return;
    tray.classList.add("find-shut");
    tray.classList.remove("find-edit");
    const edit = tray.querySelector("button.find-edit");
    if (edit) { edit.textContent = "Edit props"; edit.classList.remove("on"); }
    const fold = tray.querySelector("button.find-fold");
    if (fold && typeof parlayLeg !== "undefined") {
      const n = parlayLeg.size || parlayPick.size, word = parlayLeg.size || !parlayPick.size ? "leg" : "player";
      fold.textContent = `Show ${n} ${word}${n === 1 ? "" : "s"} ▾`;
    }
  });
  window.saveGone = true;
  document.querySelectorAll(".find-saved").forEach((box) => box.classList.add("find-saved-gone"));
}

function openTdPage(list, people, hits, game, team, spanWhen) {
  const board = list && list.closest(".find-board"); if (!board) return; openTdFocus(board); board.classList.add("find-td-on"); document.querySelectorAll(".find-tips").forEach((node) => node.remove()); const span = board.querySelector(".find-span"); if (span) { span.classList.add("find-picked"); const go = span.querySelector(".find-games-go"); if (go) go.hidden = false; span.querySelectorAll(".find-games").forEach((node) => { node.open = false; }); } const holder = board.querySelector(".find-teams"); if (holder) holder.replaceChildren(); if (hits) hits.replaceChildren(); list.replaceChildren(); list.classList.remove("find-only-on"); list.classList.add("find-td-board"); const tdSpan = game ? "" : (spanWhen === "week" ? "week" : "today"); if (tdSpan) board.querySelectorAll(".find-games").forEach((node) => node.classList.toggle("find-on", node.dataset.span === tdSpan)); const tdGames = (span) => { if (typeof loadedGames !== "function") return []; if (span !== "week") return loadedGames(people, span) || []; const seen = new Set(), rows = []; [...(loadedGames(people, "today") || []), ...(loadedGames(people, "week") || [])].forEach((row) => { const key = `${row.match}|${row.kickoff}`; if (seen.has(key)) return; seen.add(key); rows.push(row); }); return rows; }; const slateKeys = tdSpan ? new Set(tdGames(tdSpan).map((row) => `${row.match}|${row.kickoff}`)) : null;
  const skip = /half|quarter|\b1st\b|first|last|either|\b[23]\+|each quarter|each half/, shot = (price) => price < 0 ? Math.abs(price) / (Math.abs(price) + 100) : 100 / (price + 100), kindOf = (bet) => { const text = `${bet.label || ""} ${bet.market || ""}`.toLowerCase().replace(/\btds\b/g, "touchdowns").replace(/\btd\b/g, "touchdown"); const market = String(bet.market || "").toLowerCase(); if (market === "to score 2+ touchdowns") return "2 Anytime TDs"; if (market === "to score 3+ touchdowns") return "3 Anytime TDs"; if (skip.test(text)) return ""; if (/anytime touchdown scorer|any time touchdown scorer/.test(text)) return "Anytime TD"; return ""; }, books = new Map();
  (people || []).forEach((person) => { if (!person || person.kind !== "player") return; (person.bets || []).forEach((bet) => { if (String(bet.sport || "").toUpperCase() !== "NFL" || (slateKeys && !slateKeys.has(`${bet.match}|${bet.kickoff}`))) return; const kind = kindOf(bet), price = Number(bet.odds); if (!kind || !price) return; const chance = shot(price), here = !!(game && bet.match === game.match && bet.kickoff === game.kickoff), book = books.get(kind) || new Map(); books.set(kind, book); const had = book.get(person.name); if (here) { if (!had || !had.here || chance > had.chance) book.set(person.name, { person, chance, odds: price, match: bet.match, kickoff: bet.kickoff, here: true }); } else if (!had) book.set(person.name, { person, chance, odds: price, match: bet.match, kickoff: bet.kickoff, here: false }); else if (!had.here && chance > had.chance) { had.chance = chance; had.odds = price; had.match = bet.match; had.kickoff = bet.kickoff; } }); });
  if (tdSpan === "today" && !(books.get("Anytime TD") && books.get("Anytime TD").size)) {
    const reopen = (live) => { if (list.isConnected) openTdPage(list, live || board.people || people, hits, game, team, "week"); };
    const wait = document.createElement("p");
    wait.className = "find-empty";
    wait.textContent = "Looking up…";
    list.append(wait);
    if (typeof loadFind !== "function") { reopen(); return; }
    loadFind("week").then((more) => {
      if (!board.isConnected) return;
      const live = board.people || people || [];
      if (more && Array.isArray(more.people)) {
        const seen = new Map(live.map((person) => [person.key, person]));
        more.people.forEach((person) => {
          const have = seen.get(person.key);
          if (!have) { live.push(person); seen.set(person.key, person); return; }
          const ids = new Set((have.bets || []).map((bet) => `${bet.label}|${bet.odds}|${bet.match}`));
          (person.bets || []).forEach((bet) => { if (!ids.has(`${bet.label}|${bet.odds}|${bet.match}`)) have.bets.push(bet); });
        });
        board.people = live;
        if (board.people.games) board.people.games = null;
      }
      reopen(live);
    }).catch(() => reopen());
    return;
  }
  const head = document.createElement("h3"); const picks = document.createElement("div"); picks.className = "find-hits find-td-picks"; const allBox = document.createElement("div"); allBox.className = "find-td-all find-td-page"; const teamsBar = document.createElement("div"); teamsBar.className = "find-td-teams"; teamsBar.hidden = true; let clubs = new Map(); let few; let clubPick = team || "";
  const teamState = () => ({ allBox, few, clubs, people, getPick: () => clubPick, setPick: (name) => { clubPick = name || ""; }, filterRows });
  const refreshTeams = () => { list._tdTeamState = teamState(); if (typeof tdPaintTeams === "function") tdPaintTeams(teamsBar, list._tdTeamState); };
  const tagTeams = () => { if (!clubs.size) return; allBox.querySelectorAll("button").forEach((button) => { const who = typeof plainName === "function" ? plainName(button.dataset.who) : ""; const club = clubs.get(who) || ([...clubs].find(([name]) => name.startsWith(`${who} `) || who.startsWith(`${name} `)) || [])[1]; const mine = club ? (!team || (typeof plainName === "function" && plainName(team) === plainName(club))) : (!team && button.dataset.here === "1"); if (club) { button.dataset.club = club; const price = Number(button.dataset.odds); const cash = findCash(price); button.textContent = `${button.dataset.who}, ${club.split(/\s+/).pop()}, ${price > 0 ? `+${price}` : price}, ${button.dataset.chance}%${cash ? `, $5 profits ${cash}` : ""}`; delete button.dataset.dressed; } button.classList.toggle("on", mine); }); refreshTeams(); };
  const tdShutMore = () => {
    allBox.querySelectorAll("button.td-open").forEach((node) => node.classList.remove("td-open"));
    allBox.querySelectorAll(".td-more").forEach((node) => node.remove());
    if (few) few.querySelectorAll(".rec-bet.open").forEach((card) => card.classList.remove("open"));
  };
  const tdToggleMore = (button, row, kind) => {
    const open = button.classList.contains("td-open");
    tdShutMore();
    if (open) return;
    button.classList.add("td-open");
    const more = document.createElement("div");
    more.className = "td-more";
    const tds = String(button.dataset.tds || "").replace(/^\n/, "").trim();
    const gameLine = [row.match || button.dataset.match || "", tds].filter(Boolean).join(" · ");
    if (gameLine) {
      const tip = document.createElement("p");
      tip.className = "td-more-game";
      tip.textContent = gameLine;
      more.append(tip);
    }
    const mark = document.createElement("span");
    mark.hidden = true;
    more.append(mark);
    if (typeof paintCard === "function") paintCard(more, mark, row.person);
    const hit = typeof profileTdBet === "function" ? profileTdBet(row.person, kind, { match: row.match, kickoff: row.kickoff, odds: row.odds }) : null;
    if (hit) {
      const acts = document.createElement("span");
      acts.className = "td-more-acts";
      const betIt = document.createElement("button");
      betIt.type = "button";
      betIt.className = "find-profile-bet";
      const on = typeof parlayKey === "function" && typeof parlayLeg !== "undefined" && parlayLeg.has(parlayKey(hit.bet));
      betIt.textContent = on ? "In the parlay" : (typeof betOnSay === "function" ? betOnSay(row.person) : "Bet on him");
      betIt.disabled = on;
      betIt.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (betIt.disabled) return;
        if (typeof profileAskPut === "function") profileAskPut(acts, hit);
        else if (typeof profileBetPut === "function") profileBetPut(hit, false);
      });
      acts.append(betIt);
      more.append(acts);
    }
    (button.closest(".td-pick-wrap") || button).after(more);
  };
  const paint = (kind) => { head.textContent = kind === "Anytime TD" ? "Most likely to score an anytime touchdown" : kind === "2 Anytime TDs" ? "Most likely to score 2 anytime touchdowns" : "Most likely to score 3 anytime touchdowns"; allBox.replaceChildren(); const three = books.get("3 Anytime TDs") || new Map(); const rows = [...((books.get(kind) || new Map()).values())].sort((a, b) => b.chance - a.chance); if (!rows.length) { const empty = document.createElement("p"); empty.className = "find-empty"; empty.textContent = `FanDuel has no ${kind.toLowerCase()} touchdown prices up.`; allBox.append(empty); refreshTeams(); return; } rows.forEach((row) => { const button = document.createElement("button"); button.type = "button"; button.dataset.who = row.person.name; button._person = row.person; button.dataset.match = row.match || ""; button.dataset.kickoff = row.kickoff || ""; button.dataset.odds = String(row.odds); button.dataset.chance = String(Math.round(row.chance * 100)); if (row.person.team) button.dataset.club = row.person.team; if (row.here) button.dataset.here = "1"; button.dataset.tds = teamTd(people, row.person.name, row.match, row.kickoff); button.textContent = `${row.person.name}, ${Number(row.odds) > 0 ? `+${row.odds}` : row.odds}, ${Math.round(row.chance * 100)}%${findCash(row.odds) ? `, $5 profits ${findCash(row.odds)}` : ""}`; if (row.here && !team) button.classList.add("on"); if (kind === "Anytime TD" && three.has(row.person.name)) button.dataset.three = "1"; allBox.append(wrapRow(button, row, kind)); }); markTd(allBox); tagTeams(); fillTeam(people, allBox); loadZone(people, allBox); showFew(kind); syncPick(); refreshTeams(); };
  let picking = false;
  const picked = new Map();
  const tools = document.createElement("div");
  tools.className = "find-td-tools";
  const pickBtn = document.createElement("button");
  pickBtn.type = "button";
  pickBtn.className = "find-td-select";
  pickBtn.textContent = "Select multiple";
  const makeBtn = document.createElement("button");
  makeBtn.type = "button";
  makeBtn.className = "find-td-make";
  makeBtn.hidden = true;
  makeBtn.disabled = true;
  makeBtn.textContent = "Make a parlay";
  const syncPick = () => {
    const n = picked.size;
    list.classList.toggle("find-td-picking", picking);
    pickBtn.textContent = picking ? "Cancel" : "Select multiple";
    pickBtn.classList.toggle("on", picking);
    makeBtn.hidden = !picking;
    makeBtn.disabled = n < 2;
    makeBtn.textContent = n < 2 ? "Make a parlay" : `Make a ${n}-leg parlay`;
    [...allBox.querySelectorAll(".td-pick"), ...(few ? few.querySelectorAll(".td-pick") : [])].forEach((box) => {
      const key = box.dataset.key || "";
      box.checked = !!(key && picked.has(key));
    });
  };
  const clearPicks = () => { picked.clear(); [...allBox.querySelectorAll(".td-pick"), ...(few ? few.querySelectorAll(".td-pick") : [])].forEach((box) => { box.checked = false; }); syncPick(); };
  const armPick = (box, hit) => {
    if (!box || !hit || typeof parlayKey !== "function") return;
    const key = parlayKey(hit.bet);
    box.dataset.key = key;
    box.checked = picked.has(key);
    box.addEventListener("click", (event) => event.stopPropagation());
    box.addEventListener("change", () => {
      if (box.checked) {
        if (picked.size >= 8) { box.checked = false; return; }
        const person = hit.person && hit.person.key ? hit.person : { ...hit.person, key: String((hit.person && hit.person.name) || "").toLowerCase() };
        picked.set(key, { person, bet: hit.bet });
      } else picked.delete(key);
      syncPick();
    });
  };
  const wrapRow = (button, row, kind) => {
    const wrap = document.createElement("div");
    wrap.className = "td-pick-wrap";
    const check = document.createElement("input");
    check.type = "checkbox";
    check.className = "td-pick";
    check.setAttribute("aria-label", `Select ${row.person.name}`);
    const hit = typeof profileTdBet === "function" ? profileTdBet(row.person, kind, { match: row.match, kickoff: row.kickoff, odds: row.odds }) : null;
    armPick(check, hit);
    button.addEventListener("click", (event) => {
      if (picking) {
        event.preventDefault();
        event.stopPropagation();
        if (!hit) return;
        check.checked = !check.checked;
        check.dispatchEvent(new Event("change"));
        return;
      }
      tdToggleMore(button, row, kind);
    });
    wrap.append(check, button);
    return wrap;
  };
  pickBtn.addEventListener("click", () => {
    picking = !picking;
    if (!picking) clearPicks();
    else { tdShutMore(); syncPick(); }
  });
  makeBtn.addEventListener("click", () => {
    if (picked.size < 2) return;
    if (typeof parlayLeg !== "undefined" && parlayLeg.size && typeof saveNew === "function") saveNew();
    if (typeof betFromSay === "function") betFromSay("Anytime TDs", true);
    [...picked.values()].forEach(({ person, bet }) => {
      if (typeof parlayLeg === "undefined" || parlayLeg.size >= 8) return;
      if (typeof parlayKey === "function" && parlayLeg.has(parlayKey(bet))) return;
      if (typeof legSwapAdd === "function") legSwapAdd(person, bet);
      else {
        parlayLeg.set(parlayKey(bet), bet);
        if (person && !parlayPick.has(person.key) && parlayPick.size < 8) parlayPick.set(person.key, person);
        if (typeof paintParlay === "function") paintParlay();
      }
    });
    picking = false;
    clearPicks();
    document.querySelectorAll(".find-tray.find-shut").forEach((tray) => {
      const fold = tray.querySelector(".find-fold");
      if (fold) fold.click();
    });
  });
  tools.append(pickBtn, makeBtn);
  const markBest = () => {
    const rows = [];
    [...few.querySelectorAll(".rec-bet")].forEach((card) => {
      card.classList.remove("find-td-best");
      card.querySelectorAll(".find-td-best-tag").forEach((node) => node.remove());
      if (card.hidden) return;
      const who = (card.querySelector(".rec-gist .who") || {}).textContent || "";
      const live = [...allBox.querySelectorAll("button")].find((node) => node.dataset.who === who);
      rows.push({ kind: "few", node: card, chance: Number((live && live.dataset.chance) || 0) });
    });
    [...allBox.querySelectorAll("button")].forEach((button) => {
      const was = button.dataset.best === "1";
      button.classList.remove("find-td-best");
      delete button.dataset.best;
      if (was) delete button.dataset.dressed;
      if (button.hidden) return;
      rows.push({ kind: "btn", node: button, chance: Number(button.dataset.chance || 0) });
    });
    if (!rows.length) return;
    rows.sort((a, b) => b.chance - a.chance);
    const top = rows[0];
    top.node.classList.add("find-td-best");
    if (top.kind === "btn") {
      top.node.dataset.best = "1";
      delete top.node.dataset.dressed;
      if (typeof dressTdRow === "function") dressTdRow(top.node);
    } else {
      const gist = top.node.querySelector(".rec-gist");
      const who = gist && gist.querySelector(".who");
      if (gist && who && !gist.querySelector(".find-td-best-tag")) {
        const tag = document.createElement("i");
        tag.className = "find-td-best-tag";
        tag.textContent = "Best";
        who.after(tag);
      }
    }
  };
  let showPart = () => {};
  const filterRows = () => {
    const fold = (text) => typeof plainName === "function" ? plainName(text) : String(text || "").toLowerCase().trim();
    const clubOk = (button) => {
      if (!clubPick) return true;
      const club = typeof tdButtonClub === "function" ? tdButtonClub(button, clubs, people) : (button.dataset.club || "");
      if (!club) return false;
      return typeof tdClubSame === "function" ? tdClubSame(club, clubPick) : fold(club) === fold(clubPick);
    };
    [...allBox.querySelectorAll("button[data-who]")].forEach((button) => {
      const hide = !clubOk(button);
      button.hidden = hide;
      const wrap = button.closest(".td-pick-wrap");
      if (wrap) wrap.hidden = hide;
    });
    const empty = allBox.querySelector(".find-td-empty");
    if (empty) empty.remove();
    const shown = [...few.querySelectorAll(".rec-bet")].some((card) => !card.hidden) || [...allBox.querySelectorAll("button[data-who]")].some((button) => !button.hidden);
    if (!shown) {
      const say = list.dataset.tdWait === "1" ? "Looking up the touchdowns." : clubPick ? `No touchdowns for ${clubPick.split(/\s+/).pop()} on this slate.` : "No touchdowns on this slate.";
      allBox.append(Object.assign(document.createElement("p"), { className: "find-td-empty find-empty", textContent: say }));
    }
    markBest();
    showPart();
  };
  ["Anytime TD", "2 Anytime TDs", "3 Anytime TDs"].forEach((kind) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = kind;
    if (kind === "Anytime TD") button.classList.add("on");
    button.addEventListener("click", () => {
      picks.querySelectorAll("button").forEach((node) => node.classList.toggle("on", node === button));
      paint(kind);
    });
    picks.append(button);
  });
  const when = document.createElement("div");
  when.className = "find-hits find-td-span";
  if (tdSpan) {
    [["today", "Today"], ["week", "All this week"]].forEach(([id, label]) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      if (tdSpan === id) button.classList.add("on");
      button.addEventListener("click", () => {
        if (tdSpan === id) return;
        const reopen = (live) => openTdPage(list, live || board.people || people, hits, game, team, id);
        if (id !== "week" || typeof loadFind !== "function") { reopen(); return; }
        button.disabled = true;
        button.textContent = "Looking up…";
        loadFind("week").then((more) => {
          if (!board.isConnected) return;
          const live = board.people || people || [];
          if (more && Array.isArray(more.people)) {
            const seen = new Map(live.map((person) => [person.key, person]));
            more.people.forEach((person) => {
              const have = seen.get(person.key);
              if (!have) { live.push(person); seen.set(person.key, person); return; }
              const ids = new Set((have.bets || []).map((bet) => `${bet.label}|${bet.odds}|${bet.match}`));
              (person.bets || []).forEach((bet) => { if (!ids.has(`${bet.label}|${bet.odds}|${bet.match}`)) have.bets.push(bet); });
            });
            board.people = live;
            if (board.people.games) board.people.games = null;
          }
          reopen(live);
        }).catch(() => reopen());
      });
      when.append(button);
    });
  }
  const locks = document.createElement("div");
  locks.className = "find-td-locks";
  locks.hidden = true;
  showPart = () => {
    locks.hidden = true;
    few.hidden = false;
    allBox.hidden = false;
    tools.hidden = false;
    picks.hidden = false;
    head.hidden = false;
    when.hidden = false;
  };
  few = document.createElement("div");
  few.className = "find-td-all find-td-page find-td-few";
  let fewKey = "";
  let fewPicks = [];
  const showFew = (kind) => {
    const apply = (picks) => {
      (picks || []).forEach((pick) => {
        if (!pick || !pick.edge) return;
        const live = [...allBox.querySelectorAll("button")].find((node) => node.dataset.who === pick.name);
        if (!live) return;
        live.dataset.rec = "1";
        live.classList.add("find-td-rec");
        delete live.dataset.dressed;
        if (typeof dressTdRow === "function") dressTdRow(live);
      });
    };
    if (kind !== "Anytime TD") { list.dataset.tdWait = ""; few.replaceChildren(); fewKey = ""; locks.replaceChildren(); filterRows(); return; }
    if (typeof tdLockShow === "function") tdLockShow(locks);
    const rows = [...allBox.querySelectorAll("button[data-who]")].map((button) => ({ name: button.dataset.who, odds: Number(button.dataset.odds), match: button.dataset.match || "", kickoff: button.dataset.kickoff || "" }));
    const key = rows.map((row) => `${row.name}|${row.odds}`).join(",");
    if (!rows.length) { list.dataset.tdWait = ""; fewPicks = []; filterRows(); return; }
    if (key === fewKey) {
      if (list.dataset.tdWait !== "1") apply(fewPicks);
      filterRows();
      return;
    }
    fewKey = key;
    few.replaceChildren();
    let cached = null;
    try { cached = JSON.parse(sessionStorage.getItem(`td-few-edge:${key}`) || "null"); } catch (error) {}
    if (cached && Array.isArray(cached.picks) && Date.now() - Number(cached.at) < 10 * 60 * 1000) {
      list.dataset.tdWait = "";
      fewPicks = cached.picks;
      apply(fewPicks);
      filterRows();
      syncPick();
      refreshTeams();
      return;
    }
    list.dataset.tdWait = "1";
    filterRows();
    fetch("/api/choose", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ list: "few", rows }) }).then((res) => res.json()).then((data) => {
      const picks = data && Array.isArray(data.picks) ? data.picks : [];
      if (picks.length) { try { sessionStorage.setItem(`td-few-edge:${key}`, JSON.stringify({ at: Date.now(), picks })); } catch (error) {} }
      if (!few.isConnected || fewKey !== key) return;
      fewPicks = picks;
      apply(picks);
    }).catch(() => {}).finally(() => {
      if (!few.isConnected || fewKey !== key) return;
      list.dataset.tdWait = "";
      filterRows();
      syncPick();
      refreshTeams();
    });
  };
  list.append(head, ...(when.childElementCount ? [when] : []), picks, tools, teamsBar, locks, few, allBox); syncPick();
  list._tdTeamState = teamState();
  paint("Anytime TD");
  const glass = document.getElementById("desk-glass-in");
  if (glass && !list.closest(".find-start-td-page")) glass.scrollTop += head.getBoundingClientRect().top - glass.getBoundingClientRect().top - 8;
  if (!game) return;
  const sides = (String(game.match || "").includes(" @ ") ? String(game.match).split(" @ ") : String(game.match || "").split(" v ").reverse()).map((side) => side.replace(/\s*\([^)]*\)/g, "").trim()).filter(Boolean);
  Promise.all(sides.map((name) => fetch("/api/choose", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ list: "roster", name, sport: game.sport || "NFL" }) }).then((res) => res.json()).then((data) => (data.players || []).forEach((row) => { if (typeof plainName === "function") clubs.set(plainName(row && row.name || row), name); })).catch(() => {}))).then(() => { if (allBox.isConnected) tagTeams(); });
}

function teamTd(people, name, match, kickoff) { const fold = (text) => typeof plainName === "function" ? plainName(text) : String(text || "").toLowerCase(); if (people && !people.tdBook) { const who = new Map(), line = new Map(); (people || []).forEach((person) => { if (!person || person.kind !== "team") return; (person.bets || []).forEach((bet) => { const market = String(bet.market || ""), spot = `${bet.match}|${bet.kickoff}`; if (/td scorer$|to score a td$/i.test(market)) { const player = fold(bet.label); if (player.split(" ").length > 1 && !/defense|special/.test(player)) who.set(`${player}|${spot}`, person.name); } if (/total points$/i.test(market) && /\bover\s+\d/i.test(bet.label)) { const num = Number((String(bet.label).match(/\bover\s+(\d+(?:\.\d+)?)/i) || [])[1]); if (num) line.set(`${fold(person.name)}|${spot}`, num); } }); }); people.tdBook = { who, line }; } const book = people && people.tdBook; if (!book) return ""; const want = fold(name), spot = `${match}|${kickoff}`; let club = book.who.get(`${want}|${spot}`); if (!club) { for (const [key, value] of book.who) { if (!key.endsWith(`|${spot}`)) continue; const player = key.slice(0, key.length - spot.length - 1); if (player.startsWith(`${want} `) || want.startsWith(`${player} `)) { club = value; break; } } } const num = club && book.line.get(`${fold(club)}|${spot}`); if (!club) return ""; const zoneRow = people.zone && people.zone[fold(club)]; const isBack = zoneRow && Array.isArray(people.backs) && people.backs.some((name) => name === want || name.startsWith(`${want} `) || want.startsWith(`${name} `)); const back = isBack && zoneRow.back != null ? `, ${zoneRow.back}% of those passes go to an RB` : ""; const zone = zoneRow ? `, ${zoneRow.plays} red zone plays a game, ${zoneRow.pass}% pass, ${zoneRow.run}% run${back}` : ""; if (!num) return zone; const tds = Math.round((num / 7) * 10) / 10; return `\n${club.split(/\s+/).pop()} projected ${Number.isInteger(tds) ? tds : tds.toFixed(1)} TDs${zone}`; }
function markTd(box) { if (!box) return; box.querySelectorAll("button").forEach((button) => button.classList.toggle("find-better", button.dataset.three === "1")); } function fillTeam(people, box) { const fold = (text) => typeof plainName === "function" ? plainName(text) : String(text || "").toLowerCase(); if (people && !people.tdClub) people.tdClub = new Map(); const apply = (button, team) => { if (!team || !button.isConnected) return; button.dataset.club = team; if (people) { if (!people.tdBook) teamTd(people, button.dataset.who, button.dataset.match, button.dataset.kickoff); if (people.tdBook) people.tdBook.who.set(`${fold(button.dataset.who)}|${button.dataset.match}|${button.dataset.kickoff}`, team); const suffix = teamTd(people, button.dataset.who, button.dataset.match, button.dataset.kickoff); if (suffix) button.dataset.tds = suffix; } }; const jobs = []; [...box.querySelectorAll("button")].forEach((button) => { if (!button.dataset.match || /defense/.test(fold(button.dataset.who))) return; const saved = people.tdClub.get(fold(button.dataset.who)); if (saved) { apply(button, saved); return; } if (button.dataset.tds && button.dataset.club) return; jobs.push(fetch("/api/choose", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ list: "club", name: button.dataset.who }) }).then((res) => res.json()).then((data) => { const sides = String(button.dataset.match || "").split(/\s@\s|\sv\s/i).map((side) => fold(side.trim())); const team = ((data && data.clubs) || []).map((club) => club.team).find((team) => sides.some((side) => { const got = fold(team); return got === side || side.endsWith(` ${got}`) || got.endsWith(` ${side}`); })); if (team) people.tdClub.set(fold(button.dataset.who), team); apply(button, team); }).catch(() => {})); }); Promise.all(jobs).then(() => { if (!box.isConnected) return; box.querySelectorAll("button").forEach((button) => button.classList.remove("find-better")); markTd(box); if (typeof tdTeamRefresh === "function") tdTeamRefresh(box); }); } function paintZone(people, box) { if (!people || !people.zone || !box) return; box.querySelectorAll("button").forEach((button) => { if (!button.dataset.who || !button.dataset.match) return; const suffix = teamTd(people, button.dataset.who, button.dataset.match, button.dataset.kickoff); if (!suffix || !/red zone plays/.test(suffix)) return; button.dataset.tds = suffix; }); } function loadZone(people, box) { if (!people) return; const done = () => { if (box.isConnected) paintZone(people, box); }; if (people.zone) { done(); return; } if (!people.zoneJob) people.zoneJob = fetch("/api/choose", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ list: "zone" }) }).then((res) => res.json()).then((data) => { const fold = (text) => typeof plainName === "function" ? plainName(text) : String(text || "").toLowerCase(); const zone = {}; Object.entries((data && data.teams) || {}).forEach(([name, row]) => { zone[fold(name)] = row; }); people.zone = zone; people.backs = ((data && data.backs) || []).map((name) => fold(name)); }).catch(() => { people.zone = {}; }); people.zoneJob.then(done); }
function paintLeagueTd(group, people, list, hits) { const link = document.createElement("button"); link.type = "button"; link.className = "find-all-td"; link.textContent = "Most likely to score a touchdown"; link.addEventListener("click", (event) => { event.preventDefault(); event.stopPropagation(); openTdPage(list, people, hits); }); group.append(link); }
function paintTotal(holder, game, people) {
  const take = (market) => { const rows = []; (people || []).forEach((person) => { if (!person || person.kind !== "team") return; (person.bets || []).forEach((bet) => { if (bet.match !== game.match || bet.kickoff !== game.kickoff || String(bet.market || "").toLowerCase() !== market || rows.some((row) => String(row.label).replace(/\s+spread$/i, "") === String(bet.label).replace(/\s+spread$/i, "") && row.odds === bet.odds)) return; rows.push(bet); }); }); return rows; };
  const sides = (String(game.match || "").includes(" @ ") ? String(game.match).split(" @ ") : String(game.match || "").split(" v ").reverse()).map((side) => side.trim().toLowerCase()), bySide = (rows) => rows.slice().sort((a, b) => sides.findIndex((side) => String(a.label || "").toLowerCase().includes(side)) - sides.findIndex((side) => String(b.label || "").toLowerCase().includes(side)));
  const totals = take("total").filter((bet) => /^(over|under)\b/i.test(bet.label)); const over = totals.find((bet) => /^over\b/i.test(bet.label)); const num = over && (String(over.label).match(/\d+(?:\.\d+)?/) || [])[0]; const under = num && totals.find((bet) => /^under\b/i.test(bet.label) && String(bet.label).includes(num));
  const moneys = bySide(take("moneyline")); const rows = [...bySide(take("spread")), ...moneys, ...[over, under].filter(Boolean)]; if (!rows.length) return;
  const favorite = moneys.reduce((best, bet) => Number(bet.odds) < Number(best.odds) ? bet : best, moneys[0]); const called = favorite && moneys.filter((bet) => Number(bet.odds) === Number(favorite.odds)).length === 1; const box = document.createElement("div"); box.className = "find-score find-lines"; if (called) { const call = document.createElement("p"); call.className = "find-pick"; const said = document.createElement("span"); said.innerHTML = `${esc(String(favorite.label || "").replace(/\s+moneyline$/i, ""))} are projected to win <i class="pct">${esc(findPct(Number(favorite.odds)))}</i>`; const acts = document.createElement("span"); acts.className = "find-pick-acts"; const jump = (want) => { const match = call.closest(".find-match"); const target = match && (want === "players" ? match.querySelector(":scope > .find-everyone") : match.querySelector(":scope > .find-odds.find-team-bets, :scope > .find-stacks.find-team-bets:not(.find-everyone)")); if (!target) return; if (target.matches("details")) target.open = true; const glass = document.getElementById("desk-glass-in"); if (glass && glass.contains(target)) { const tray = document.querySelector(".find-tray:not([hidden])"), stuck = tray && !tray.classList.contains("find-shut") && tray.getClientRects().length ? tray.offsetHeight : 0; glass.scrollTo({ top: glass.scrollTop + target.getBoundingClientRect().top - glass.getBoundingClientRect().top - stuck - 8, behavior: "smooth" }); } else target.scrollIntoView({ block: "start", behavior: "smooth" }); }; [["Player Bets", "players"], ["Team Bets", "teams"]].forEach(([label, want]) => { const go = document.createElement("button"); go.type = "button"; go.className = "find-pick-go"; go.textContent = label; go.addEventListener("click", () => jump(want)); acts.append(go); }); call.append(said, acts); box.append(call); } const fold = document.createElement("details"); fold.className = "find-odds find-team-bets"; fold.open = true; fold.style.gridColumn = "1 / -1"; const title = document.createElement("summary"); title.innerHTML = `<b class="find-script-head">Team bets</b>`; fold.append(title); box.append(fold); if (typeof gameLines === "function") gameLines(fold, game, rows); else rows.forEach((bet) => { const price = Number(bet.odds); const tag = price > 0 ? `+${price}` : String(price); const line = document.createElement("p"); line.className = "rec-gist"; line.innerHTML = `<i class="prop">${esc(bet.label)}</i> <i class="px">${esc(tag)}</i> <i class="pct">${esc(findPct(price))}</i> <i class="pay">${esc(findCash(price) ? `$5 profits ${findCash(price)}` : "")}</i>`; fold.append(line); });
  const match = [...holder.querySelectorAll(".find-match")].pop(); const body = match && match.querySelector(".find-body"); if (match && body) match.insertBefore(box, body); else holder.append(box); const crowd = match && match.querySelector(":scope > .find-stacks.find-team-bets, :scope > .find-everyone"); const call = box.querySelector(".find-pick"); if (crowd && call) { const top = document.createElement("div"); top.className = box.className; top.style.gridColumn = "1 / -1"; top.append(call); crowd.before(top); } if (crowd) { (match.querySelector(":scope > .find-everyone") || crowd).before(fold); if (!box.childElementCount) box.remove(); }
}
function siftKinds(list, preset) {
  const rows = [...list.querySelectorAll(":scope > .rec-bet")];
  if (rows.length < 2) return;
  const counts = new Map();
  rows.forEach((row) => { const kind = row.dataset.kind || "Other"; counts.set(kind, (counts.get(kind) || 0) + 1); });
  const details = document.createElement("details");
  details.className = "find-roster find-kinds";
  details.open = true;
  const summary = document.createElement("summary");
  summary.textContent = "Filter";
  const names = document.createElement("div");
  names.className = "find-names";
  const order = ["Spread", "Moneyline", "Total", "Kicking", ...PROP_KINDS.map((row) => row[1])];
  if (counts.size >= 2) [...counts.keys()].sort((a, b) => (order.indexOf(a) < 0 ? 99 : order.indexOf(a)) - (order.indexOf(b) < 0 ? 99 : order.indexOf(b))).forEach((kind) => {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.kind = kind;
    button.textContent = `${kind} ${counts.get(kind)}`;
    button.addEventListener("click", () => {
      const on = !button.classList.contains("on");
      names.querySelectorAll("button").forEach((node) => { node.classList.remove("on"); node.setAttribute("aria-pressed", "false"); });
      if (on) { button.classList.add("on"); button.setAttribute("aria-pressed", "true"); }
      clearTimeout(siftKinds.timer);
      applyKinds();
    });
    names.append(button);
  });
  const band = document.createElement("div");
  band.className = "find-band";
  const field = (word, placeholder, step, key) => {
    const label = document.createElement("label");
    label.className = "find";
    const span = document.createElement("span");
    span.textContent = word;
    const input = document.createElement("input");
    input.type = "number";
    input.placeholder = placeholder;
    input.step = step;
    input.inputMode = "decimal"; input.dataset.key = key; try { localStorage.removeItem("parlay-band-" + key); } catch (error) {}
    input.addEventListener("input", () => { clearTimeout(siftKinds.timer); if (!input.value.trim()) applyKinds(); else siftKinds.timer = setTimeout(applyKinds, 400); });
    label.append(span, input);
    band.append(label);
    return input;
  };
  const oddsInput = field("Odds", "-150", "1", "odds");
  const pctInput = field("%", "75", "0.1", "pct");
  const cashInput = field("$5 profits", "2", "0.01", "cash"); const propInput = typeof propSeekField === "function" ? propSeekField(band, () => applyKinds()) : null; const wipe = document.createElement("button"); wipe.type = "button"; wipe.className = "find-clear"; wipe.textContent = "Clear"; wipe.addEventListener("click", () => { [oddsInput, pctInput, cashInput, propInput].filter(Boolean).forEach((input) => { input.value = ""; }); ["odds", "pct", "cash"].forEach((key) => { try { localStorage.removeItem("parlay-band-" + key); } catch (error) {} }); applyKinds(); }); band.append(wipe); if (typeof bandPick === "function") bandPick(band);
  const none = document.createElement("p");
  none.className = "quiet";
  none.hidden = true;
  none.textContent = "None of these.";
  const applyKinds = () => {
    const picked = names.querySelector("button.on");
    const kind = picked ? picked.dataset.kind : "";
    const odds = Number(oddsInput.value);
    const pct = Number(pctInput.value);
    const cash = Number(cashInput.value);
    const oddsOn = oddsInput.value.trim() !== "" && Number.isFinite(odds) && odds !== 0;
    const pctOn = pctInput.value.trim() !== "" && Number.isFinite(pct);
    const cashOn = cashInput.value.trim() !== "" && Number.isFinite(cash); const seek = propInput ? propInput.value.trim() : "";
    const on = !!kind || oddsOn || pctOn || cashOn || !!seek;
    if (on) { list.classList.remove("find-only-on"); const show = list.querySelector(".find-show"); if (show) show.textContent = "Show all"; }
    let shown = 0;
    list.querySelectorAll(":scope > .rec-bet").forEach((row) => {
      const price = Number(row.dataset.odds);
      const chance = !price ? 0 : price < 0 ? Math.abs(price) / (Math.abs(price) + 100) * 100 : 100 / (price + 100) * 100;
      const won = !price ? 0 : price < 0 ? 500 / -price : price / 20;
      let hide = false;
      if (kind && (row.dataset.kind || "Other") !== kind) hide = true;
      if (oddsOn) hide = hide || (odds < 0 ? !(price <= odds) : !(price >= odds));
      if (pctOn) hide = hide || chance + 1e-9 < pct;
      if (cashOn) hide = hide || won + 1e-9 < cash; if (seek) hide = hide || !propSeekHit(row, seek);
      row.classList.toggle("find-off", hide);
      if (!hide) shown += 1;
    });
    list.querySelectorAll(":scope > .find-market").forEach((head) => { let node = head.nextElementSibling, any = false; while (node && !node.classList.contains("find-market")) { if (node.classList.contains("rec-bet") && !node.classList.contains("find-off")) any = true; node = node.nextElementSibling; } head.classList.toggle("find-off", on && !any); });
    const bits = [kind, oddsOn ? (odds > 0 ? `+${odds}` : String(odds)) : "", pctOn ? `${pct}%` : "", cashOn ? `$${cash}` : "", seek ? `"${seek}"` : ""].filter(Boolean);
    summary.textContent = bits.length ? `Filter, ${bits.join(", ")}` : "Filter";
    none.hidden = !on || shown > 0;
  };
  if (preset) { const button = [...names.querySelectorAll("button")].find((node) => node.dataset.kind === preset); if (button) { button.classList.add("on"); button.setAttribute("aria-pressed", "true"); } } if ((preset && names.querySelector("button.on")) || oddsInput.value || pctInput.value || cashInput.value) applyKinds();
  details.append(summary, names, band, none); if (window.addFindSort) addFindSort(names, list);
  const heading = list.querySelector("h3");
  if (heading) heading.after(details); else list.prepend(details);
}
function loadHistory(row, name) {
  const button = row.querySelector(":scope > .find-read");
  if (!button || !name) return;
  if (button._read) button._read.abort();
  const stop = new AbortController();
  button._read = stop;
  button.textContent = "Reading the log.";
  const gist = (row.querySelector(".rec-gist") || {}).textContent || "";
  const sport = row.dataset.sport || ((row.querySelector(".leg-league") || {}).textContent || "") || ((gist.split("—")[1] || "").split(",")[0] || "").trim();
  const bet = { label: gist, market: row.dataset.market || "", odds: Number(row.dataset.odds), sport };
  fetch("/api/choose", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ list: "why", name, text: gist, sport, bet }), signal: stop.signal }).then((res) => res.json()).then((data) => { if (button._read !== stop) return; paintRead(row, button, data || {}, name); }).catch((err) => { if (err && err.name === "AbortError") return; if (button.isConnected) paintRead(row, button, { why: "The game log did not load." }, name); });
}
function askRead(row, name) {
  if (row.querySelector(".find-read") || row.querySelector(".find-why")) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "find-why-go find-read";
  button.textContent = "See the history";
  button.addEventListener("click", () => loadHistory(row, name));
  const leg = row.querySelector(".find-leg");
  if (leg) leg.after(button); else row.append(button);
}
function tuckHist(box, open) { if (!box || !box.querySelector(".find-log")) return; if (open) box.classList.add("log-on"); const had = box.querySelector(".find-hist"); if (had) { had.textContent = box.classList.contains("log-on") ? "Hide the history" : "Show the history"; return; } const button = document.createElement("button"); button.type = "button"; button.className = "find-hist"; button.textContent = box.classList.contains("log-on") ? "Hide the history" : "Show the history"; button.addEventListener("click", (event) => { event.preventDefault(); event.stopPropagation(); const on = box.classList.toggle("log-on"); button.textContent = on ? "Hide the history" : "Show the history"; }); box.querySelector(".find-log").before(button); }
window.tuckHist = tuckHist;
const legJobs = []; let legBusy = 0; function pumpLegs() { while (legBusy < 3 && legJobs.length) { legBusy += 1; legJobs.shift()().finally(() => { legBusy -= 1; pumpLegs(); }); } }
function fillLeg(block) { const who = block.dataset.who || "", raw = block.dataset.raw || ""; if (!who || block.querySelector(".find-why, .find-log")) return; const sport = block.dataset.sport || "", odds = Number(block.dataset.odds), bet = { label: raw, market: block.dataset.market || "", odds, sport }; const done = (data) => { const wait = block.querySelector(".find-leg-wait"); if (!wait) return; const said = block.querySelector(".find-why, .find-log, .find-lean") ? "" : (data && data.error) || (findCash(odds) && findPct(odds) ? `$5 profits ${findCash(odds)} at ${odds > 0 ? "+" : ""}${odds}. It has to hit ${findPct(odds)} to break even.` : ""); if (!said) { wait.remove(); return; } wait.className = "find-why"; wait.textContent = said; }; legJobs.push(() => fetch("/api/choose", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ list: "why", name: who, text: raw, sport, bet }), signal: window.AbortSignal && AbortSignal.timeout ? AbortSignal.timeout(30000) : undefined }).then((res) => res.json()).then((data) => { if (!data) return done(null); if (data.why) { const why = document.createElement("p"); why.className = "find-why"; why.textContent = data.why; block.append(why); } if (data.spans) { const log = document.createElement("div"); log.className = "find-log"; data.spans.split(". ").forEach((bit) => { const cut = bit.replace(/\.$/, "").split(", "); const item = document.createElement("span"); const title = document.createElement("b"); title.textContent = cut[0]; item.append(title, document.createTextNode(cut.slice(1).join(", ") || "")); log.append(item); }); block.append(log); } if (data.lean) { const lean = document.createElement("p"); const show = /^(Targets|Carries|Passes) /.test(data.lean); lean.className = show ? "find-why" : "find-dive find-lean"; lean.textContent = data.lean; if (show && block.querySelector(".find-why")) block.querySelector(".find-why").after(lean); else block.append(lean); } tuckHist(block); done(data); }).catch(() => done(null))); pumpLegs(); }
function fillOpen(card) { if (!card) return; const past = card.classList.contains("show-past"); card.querySelectorAll(".find-leg-read:not(.read)").forEach((piece) => { const bet = piece.closest(".rec-bet"); if (bet && bet.classList.contains("rec-was") && !past) return; piece.classList.add("read"); fillLeg(piece); }); }
window.fillOpen = fillOpen;
function paintRead(row, button, data, name) {
  if (data && data.error && !data.why) data = { why: String(data.error) };
  const box = document.createElement("div");
  if (data.why) { const why = document.createElement("p"); why.className = "find-why"; why.textContent = data.why; box.append(why); }
  if (data.spans) {
    const log = document.createElement("div");
    log.className = "find-log";
    data.spans.split(". ").forEach((bit) => { const [label, value] = bit.replace(/\.$/, "").split(", "); const item = document.createElement("span"); const title = document.createElement("b"); title.textContent = label; item.append(title, document.createTextNode(value || "")); log.append(item); });
    box.append(log);
  }
  if (data.lean) { const lean = document.createElement("p"); const show = /^(Targets|Carries|Passes) /.test(data.lean); lean.className = show ? "find-why" : "find-dive find-lean"; lean.textContent = data.lean; if (show && box.querySelector(".find-why")) box.querySelector(".find-why").after(lean); else box.append(lean); }
  if (!box.childNodes.length) { button.textContent = "See the history"; return; }
  tuckHist(box, true); button.replaceWith(box);
}
function parlayHint() {
  return "";
}
function parlayNext(legs, said) {
  const n = legs.length;
  if (!n || n >= 8) return "";
  const odds = legs.map((leg) => Number(leg.odds));
  const chance = (o) => (o < 0 ? Math.abs(o) / (Math.abs(o) + 100) : 100 / (o + 100));
  const probs = odds.map(chance);
  const games = legs.map((leg) => String(leg.match || leg.gameId || ""));
  const split = games.every(Boolean) && new Set(games).size === n;
  const fresh = split || n === 1;
  const blob = (leg) => `${leg.market || ""} ${leg.label || ""} ${leg.runner || ""}`.toLowerCase();
  const yard = legs.every((leg) => /yd|yard/.test(blob(leg)));
  const alt = legs.every((leg) => /\balt\b|\+/.test(blob(leg)));
  const td = legs.every((leg) => /anytime touchdown scorer|any time touchdown scorer/.test(blob(leg)) && !/half|quarter|\b1st\b|first|last|either|\b[23]\+/.test(blob(leg)));
  const nfl = legs.every((leg) => String(leg.sport || "").toUpperCase() === "NFL");
  const shy = legs.some((leg) => /reception/.test(blob(leg)) && Number((blob(leg).match(/(\d+(?:\.\d+)?)/) || [])[1]) >= 4.5);
  const band = (lo, hi) => odds.every((o) => o >= lo && o <= hi);
  const when = legs.map((leg) => { const t = Date.parse(leg.kickoff || ""); if (!Number.isFinite(t)) return null; return { hour: Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" }).format(t)), week: new Date(t).toLocaleDateString("en-US", { timeZone: "America/New_York", weekday: "short" }) }; });
  const timed = when.every(Boolean);
  const side = (leg) => { const text = `${leg.runner || ""} ${leg.label || ""}`; if (/\bover\b/i.test(text) && !/\bunder\b/i.test(text)) return "over"; if (/\bunder\b/i.test(text) && !/\bover\b/i.test(text)) return "under"; return ""; };
  const who = (id, part, name) => (typeof rosterWho === "function" ? rosterWho(id, part, name) : name);
  const ideas = [];
  const cash = { chalk: 1, four: 1, mid3: 1, win4: 1, safe2: 1, weekSafe: 1 };
  const offer = (id, part, name, what) => { const label = who(id, part, name); if (!label || said.includes(label)) return; ideas.push({ id, text: cash[id] ? `Add ${what} and this is built to cash — ${label}.` : `Add ${what} and this parlay would be close to ${label}.` }); };
  if (fresh && n === 1 && probs[0] >= 0.75) offer("safe2", "", "Safe 2-leg, both 75%+", "another leg at 75% or better, from another game,");
  if (fresh && n >= 1 && n <= 3 && band(-700, -400)) offer("chalk", "", "Heavy favorites, one ticket", "another heavy favorite from −700 to −400,");
  if (fresh && n === 1 && odds[0] >= 100 && odds[0] <= 200) offer("plusLegs", "", "+100 to +200 legs", "another leg from +100 to +200, from another game,");
  if (n === 1 && td && nfl) offer("td2", "", "2 NFL players, 1 anytime TD each", "another NFL anytime touchdown, from another game,");
  if (n === 2 && td && nfl) offer("td3", "", "3 NFL players, 1 anytime TD each", "another NFL anytime touchdown, from another game,");
  if (fresh && n === 2 && band(-400, -250)) offer("mid3", "", "3 legs, −250 to −400", "another leg from −250 to −400, from another game,");
  if (fresh && n === 2 && band(-230, -170)) offer("low3", "", "Low-variance 3-leg", "another leg from −230 to −170, from another game,");
  if (fresh && n === 2 && yard && probs.every((c) => c >= 0.75 && c <= 0.85)) offer("yards3", "", "3 yardage legs near 80% each", "another yardage leg near 80%, from another game,");
  if (fresh && n === 2 && alt && probs.every((c) => c >= 0.85)) offer("alt3", "", "Alt lines, 3 legs, 85%+", "another alt line at 85% or better, from another game,");
  const fav = odds.filter((o) => o >= -300 && o <= -120).length, dog = odds.filter((o) => o >= 100 && o <= 220).length;
  if (fresh && n === 2 && fav === 2) offer("mix21", "", "2 favorites and 1 underdog", "an underdog from +100 to +220, from another game,");
  if (fresh && n === 2 && fav === 1 && dog === 1) offer("mix21", "", "2 favorites and 1 underdog", "another favorite from −300 to −120, from another game,");
  if (fresh && n === 3 && band(-300, -150)) offer("win4", "", "4 legs, −150 to −300", "another leg from −150 to −300, from another game,");
  if (fresh && n === 3 && band(-280, -140)) offer("games4", "", "4 legs, 4 different games", "another leg from −280 to −140, from another game,");
  if (n === 3 && yard && !shy && probs.every((c) => Math.abs(c - 0.85) <= 0.05)) offer("four", "", "Four locks near 85%", "another yardage lock near 85%, from another game,");
  if (n === 3 && yard && !shy && probs.every((c) => Math.abs(c - 0.8) <= 0.08)) offer("hits", "four", "Four near 80% each", "another yardage leg near 80%, from another game,");
  if (n === 4 && yard && !shy && probs.every((c) => Math.abs(c - 0.9) <= 0.08)) offer("hits", "five", "Five near 90% each", "another yardage leg near 90%, from another game,");
  if (fresh && timed && (n === 1 || n === 2) && when.every((row) => row.hour < 16) && band(-300, -130)) offer("early3", "", "Early slate, 2 to 3 legs", "another leg before 4:00 PM ET, from −300 to −130, from another game,");
  if (fresh && timed && n === 2 && when.every((row) => row.hour >= 19) && band(-300, -130)) offer("prime3", "", "Prime time, 3 legs", "another leg at 7:00 PM ET or later, from −300 to −130, from another game,");
  if (fresh && timed && n === 3 && when.every((row) => row.week === "Sat" || row.week === "Sun") && band(-260, -140)) offer("weekend4", "", "Weekend special, 4 legs", "another Saturday or Sunday leg from −260 to −140, from another game,");
  const overs = legs.filter((leg) => side(leg) === "over").length, unders = legs.filter((leg) => side(leg) === "under").length;
  if (fresh && n === 3 && overs + unders === 3 && Math.abs(overs - unders) === 1 && band(-220, -110)) offer("ou4", "", "2 overs and 2 unders", `one more ${overs < unders ? "over" : "under"} from −220 to −110, from another game,`);
  const order = ["safe2", "chalk", "mid3", "win4", "four", "td2", "td3", "ou4", "alt3", "yards3", "hits", "mix21", "low3", "plusLegs", "early3", "prime3", "weekend4", "games4"];
  ideas.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  return ideas.length ? ideas[0].text : "";
}
function openLeg(person, key) {
  const board = document.querySelector(".find-board");
  const list = board && board.querySelector(".find-list");
  const hits = board && board.querySelector(":scope > .find-hits:not(.find-tray)");
  const roster = board && board.querySelector(":scope > .find-roster");
  if (!list || !hits || !person) return;
  const heading = list.querySelector("h3");
  const shown = heading && heading.childNodes[0] && heading.childNodes[0].textContent.trim() === person.name;
  if (!shown) showFind(list, hits, person, roster, board.people || []);
  const leg = [...list.querySelectorAll(".find-leg")].find((node) => node.dataset.key === key);
  const row = leg && leg.closest(".rec-bet");
  if (!row) return;
  list.querySelectorAll(".rec-bet.find-open").forEach((node) => node.classList.remove("find-open"));
  row.classList.remove("find-off");
  row.classList.add("find-open");
  const glass = document.getElementById("desk-glass-in");
  const tray = document.querySelector(".find-tray");
  if (glass) {
    if (window.gameScrollQuit) gameScrollQuit(); const quit = new AbortController(), watch = new ResizeObserver(() => align()), stop = () => { quit.abort(); watch.disconnect(); }; ["wheel", "touchstart", "pointerdown", "keydown"].forEach((kind) => window.addEventListener(kind, stop, { passive: true, signal: quit.signal }));
    const align = () => { if (!row.isConnected || quit.signal.aborted) return; const shown = tray && !tray.hidden && tray.getClientRects().length; glass.scrollTop += row.getBoundingClientRect().top - (shown ? tray.getBoundingClientRect().bottom : glass.getBoundingClientRect().top) - 8; const fold = shown && !tray.classList.contains("find-shut") && row.getBoundingClientRect().top < tray.getBoundingClientRect().bottom && tray.querySelector(".find-fold"); if (fold) { fold.click(); if (typeof saveAutoShut !== "undefined") { saveAutoShut.add(tray); saveFoldAt = Date.now(); } requestAnimationFrame(align); } };
    align(); requestAnimationFrame(align); watch.observe(list); setTimeout(stop, 4000);
  }
}
function slimTray() {
  const glass = document.getElementById("desk-glass-in");
  if (!glass) return;
  if (!glass.dataset.slim) { glass.dataset.slim = "1"; glass.addEventListener("scroll", slimTray, { passive: true }); }
  const pad = parseFloat(getComputedStyle(glass).paddingTop) || 0;
  document.querySelectorAll(".find-tray").forEach((tray) => {
    if (tray.hidden || !tray.getClientRects().length) { tray.classList.remove("find-slim", "find-full", "find-flow"); tray.style.maxHeight = ""; tray.style.overflowY = ""; tray.style.overscrollBehavior = ""; return; } const many = tray.querySelectorAll(".find-row").length >= 4 || (typeof parlayLeg !== "undefined" && parlayLeg.size >= 4); const flow = many || tray.scrollHeight > glass.clientHeight - 40; tray.classList.toggle("find-flow", flow); if (flow) { tray.classList.remove("find-slim", "find-full"); tray.style.maxHeight = ""; tray.style.overflowY = ""; tray.style.overscrollBehavior = ""; return; } if (many) { tray.classList.remove("find-slim"); tray.classList.add("find-full"); const room = Math.max(180, glass.clientHeight - Math.max(0, tray.getBoundingClientRect().top - glass.getBoundingClientRect().top) - 8); tray.style.maxHeight = room + "px"; tray.style.overflowY = "auto"; tray.style.overscrollBehavior = ""; return; } tray.classList.remove("find-full"); tray.style.maxHeight = ""; tray.style.overflowY = ""; tray.style.overscrollBehavior = ""; const top = tray.getBoundingClientRect().top - glass.getBoundingClientRect().top - pad;
    const slim = tray.classList.contains("find-slim");
    if (!slim && !tray.classList.contains("find-edit") && glass.scrollTop > 72 && top < 8) tray.classList.add("find-slim");
    else if (slim && glass.scrollTop < 28) tray.classList.remove("find-slim");
  });
}
function paintTrayBuild(tray) {
  const legs = [...parlayLeg.values()];
  const group = [...parlayPick.values()];
  const covered = !group.length || group.every((person) => legs.some((bet) => typeof legOwns === "function" ? legOwns(person, bet) : String(bet.label || "").startsWith(person.name)));
  if (legs.length < 1 || !covered) return;
  const quotedRow = window.parlayOpenId && typeof saveList === "function" && saveList().find((one) => one.id === window.parlayOpenId);
  const quoted = quotedRow && quotedRow.slipOdds && typeof saveSig === "function" && saveSig(quotedRow.legs || []) === saveSig(legs) ? Number(String(quotedRow.slipOdds).replace(/[−–]/g, "-").replace(/[^\d.+-]/g, "")) : NaN;
  const dec = legs.reduce((p, leg) => p * (1 + findRank(leg.odds)), 1);
  const made = dec >= 2 ? Math.round((dec - 1) * 100) : Math.round(-100 / (dec - 1));
  const price = Number.isFinite(quoted) && quoted ? quoted : made;
  const stake = typeof parlayStakeOf === "function" ? parlayStakeOf() : 5;
  const shown = Number.isInteger(stake) ? String(stake) : stake.toFixed(2);
  const cash = findCash(price, stake);
  const line = document.createElement("div");
  line.className = "find-ticket";
  const head = document.createElement("b");
  const tag = price > 0 ? `+${price}` : String(price);
  const seen = new Set(), names = [];
  legs.forEach((bet) => { const who = typeof legName === "function" ? legName(bet) : ""; if (!who || seen.has(who)) return; seen.add(who); names.push(who); });
  head.innerHTML = [tag && `<i class="px">${esc(tag)}</i>`, findPct(price) && `<i class="pct">${esc(findPct(price))}</i>`, cash && `<i class="pay"><button type="button" class="stake" aria-label="Change the bet size">$${esc(shown)}</button> profits ${esc(cash)}</i>`, ((rows) => { const games = rows.map((leg) => String(leg.match || leg.gameId || "")); return games.length > 1 && games.every(Boolean) && new Set(games).size === 1; })(legs) && `<i class="sg">Same game</i>`, typeof gameShortList === "function" && gameShortList(legs) && gameShortList(legs).split(", ").map((game) => `<i class="gm" data-game="${esc(game)}" role="button" title="Open this game">${esc(game)}</i>`).join(""), names.map((name) => `<i class="nm">${esc(name)}</i>`).join("")].filter(Boolean).join("");
  const share = document.createElement("button");
  share.type = "button";
  share.className = "share-bet";
  share.dataset.share = "rec";
  const ticket = { title: `${legs.length}-leg parlay`, american: price, impliedPct: findPct(price), legs };
  share.dataset.shareId = String((window.recTickets = window.recTickets || []).push({ ticket, name: ticket.title }) - 1);
  share.setAttribute("aria-label", "Share this bet");
  line.append(head, share);
  const rows = [...tray.querySelectorAll(".find-row")];
  const name = rows[0] && rows[0].querySelector(".find-in");
  if (rows.length === 1 && name) name.before(line);
  else { const say = tray.querySelector(".find-say"); if (say) say.after(line); else if (name) name.before(line); else tray.append(line); }
}
function builtName(bet) { const runner = String(bet.runner || "").trim(); return runner && String(bet.label || "").startsWith(runner) ? runner : String(bet.label || "").split(/\s+—\s+/)[0].replace(/\s+(\d|over|under).*$/i, "").trim(); }
function dressBuilt(box) {
  if (!box) return;
  let tray = box.querySelector(":scope > .find-tray");
  if (!tray) { tray = document.createElement("div"); tray.className = "find-hits find-tray"; tray.hidden = true; const title = box.querySelector("h2"); if (title) title.after(tray); else box.prepend(tray); }
  if (typeof paintParlay === "function") paintParlay();
  const pile = window.builtPile || [], jobs = [];
  [...box.querySelectorAll(":scope > .rec-bet")].forEach((card) => {
    const legs = ((pile[Number(card.dataset.built)] || {}).legs) || [];
    [...card.querySelectorAll(":scope > span[data-drop]")].forEach((node, index) => {
      const bet = legs[index]; if (!bet) return;
      const key = parlayKey(bet);
      if (![...card.querySelectorAll("button.find-leg")].some((btn) => btn.dataset.key === key)) {
        const go = document.createElement("button"); go.type = "button"; go.className = "find-leg"; go.dataset.key = key; go.textContent = parlayLeg.has(key) ? "In the parlay" : "Add this leg"; if (parlayLeg.has(key)) go.classList.add("on");
        go.addEventListener("click", () => { if (parlayLeg.has(key) || parlayLeg.size >= 8) return; parlayLeg.set(key, bet); const name = builtName(bet); if (name && ![...parlayPick.values()].some((person) => person.name === name) && parlayPick.size < 8) parlayPick.set(name.toLowerCase(), { key: name.toLowerCase(), name, kind: "player", bets: pile.flatMap((row) => row.legs || []).filter((item) => builtName(item) === name) }); paintParlay(); });
        node.after(go);
      }
      if ([...card.querySelectorAll(".find-log")].some((log) => log.dataset.key === key) || !builtName(bet)) return;
      jobs.push(() => fetch("/api/choose", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ list: "why", name: builtName(bet), text: bet.label || "", sport: bet.sport || "", bet }) }).then((res) => res.json()).then((data) => {
        if (!card.isConnected || !data || !data.spans) return;
        const log = document.createElement("div"); log.className = "find-log"; log.dataset.key = key;
        data.spans.split(". ").forEach((bit) => { const cut = bit.replace(/\.$/, "").split(", "); const item = document.createElement("span"); const title = document.createElement("b"); title.textContent = cut[0]; item.append(title, document.createTextNode(cut.slice(1).join(", ") || "")); log.append(item); });
        const go = [...card.querySelectorAll("button.find-leg")].find((btn) => btn.dataset.key === key); (go || node).after(log);
        if (data.lean && !card.querySelector(".find-dive")) { const lean = document.createElement("p"); const show = /^(Targets|Carries|Passes) /.test(data.lean); lean.className = show ? "find-why" : "find-dive find-lean"; lean.textContent = data.lean; if (show) log.before(lean); else log.after(lean); } tuckHist(card);
      }).catch(() => {}));
    });
  });
  const pump = () => { const job = jobs.shift(); if (job) job().finally(pump); };
  pump(); pump(); pump();
}
window.dressBuilt = dressBuilt;
