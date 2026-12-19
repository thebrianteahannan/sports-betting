/** Search the board by player, team, or game. Longest price first. */

const parlayPick = new Map(), parlayLeg = new Map(), legOwner = new Map(), parlayKey = (bet) => [bet.label, bet.odds, bet.match, bet.kickoff].join("|");

function legOwns(person, bet) {
  return !!(person && person.name && bet && (String(bet.label || "").startsWith(person.name) || legOwner.get(parlayKey(bet)) === person.name));
}

function legName(bet) {
  const person = [...parlayPick.values()].find((one) => legOwns(one, bet));
  if (person) return person.name;
  const owned = legOwner.get(parlayKey(bet));
  if (owned) return owned;
  const loose = legLoose(bet), who = String(loose.who || "").trim();
  const game = typeof gameShort === "function" ? gameShort(bet.match) : "";
  return who && who !== game && !who.includes("@") ? who : "";
}

function legLoose(bet) {
  const raw = String(bet.label || "").split(/\s+—\s+/)[0].trim();
  const market = String(bet.market || "").replace(/^alt(?:ernate)?\s+/i, "").trim();
  const game = typeof gameShort === "function" ? gameShort(bet.match) : "";
  if (/^(over|under)(\s+[\d.]+)?$/i.test(raw)) return { who: game, prop: `${raw} ${market}`.trim() };
  const cut = raw.match(/^(.*?)\s+(\d+\+.*|(?:over|under)\b.*|anytime\b.*|first\b.*|to\s+(?:win|score|record)\b.*)$/i);
  const name = cut ? cut[1].trim() : "";
  const words = name.split(/\s+/).filter(Boolean);
  if (name && words.length <= 4 && (words.length >= 2 || /^to\s+win$/i.test(cut[2]))) return { who: name, prop: cut[2].trim() };
  const plain = raw.split(/\s+/).filter(Boolean);
  if (plain.length >= 2 && plain.length <= 3 && !/\d/.test(raw) && !/\b(over|under|moneyline|spread|total)\b/i.test(raw)) return { who: raw, prop: market };
  return { who: game, prop: raw };
}

function paintParlay() {
  [...legOwner.keys()].forEach((key) => { if (!parlayLeg.has(key)) legOwner.delete(key); });
  document.querySelectorAll(".find-roster > button.find-parlay").forEach((node) => { node.hidden = parlayPick.size < 2; node.textContent = parlayPick.size < 2 ? "Build a parlay" : `Build a ${parlayPick.size}-leg parlay`; }); document.querySelectorAll(".find-list button.find-parlay, .find-profile button.find-parlay").forEach((node) => { const on = parlayPick.has(node.dataset.key); node.textContent = on ? "In the parlay" : "Add to the parlay"; node.disabled = on; }); document.querySelectorAll("button.find-leg").forEach((node) => { const on = parlayLeg.has(node.dataset.key); node.classList.toggle("on", on); node.textContent = on ? "In the parlay" : "Add this leg"; });
  document.querySelectorAll(".find-tray").forEach((tray) => {
  tray.replaceChildren();
  tray.hidden = !parlayPick.size && !parlayLeg.size;
  if (tray.hidden) { tray.classList.remove("find-slim", "find-shut"); return; }
  const say = document.createElement("p"); say.className = "find-say"; say.textContent = "THE BET"; const fold = document.createElement("button"); fold.type = "button"; fold.className = "find-fold"; const folded = () => { const n = parlayLeg.size || parlayPick.size, word = parlayLeg.size || !parlayPick.size ? "leg" : "player"; fold.textContent = tray.classList.contains("find-shut") ? `Show ${n} ${word}${n === 1 ? "" : "s"} ▾` : "Hide ▴"; }; folded(); fold.addEventListener("click", () => { const shut = tray.classList.toggle("find-shut"); if (shut) { tray.classList.remove("find-edit"); const edit = tray.querySelector("button.find-edit"); if (edit) { edit.textContent = "Edit props"; edit.classList.remove("on"); } window.savePeek = false; } else if (typeof saveCollapseForBet === "function") saveCollapseForBet(); folded(); if (typeof paintParlay === "function") paintParlay(); }); say.append(fold); tray.append(say); parlayPick.forEach((person) => {
    const row = document.createElement("div"); row.className = "find-row"; const top = document.createElement("div"); top.className = "find-in"; const name = document.createElement("button"); name.type = "button"; name.className = "find-name"; name.textContent = person.name; name.dataset.key = person.key; const out = document.createElement("button"); out.type = "button"; out.className = "find-out"; const bare = ![...parlayLeg.values()].some((bet) => legOwns(person, bet)); out.textContent = bare ? "×" : "Take out"; if (bare) { out.classList.add("find-x"); out.setAttribute("aria-label", `Take out ${person.name}`); } out.addEventListener("click", () => { parlayPick.delete(person.key); [...parlayLeg.entries()].forEach(([key, bet]) => { if (legOwns(person, bet)) { parlayLeg.delete(key); legOwner.delete(key); } }); document.querySelectorAll(".find-names button").forEach((node) => { if (node.textContent === person.name) { node.classList.remove("on"); node.setAttribute("aria-pressed", "false"); } }); paintParlay(); }); top.append(name, out); row.append(top); if (bare) { const hint = document.createElement("button"); hint.type = "button"; hint.className = "find-pick-hint"; const want = typeof shotWant !== "undefined" && shotWant.get(person.key); hint.textContent = want ? `${want.charAt(0).toUpperCase()}${want.slice(1)} · tap to pick the line ▸` : `Tap ${person.name} to pick the bet ▸`; hint.addEventListener("click", () => {
        const glass = document.getElementById("desk-glass-in");
        if (glass) glass.scrollTo({ top: 0, behavior: "smooth" });
        name.click();
      }); row.append(hint); }
    const mine = [...parlayLeg.entries()].filter(([, bet]) => legOwns(person, bet)); mine.forEach(([key, bet]) => { const line = document.createElement("div"); line.className = "find-chose"; line.dataset.key = key; const said = document.createElement("span"); const price = Number(bet.odds); const rest = String(bet.label || "").replace(person.name, "").split(/\s+—\s+/)[0].trim(); const market = String(bet.market || "").replace(person.name, "").replace(/^\s*-\s*/, "").trim(); const what = typeof legSwapWhat === "function" ? legSwapWhat(person, bet) : /^most\s/i.test(market) && !/\d/.test(rest) ? market : !rest || /^(over|under)(\s+[\d.]+)?$/i.test(rest) ? [rest, market.replace(/^alt\s+/i, "")].filter(Boolean).join(" ") : rest; said.innerHTML = [`<i class="who">${esc(person.name)}</i>`, what && `<i class="prop">${esc(what)}</i>`, `${price ? `<i class="px">${esc(price > 0 ? `+${price}` : String(price))}</i>` : ""}`, findPct(price) && `<i class="pct">${esc(findPct(price))}</i>`].filter(Boolean).join(""); const change = document.createElement("button"); change.type = "button"; change.className = "find-out"; change.textContent = "×"; change.setAttribute("aria-label", "Remove this leg"); change.addEventListener("click", () => { parlayLeg.delete(key); legOwner.delete(key); if (![...parlayLeg.values()].some((bet) => legOwns(person, bet))) return out.click(); paintParlay(); }); const hist = document.createElement("button"); hist.type = "button"; hist.className = "find-leg-hist"; hist.dataset.key = key; hist.title = "Show the history"; hist.setAttribute("aria-label", `Show the history for ${person.name}`); line.append(said, hist, change); row.append(line); });
    tray.append(row); });
  parlayLeg.forEach((bet, key) => { if ([...parlayPick.values()].some((person) => legOwns(person, bet))) return; const row = document.createElement("div"); row.className = "find-row find-loose"; const line = document.createElement("div"); line.className = "find-chose"; line.dataset.key = key; const said = document.createElement("span"); const price = Number(bet.odds); const loose = legLoose(bet); said.innerHTML = [loose.who && `<i class="who">${esc(loose.who)}</i>`, `<i class="prop">${esc(loose.prop)}</i>`, `${price ? `<i class="px">${esc(price > 0 ? `+${price}` : String(price))}</i>` : ""}`, findPct(price) && `<i class="pct">${esc(findPct(price))}</i>`].filter(Boolean).join(""); const out = document.createElement("button"); out.type = "button"; out.className = "find-out"; out.textContent = "×"; out.setAttribute("aria-label", "Remove this leg"); out.addEventListener("click", () => { parlayLeg.delete(key); legOwner.delete(key); paintParlay(); }); line.append(said, out); row.append(line); tray.append(row); });
  if (typeof corrPaint === "function") corrPaint(tray, [...parlayLeg.values()]);
  if (typeof parlayHint === "function") { const hint = parlayHint([...parlayLeg.values()]); if (hint) { if (hint.nodeType) tray.append(hint); else { const note = document.createElement("p"); note.className = "find-why"; note.textContent = hint; tray.append(note); } } } if (typeof trayStack === "function") trayStack(tray, [...parlayLeg.values()]); if (typeof clubTray === "function") clubTray(tray);
  if (!(parlayPick.size < 2 && parlayLeg.size < 1) && typeof paintTrayBuild === "function") paintTrayBuild(tray);
  if (typeof slimTray === "function") slimTray();
  });
}

function findRank(odds) {
  const n = Number(odds);
  if (!Number.isFinite(n) || !n) return -1;
  return n > 0 ? n / 100 : 100 / Math.abs(n);
}

function findCash(odds, stake) {
  const n = Number(odds), bet = Number(stake) > 0 ? Number(stake) : 5;
  if (!n) return "";
  const won = Math.round(bet * (n < 0 ? 100 / -n : n / 100) * 100) / 100;
  return `$${Math.abs(won - Math.round(won)) < 0.005 ? Math.round(won) : won.toFixed(2)}`;
}

function findPct(odds) {
  const n = Number(odds);
  if (!n) return "";
  const chance = n < 0 ? Math.abs(n) / (Math.abs(n) + 100) : 100 / (n + 100);
  return `${(chance * 100).toFixed(1)}%`;
}

let findParts = {};

function loadFindReady(data) {
  // The wire format stores each bet as a short list. Readers that look for match and kickoff see no games unless this is opened first.
  if (!data || data.pack !== 1 || !Array.isArray(data.games) || typeof unpackFind !== "function") return data;
  return { ...data, people: unpackFind(data) };
}

function findHold(data) {
  let people = (data && data.people) || [];
  if (data && data.pack === 1 && people[0] && Array.isArray(people[0].bets && people[0].bets[0])) people = unpackFind(data);
  const players = new Set(), teams = new Set();
  people.forEach((person) => (person.bets || []).forEach((bet) => {
    if (!bet || Array.isArray(bet)) return;
    const kick = Date.parse(bet.kickoff || "");
    if (!bet.match || !(kick > Date.now())) return;
    const key = `${bet.match}|${bet.kickoff}`;
    if (person.kind === "player") players.add(key);
    else teams.add(key);
  }));
  for (const key of teams) if (!players.has(key)) return 60 * 1000;
  return 30 * 60 * 1000;
}

function loadFind(span) {
  const saved = findParts[span];
  if (saved && saved.data && Date.now() - saved.at < (saved.hold || 30 * 60 * 1000)) {
    if (saved.data.pack === 1) saved.data = loadFindReady(saved.data);
    return Promise.resolve(saved.data);
  }
  if (saved && saved.pending) return saved.pending;
  const last = findTodayRead();
  const pending = fetch("/api/choose", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ list: "lookup", when: span, game: span === "today" && typeof saveSeekGame === "string" ? saveSeekGame : "", gameSport: typeof saveSeek === "object" ? saveSeek.get("sport") || "" : "" }),
    signal: AbortSignal.timeout(12000),
  }).then((res) => res.json()).then((data) => {
    const plain = loadFindReady(data);
    findParts[span] = { at: Date.now(), data: plain, hold: findHold(plain) };
    return plain;
  }).catch((error) => {
    delete findParts[span];
    if (span === "today" && last) {
      findParts[span] = { at: Date.now() - 25 * 60 * 1000, data: last };
      return last;
    }
    throw error;
  });
  findParts[span] = { pending };
  return pending;
}

const FIND_TODAY = "pod-find-today";

function findTodayRead() {
  try {
    const saved = JSON.parse(localStorage.getItem(FIND_TODAY) || "");
    if (!saved || !saved.data) return null;
    return loadFindReady(saved.data);
  } catch (error) {
    return null;
  }
}

function findTodayWrite(data) {
  try { localStorage.setItem(FIND_TODAY, JSON.stringify({ at: Date.now(), data })); } catch (error) {}
}

function findStale(board) {
  if (!board || board.querySelector(".find-stale")) return;
  const note = document.createElement("p");
  note.className = "quiet find-stale";
  note.textContent = "Prices are from the last visit.";
  const head = board.querySelector("h2");
  if (head) head.after(note);
  else board.prepend(note);
}

function paintFind() {
  if (!window.pageUrlHold && typeof pageUrl === "function") pageUrl("find");
  window.asking = true;
  if (document.body.classList.contains("tv-zoom-on") && typeof tvZoomShut === "function") tvZoomShut();
  if (window.goFull) goFull();
  if (window.birdQuiet) birdQuiet();
  const desk = document.getElementById("desk");
  if (!desk || !desk.classList.contains("tv-full")) { if (window.goFull) goFull(); }
  if (!desk || !desk.classList.contains("tv-full")) { window.asking = false; return; }
  desk.classList.remove("bird-on"); if (window.tvForce) tvForce(); if (window.tvPush) tvPush();
  desk.classList.remove("bird-on", "solo", "dug");
  window.recOpen = false;
  const guide = document.getElementById("bird-guide");
  if (guide) guide.hidden = true;
  if (window.tvTickStay) tvTickStay();
  else {
    const tick = document.getElementById("tv-tick");
    if (tick) tick.hidden = true;
  }
  const row = document.getElementById("desk-glass-in");
  if (!row) return;
  const fresh = findParts.today && findParts.today.data && Date.now() - findParts.today.at < 30 * 60 * 1000 ? findParts.today.data : null;
  const cached = fresh || findTodayRead();
  const here = row.querySelector(":scope > .find-board[data-page='find']");
  // Same board already open with people: refresh in place. Do not rebuild the page.
  if (here && here.people && here.reloadPeople && (cached || findParts.today && findParts.today.pending)) {
    if (cached) {
      here.reloadPeople(cached);
      if (!fresh) findStale(here);
    }
    loadFind("today").then((data) => {
      if (!here.isConnected) return;
      findTodayWrite(data);
      const note = here.querySelector(".find-stale");
      if (note) note.remove();
      here.reloadPeople(data);
    }).catch(() => { if (here.isConnected && !fresh) findStale(here); });
    return;
  }
  document.querySelectorAll(".rec-board").forEach((node) => node.remove());
  const board = document.createElement("div");
  board.className = "rec-board find-board";
  board.dataset.page = "find";
  if (typeof quickAddReset === "function") quickAddReset({ when: true });
  if (!cached) board.innerHTML = `<div class="bet-load"><span class="bet-bird"><img src="/scene/parrot-head.webp?v=1" alt=""></span><p>Looking up the board.</p></div>`;
  const hold = document.getElementById("desk-hold");
  if (hold) [...row.children].forEach((node) => hold.append(node));
  row.append(board);
  row.scrollTop = 0;
  if (cached) {
    fillFind(board, cached);
    if (!fresh) findStale(board);
  }
  loadFind("today").then((data) => {
    if (!board.isConnected) return;
    findTodayWrite(data);
    const note = board.querySelector(".find-stale");
    if (note) note.remove();
    if (board.reloadPeople) board.reloadPeople(data);
    else fillFind(board, data);
  }).catch(() => {
    if (!board.isConnected) return;
    if (board.people) { if (!fresh) findStale(board); return; }
    if (!board.querySelector("h2")) fillFind(board, {});
  });
}

function mergeFindWeek(board, more) {
  if (!more || !board || !board.people) return;
  const seen = new Map(board.people.map((person) => [person.key, person]));
  unpackFind(more).forEach((person) => {
    const have = seen.get(person.key);
    if (!have) { board.people.push(person); return; }
    const ids = new Set((have.bets || []).map((bet) => `${bet.label}|${bet.odds}|${bet.match}`));
    (person.bets || []).forEach((bet) => { if (!ids.has(`${bet.label}|${bet.odds}|${bet.match}`)) have.bets.push(bet); });
  });
  board.people.games = null;
  board.querySelectorAll(".find-games").forEach((node) => { node.games = null; });
  if (board.paintSlate) board.paintSlate(board.querySelector(".find-week"));
  const field = board.querySelector("input");
  if (field && field.value.trim().length >= 2 && !board.querySelector(".find-match")) field.dispatchEvent(new Event("input"));
}

function loadFindWeek(board) {
  if (!board || board.weekLoading || (findParts.week && findParts.week.data && Date.now() - findParts.week.at < 30 * 60 * 1000 && board.weekReady)) return;
  board.weekLoading = true;
  const week = board.querySelector(".find-week");
  let note = week && week.querySelector(".find-week-load");
  if (week && !note) {
    note = document.createElement("p");
    note.className = "quiet find-week-load";
    note.textContent = "Looking up the rest of the week.";
    week.append(note);
  }
  loadFind("week").then((more) => {
    if (!board.isConnected) return;
    if (note && note.isConnected) note.remove();
    mergeFindWeek(board, more);
    board.weekReady = true;
  }).catch(() => {
    if (note && note.isConnected) note.textContent = "Could not load the rest of the week.";
  }).finally(() => { board.weekLoading = false; });
}

function findSameGame(match, want) {
  const nick = (name) => String(name || "").toLowerCase().replace(/[^a-z0-9 ]/g, "").trim().split(/\s+/).pop();
  const sides = (text) => String(text || "").split(/\s+@\s+/);
  const left = sides(match), right = sides(want);
  if (!want) return false;
  if (left.length !== 2 || right.length !== 2) return String(match || "") === String(want);
  return nick(left[0]) === nick(right[0]) && nick(left[1]) === nick(right[1]);
}

function loadedGames(people, span) {
  const saved = people.games;
  if (saved && saved.n === people.length) return saved[span];
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
  const today = fmt.format(Date.now()), end = fmt.format(Date.now() + 14 * 24 * 60 * 60 * 1000), now = Date.now(), keep = /^(NFL|NBA|MLB|NHL|WNBA|PGA)$/;
  const buckets = { today: new Map(), week: new Map() };
  people.forEach((person) => (person.bets || []).forEach((bet) => {
    const kick = Date.parse(bet.kickoff || "");
    if (!bet.match || kick !== kick) return;
    const fresh = fmt.format(kick) === today || kick > now - 18 * 60 * 60 * 1000;
    if ((!(typeof GOLF_ON !== "undefined" && GOLF_ON) && bet.sport === "PGA") || (!fresh && bet.sport !== "PGA" && !(typeof saveSeekGame === "string" && findSameGame(bet.match, saveSeekGame))) || (bet.sport === "PGA" && kick <= now - 5 * 24 * 60 * 60 * 1000) || !keep.test(bet.sport || "")) return;
    const day = fmt.format(kick), key = `${bet.match}|${bet.kickoff}`;
    const bucket = day === today || kick <= now ? buckets.today : day > today && day <= end ? buckets.week : null;
    if (bucket && !bucket.has(key)) bucket.set(key, bet);
  }));
  const sort = (a, b) => Date.parse(a.kickoff) - Date.parse(b.kickoff);
  people.games = { n: people.length, today: [...buckets.today.values()].sort(sort), week: [...buckets.week.values()].sort(sort) };
  return people.games[span];
}

function findGamesLive(button) {
  if (!button) return;
  fetch("/api/live?all=1&list=1", { credentials: "same-origin" }).then((res) => res.json()).then((data) => {
    if (!button.isConnected) return;
    const n = (data.live || []).length;
    button.classList.toggle("on-live", n > 0);
    button.innerHTML = n > 0
      ? `The Games <i class="find-games-live"><i class="find-games-pulse" aria-hidden="true"></i>${n} live</i>`
      : "The Games";
    if (n > 0) button.title = `${n} game${n === 1 ? "" : "s"} on now`;
    else button.removeAttribute("title");
  }).catch(() => {});
}

function unpackFind(data) {
  const raw = data && Array.isArray(data.people) ? data.people : [];
  if (!(data && data.pack === 1 && Array.isArray(data.games))) return raw;
  const games = data.games;
  return raw.map((person) => ({
    key: person.key,
    name: person.name,
    kind: person.kind,
    bets: (person.bets || []).map((bet) => {
      if (!Array.isArray(bet)) return bet;
      const game = games[bet[2]] || ["", "", ""];
      return { label: bet[0], odds: bet[1], match: game[0], sport: game[1], kickoff: game[2], market: bet[3] || "" };
    }),
  }));
}

function fillFind(board, data) {
  const load = board.querySelector(".bet-load");
  if (load) load.remove();
  const heading = document.createElement("h2");
  const history = board.dataset.page === "history";
  const moves = board.dataset.page === "moves";
  const recPage = board.dataset.page === "rec" || history || moves;
  heading.textContent = moves ? "Price Movement" : history ? "Recommended History" : recPage ? "Parlay's Picks" : "The Bets";
  board.classList.toggle("find-rec-page", recPage);
  board.classList.toggle("find-hist-page", history);
  board.classList.toggle("find-move-page", moves);
  const people = unpackFind(data);
  const label = document.createElement("label");
  label.className = "find";
  const input = document.createElement("input");
  input.type = "search";
  input.placeholder = "Type a player, team or game";
  input.autocomplete = "off";
  label.append(input);
  const hits = document.createElement("div");
  hits.className = "find-hits";
  const roster = document.createElement("details"); roster.className = "find-roster"; roster.hidden = true;
  const teams = document.createElement("div"); teams.className = "find-teams"; const tray = document.createElement("div"); tray.className = (parlayPick.size || parlayLeg.size) && !window.parlayOpenId ? "find-hits find-tray find-shut" : "find-hits find-tray"; tray.hidden = true;
  const list = document.createElement("div");
  list.className = "find-list";
  board.people = people;
  board.reloadPeople = (next) => {
    const rows = unpackFind(next);
    people.splice(0, people.length, ...rows);
    people.games = null;
    board.boardReady = true;
    board.querySelectorAll(".find-games").forEach((node) => { node.games = null; });
    if (board.paintSlate) board.paintSlate(board.querySelector(".find-games.find-on") || board.querySelector(".find-games"));
    const weekBox = board.querySelector(".find-week");
    if (weekBox) weekBox.games = people.games && people.games.week;
  };
  const today = document.createElement("details"); const week = document.createElement("details"); const span = document.createElement("div"); span.className = "find-span"; const games = document.createElement("button"); games.type = "button"; games.className = "find-games-go"; games.textContent = "The Games"; games.addEventListener("click", () => { if (typeof birdMenu === "function") birdMenu("live"); else window.location.href = "/live"; }); const pickHead = document.createElement("p"); pickHead.className = "find-span-head"; pickHead.textContent = "Or pick a game."; span.append(pickHead, today, week);
  const jumpGo = document.createElement("button");
  jumpGo.type = "button";
  jumpGo.className = history || moves ? "find-rec-go" : recPage ? "find-build-go" : "find-rec-go";
  jumpGo.textContent = history || moves ? "Recommended" : recPage ? "Build a bet" : "Recommended Bets";
  jumpGo.addEventListener("click", () => {
    if (history || moves) {
      if (typeof birdMenu === "function") birdMenu("rec");
      else if (typeof paintRec === "function") paintRec();
      return;
    }
    if (recPage) {
      if (typeof birdMenu === "function") birdMenu("find");
      else if (typeof paintFind === "function") paintFind();
      return;
    }
    if (typeof birdMenu === "function") birdMenu("rec");
    else if (typeof paintRec === "function") paintRec();
  });
  const hist = document.createElement("button");
  hist.type = "button";
  hist.className = "find-hist-go";
  hist.textContent = "History";
  hist.addEventListener("click", () => {
    if (typeof birdMenu === "function") birdMenu("history");
    else if (typeof paintHistory === "function") paintHistory();
  });
  const build = document.createElement("button");
  build.type = "button";
  build.className = "find-build-go";
  build.textContent = "Build a bet";
  build.addEventListener("click", () => {
    if (typeof birdMenu === "function") birdMenu("find");
    else if (typeof paintFind === "function") paintFind();
  });
  const mine = document.createElement("button");
  mine.type = "button";
  mine.className = "find-mine-go";
  mine.textContent = "My Bets";
  mine.addEventListener("click", () => {
    if (typeof birdMenu === "function") birdMenu("manage");
    else if (typeof paintFind === "function") { window.saveGone = false; window.saveShut = false; paintFind(); }
  });
  heading.append(jumpGo, ...(history || moves ? [build] : []), mine, games);
  findGamesLive(games);
  const pickSpan = (name) => { const on = name === "today"; today.classList.toggle("find-on", on); week.classList.toggle("find-on", !on); if (today.open !== on) today.open = on; if (week.open === on) week.open = !on; };
  today.className = "find-games find-on"; today.dataset.span = "today"; today.open = true; week.className = "find-games find-week"; week.dataset.span = "week";
  today.addEventListener("toggle", () => { if (today.open) pickSpan("today"); });
  week.addEventListener("toggle", () => { if (week.open) { pickSpan("week"); loadFindWeek(board); } });
  board.paintSlate = (box) => {
    if (!box) return;
    const rows = box.games = loadedGames(people, box.dataset.span);
    const bySport = new Map();
    rows.forEach((game) => { const sport = game.sport || "Other"; if (!bySport.has(sport)) bySport.set(sport, []); bySport.get(sport).push(game); });
    const head = document.createElement("summary");
    head.textContent = !people.length && !board.boardReady ? "Looking up the games." : `${box.dataset.span === "today" ? "Today" : "This week"}, ${rows.length} ${rows.length === 1 ? "game" : "games"}`;
    box.replaceChildren(head); box.hidden = rows.length === 0;
    const usa = ["NFL", "NBA", "MLB", "NHL", "WNBA"].concat(typeof GOLF_ON !== "undefined" && GOLF_ON ? ["PGA"] : []);
    [...bySport.entries()].sort((a, b) => ((usa.indexOf(a[0]) + 1) || 99) - ((usa.indexOf(b[0]) + 1) || 99) || a[0].localeCompare(b[0])).forEach(([sport, games]) => {
      const group = document.createElement("details");
      const summary = document.createElement("summary");
      summary.textContent = `${sport}, ${games.length} ${games.length === 1 ? "game" : "games"}`; group.append(summary); if (sport === "NFL" && typeof paintLeagueTd === "function") paintLeagueTd(group, people, list, hits);
      games.forEach((game) => {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = [game.match, game.kickoff && typeof window.when === "function" ? `${window.when(game.kickoff)} ET` : ""].filter(Boolean).join(", "); if (typeof gameUntil === "function") gameUntil(button, game.kickoff, game, people); if (typeof clubSlate === "function") clubSlate(button, game);
        button.addEventListener("click", () => {
          hits.replaceChildren(); teams.replaceChildren(); list.replaceChildren(); list.classList.remove("find-only-on"); box.open = false; span.classList.add("find-picked"); games.hidden = false; today.open = false; week.open = false;
          paintMatch(teams, game, people, list, hits, true);
        });
        group.append(button);
      });
      box.append(group);
    });
  };
  board.append(heading, label, hits, tray, span, teams, roster, list); paintParlay(); setTimeout(() => { if (!board.isConnected) return; board.paintSlate(today); week.games = people.games && people.games.week; }, 0);
  let clubStamp = 0;
  input.addEventListener("input", () => {
    const q = input.value.trim().toLowerCase();
    const stamp = ++clubStamp;
    hits.replaceChildren();
    document.querySelectorAll(".manage-search-keep[data-from=\"search\"]").forEach((host) => { const name = host.querySelector(".find-profile-who b"); if (q.length < 2 || !name || !plainName(name.textContent).includes(plainName(q))) host.replaceChildren(); });
    if (q.length < 2) { list.replaceChildren(); list.classList.remove("find-only-on"); teams.replaceChildren(); roster.stamp = (roster.stamp || 0) + 1; roster.hidden = true; roster.replaceChildren(); const picked = board.querySelector(".find-span"); if (picked) picked.classList.remove("find-picked"); today.open = today.classList.contains("find-on"); week.open = !today.open; return; } teams.replaceChildren();
    board.querySelectorAll(".find-games").forEach((node) => { node.open = false; });
    const words = q.split(" ").filter(Boolean);
    const todayGames = today.games || (today.games = loadedGames(people, "today")), weekGames = week.games || (week.games = loadedGames(people, "week")), todayOn = today.classList.contains("find-on");
    const slate = todayOn ? todayGames : weekGames, keys = new Set(slate.map((game) => `${game.match}|${game.kickoff}`));
    const plays = (person, set) => (person.bets || []).some((bet) => set.has(`${bet.match}|${bet.kickoff}`));
    const want = plainName(q), named = (person) => plainName(person.name).includes(want);
    people.filter((person) => named(person) && plays(person, keys) && !(person.kind === "team" && slate.some((game) => String(game.match || "").includes(person.name) && words.every((word) => String(game.match || "").toLowerCase().includes(word))))).slice(0, 8).forEach((person) => { const button = document.createElement("button"); button.type = "button"; button.dataset.player = "1"; button.textContent = person.name; button.addEventListener("click", () => showFind(list, hits, person, roster, people)); hits.append(button); });
    slate.filter((game) => words.every((word) => String(game.match || "").toLowerCase().includes(word))).slice(0, 8).forEach((game) => { const button = document.createElement("button"); button.type = "button"; button.textContent = [game.match, game.kickoff && window.when ? `${window.when(game.kickoff)} ET` : ""].filter(Boolean).join(", "); button.addEventListener("click", () => { hits.replaceChildren(); teams.replaceChildren(); list.replaceChildren(); list.classList.remove("find-only-on"); span.classList.add("find-picked"); games.hidden = false; today.open = false; week.open = false; paintMatch(teams, game, people, list, hits, true); profileRecMount(list, { kind: "game", match: game.match, name: game.match }); }); hits.append(button); });
    const hitNames = new Set([...hits.querySelectorAll("button:not([data-week])")].map((node) => plainName(node.textContent.split(",")[0])));
    people.filter((person) => person.kind === "player" && named(person) && !hitNames.has(plainName(person.name))).slice(0, 6).forEach((person) => {
      hitNames.add(plainName(person.name));
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.player = "1";
      button.textContent = person.name;
      button.addEventListener("click", () => showFind(list, hits, person, roster, people));
      hits.append(button);
    });
    if (!(findParts.week && findParts.week.data)) { const note = document.createElement("p"); note.className = "quiet"; note.textContent = "Looking up the rest of the week."; hits.append(note); }
    const otherGames = todayOn ? weekGames : todayGames, otherKeys = new Set(otherGames.map((game) => `${game.match}|${game.kickoff}`)), otherPeople = people.filter((person) => person.kind === "player" && named(person) && plays(person, otherKeys)), gameWords = (game) => words.every((word) => String(game.match || "").toLowerCase().includes(word));
    const otherHit = !hits.querySelector("button") && (otherPeople.length > 0 || otherGames.some(gameWords));
    if (otherHit && !todayOn && otherPeople.length === 1 && !otherGames.some(gameWords)) showFind(list, hits, otherPeople[0], roster, people);
    else if (otherHit) { const none = document.createElement("p"), who = otherPeople.length === 1 ? otherPeople[0].name : input.value.trim(); none.className = "quiet"; none.style.cssText = "flex:1 0 100%;text-align:center;margin:0"; none.textContent = todayOn ? `No games today for ${who}.` : `No games later this week for ${who}.`; hits.append(none); const ask = document.createElement("button"); ask.type = "button"; ask.dataset.week = "1"; ask.textContent = todayOn ? "Search this week?" : "Search today?"; ask.style.cssText = "flex:1 0 100%;background:transparent;color:#e7c15a"; ask.addEventListener("click", () => { pickSpan(todayOn ? "week" : "today"); input.dispatchEvent(new Event("input")); (todayOn ? week : today).open = true; }); hits.append(ask); }
    const missed = !hits.querySelector("button:not([data-week])") && !list.querySelector("h3") && q.split(" ").length >= 2 && !otherHit;
    if (missed) { const note = document.createElement("p"); note.className = "quiet"; note.textContent = "Nobody on the board matches that. Player props for that name are not posted yet."; hits.append(note); }
    const picked = [...hits.querySelectorAll("button[data-player]")];
    const shown = document.querySelector('.manage-search-keep[data-from="search"] .find-profile-who b');
    const same = shown && picked.length === 1 && plainName(shown.textContent) === plainName(picked[0].textContent.split(",")[0]);
    if (picked.length > 1) document.querySelectorAll('.manage-search-keep[data-from="search"]').forEach((host) => host.replaceChildren());
    else if (picked.length === 1 && !same && q.length < 3) picked[0].click();
    if (q.length < 3) return;
    fetch("/api/choose", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ list: "club", name: q }) }).then((res) => res.json()).then((data) => {
      if (stamp !== clubStamp || !hits.isConnected) return; data.out = (data.out || []).filter((row) => plainName(row.player) === plainName(q));
      (data.clubs || []).forEach((row) => { const person = people.find((item) => plainName(item.name) === plainName(row.player)); if (!person) return; if (row.pos) person.pos = row.pos; if (row.nick || row.team) person.team = row.nick || row.team; hits.querySelectorAll("button:not([data-week])").forEach((node) => { if (plainName(node.textContent) === plainName(person.name)) node.textContent = [person.name, person.pos, person.team].filter(Boolean).join(", "); }); const head = list.querySelector("h3"); if (head && plainName(head.textContent).startsWith(plainName(person.name))) { const count = head.querySelector(".rec-count"); const spot = [person.pos, person.team].filter(Boolean).join(", "); head.innerHTML = `${esc(person.name)}${spot ? `, ${esc(spot)}` : ""} ${count ? count.outerHTML : ""}`; } });
      (data.out || []).slice(0, 3).reverse().forEach((row) => { const line = document.createElement("p"); line.className = "find-why"; line.style.flex = "1 0 100%"; const note = String(row.note || "").trim(); line.textContent = row.status === "doubtful" ? `${row.player} is doubtful.${note ? ` ${note}` : ""}` : `${row.player} is not playing.${note ? ` ${note}` : ""}`; hits.prepend(line); });
      if ((data.out || []).length) { hits.querySelectorAll(":scope > p.quiet").forEach((node) => { if (/not posted yet/.test(node.textContent || "")) node.remove(); }); const ask = hits.querySelector("[data-week]"); if (ask) ask.remove(); }
      const clubs = (data.clubs || []).map((row) => ({ player: row.player, teamName: row.team || "", pos: row.pos || "", nick: row.nick || "", sport: row.sport || "", team: people.find((person) => person.kind === "team" && person.name.toLowerCase() === String(row.team || "").toLowerCase() && (person.bets || []).length) }));
      if (clubs.length && !list.querySelector("h3") && !(data.out || []).length) {
        const seen = new Set([...hits.querySelectorAll("button:not([data-week])")].map((node) => plainName(node.textContent.split(",")[0])));
        const fresh = clubs.filter((row) => !seen.has(plainName(row.player)));
        if (fresh.length && !hits.querySelector("button:not([data-week])")) hits.querySelectorAll(":scope > p.quiet").forEach((node) => { if (/not posted yet|No games/.test(node.textContent || "")) node.remove(); });
        fresh.forEach((row) => {
          const card = document.createElement("button");
          card.type = "button";
          card.dataset.club = "1";
          card.dataset.player = "1";
          card.textContent = [row.player, row.pos, row.nick || row.teamName].filter(Boolean).join(", ");
          card.addEventListener("click", () => showFind(list, hits, { kind: "player", key: `club:${plainName(row.player)}`, name: row.player, pos: row.pos, team: row.nick || row.teamName, sport: row.sport, bets: [] }, roster, people));
          hits.append(card);
          if (!row.team || seen.has(plainName(row.team.name))) return;
          const button = document.createElement("button");
          button.type = "button";
          button.dataset.club = "1";
          button.textContent = row.team.name;
          button.addEventListener("click", () => showFind(list, hits, row.team, roster, people));
          hits.append(button);
        });
      }
      const only = [...hits.querySelectorAll("button[data-player]")]; const found = people.filter((item) => item.kind === "player" && item.team && only.some((node) => plainName(node.textContent.split(",")[0]) === plainName(item.name))); if (found.length && found.every((item) => item.team === found[0].team) && typeof clubTheme === "function") clubTheme(list, found[0]); if (only.length === 1 && !list.querySelector("h3") && !(data.out || []).length) { const who = document.querySelector('.manage-search-keep[data-from="search"] .find-profile-who b'); if (!who || plainName(who.textContent) !== plainName(only[0].textContent.split(",")[0])) only[0].click(); } else if (only.length !== 1) document.querySelectorAll('.manage-search-keep[data-from="search"]').forEach((host) => host.replaceChildren());
    }).catch(() => { if (stamp !== clubStamp || !hits.isConnected) return; const only = [...hits.querySelectorAll("button[data-player]")]; if (only.length === 1 && !list.querySelector("h3")) only[0].click(); else if (only.length !== 1) document.querySelectorAll('.manage-search-keep[data-from="search"]').forEach((host) => host.replaceChildren()); });
  });
}

function plainName(name) {
  return String(name || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z\s]/g, "").replace(/\s+/g, " ").trim();
}

function closePlayerPop() {
  const pop = document.getElementById("find-profile-pop");
  if (pop) pop.remove();
  document.querySelectorAll(".manage-search-keep").forEach((host) => host.replaceChildren());
  if (closePlayerPop.onKey) {
    document.removeEventListener("keydown", closePlayerPop.onKey);
    closePlayerPop.onKey = null;
  }
}

function profileBetHit(person, board) {
  if (!person || !board) return null;
  const fold = (text) => (typeof plainName === "function" ? plainName(text) : String(text || "").toLowerCase());
  const who = fold(person.name);
  const pick = ((typeof homeRecs !== "undefined" && homeRecs && homeRecs.picks) || []).find((row) => fold(row.who || "") === who || fold(row.label || "").startsWith(`${who} `));
  if (pick && typeof startHit === "function") {
    const hit = startHit(board, pick);
    if (hit) return { ...hit, rec: true };
  }
  const people = board.people || [];
  for (const match of board.querySelectorAll(".find-teams .find-match")) {
    const box = match.querySelector(":scope > .find-bets");
    const sets = [box && box.scriptBets, box && box.scriptBets && box.scriptBets.stars].filter(Boolean);
    for (const set of sets) {
      const row = (set.picks || []).find((one) => fold(one.who) === who);
      if (!row || typeof scriptPickHit !== "function") continue;
      const game = { match: row.match || ((person.bets || [])[0] && (person.bets || [])[0].match) || "" };
      const hit = scriptPickHit(row, game, people);
      if (hit) return { ...hit, rec: true };
    }
  }
  return null;
}

function profileBetPick(person) {
  if (!person || person.kind !== "player") return null;
  const name = String(person.name || "");
  if (!name) return null;
  const skip = /half|quarter|\b1st\b|first|last|either|each quarter|each half|in the first|most\s|period|inning/i;
  const chance = (odds) => {
    const price = Number(odds);
    return price > 0 ? 100 / (price + 100) : price < 0 ? -price / (-price + 100) : 0;
  };
  const own = (person.bets || []).filter((bet) => Number(bet.odds) && String(bet.label || "").startsWith(name));
  const rows = own.filter((bet) => !skip.test(`${bet.label || ""} ${bet.market || ""}`) && !/\bunder\b/i.test(bet.label || ""));
  const pool = rows.length ? rows : own;
  if (!pool.length) {
    const any = (person.bets || []).find((bet) => Number(bet.odds));
    return any ? { person, bet: any, rec: false } : null;
  }
  pool.sort((a, b) => Math.abs(chance(a.odds) - 0.524) - Math.abs(chance(b.odds) - 0.524) || findRank(b.odds) - findRank(a.odds));
  return { person, bet: pool[0], rec: false };
}

function betOnSay(person) {
  const row = ((person && person.bets) || []).find((bet) => bet && bet.sport);
  const sport = String((row && row.sport) || (person && person.sport) || "").toUpperCase();
  return /^(WNBA|NCAAW|WTA)$/.test(sport) || /\bwomen\b/i.test(sport) ? "Bet on her" : "Bet on him";
}

function profileStatLine(text) {
  const raw = String(text || "");
  const over = raw.match(/\bOver\s+(\d+(?:\.\d+)?)/i);
  if (over) return Number(over[1]);
  const plus = raw.match(/\b(\d+(?:\.\d+)?)\+/);
  if (plus) return Number(plus[1]);
  return null;
}

function profileStatBet(person, label, value) {
  if (!person || person.kind !== "player") return null;
  const avg = Number(String(value || "").replace(/[^0-9.]/g, ""));
  if (!Number.isFinite(avg) || avg <= 0) return null;
  const name = String(person.name || "");
  const want = {
    "Pass Yds/Game": /pass(ing)?\s*yards?/i,
    "Pass TD/Game": /pass(ing)?\s*touchdowns?/i,
    "Rush Yds/Game": /rush(ing)?\s*yards?/i,
    "Carries/Game": /rush(ing)?\s*attempts?|carries/i,
    "Rush TD/Game": /rush(ing)?\s*touchdowns?/i,
    "Rec Yds/Game": /receiv(ing)?\s*yards?/i,
    "Receptions/Game": /receptions?/i,
    "Targets/Game": /targets?/i,
    "TD/Game": /anytime\s+touchdown|any\s+time\s+touchdown|to\s+score\s+\d*\+?\s*touchdowns?/i,
    "Pts/Game": /\bpoints?\b/i,
    "Assists/Game": /assists?/i,
    "Rebounds/Game": /rebounds?/i,
    "3pters/Game": /threes?|made\s+threes?|3-pointers?/i,
    "Steals/Game": /steals?/i,
    "Blocks/Game": /blocks?/i,
    "PRA/Game": /\b(?:pts?|points?).{0,24}(?:rebs?|rebounds?).{0,24}(?:asts?|assists?)\b/i,
    "PA/Game": /\b(?:pts?|points?)(?:(?!\brebs?\b|\brebounds?\b).){0,16}(?:asts?|assists?)\b/i,
    "RA/Game": /\b(?:rebs?|rebounds?)(?:(?!\bpts?\b|\bpoints?\b).){0,16}(?:asts?|assists?)\b/i,
    "Goals/Game": /\bgoals?\b/i,
    "Points/Game": /\bpoints?\b/i,
    "Shots/Game": /\bshots?\b/i,
  }[String(label || "")];
  if (!want) return null;
  const skip = /half|quarter|\b1st\b|first|last|either|each quarter|each half|period|inning|most\s/i;
  const rows = (person.bets || []).filter((bet) => {
    if (!Number(bet.odds)) return false;
    const blob = `${bet.label || ""} ${bet.market || ""}`;
    if (name && !String(bet.label || "").startsWith(name) && !want.test(blob)) return false;
    if (skip.test(blob) || /\bunder\b/i.test(blob)) return false;
    return want.test(blob);
  }).map((bet) => {
    const line = profileStatLine(`${bet.label || ""} ${bet.market || ""}`);
    return line == null ? null : { bet, line, gap: Math.abs(line - avg) };
  }).filter(Boolean);
  if (!rows.length) return null;
  rows.sort((a, b) => a.gap - b.gap || Math.abs(Number(a.bet.odds) + 110) - Math.abs(Number(b.bet.odds) + 110));
  return { person, bet: rows[0].bet, rec: false };
}

window.betOnSay = betOnSay;
window.profileStatBet = profileStatBet;

function parlayOpenTray(scroll) {
  if (typeof saveCollapseForBet === "function") saveCollapseForBet();
  document.querySelectorAll(".find-tray.find-shut").forEach((tray) => {
    const fold = tray.querySelector(".find-fold");
    if (!fold) return;
    if (typeof saveAutoShut !== "undefined") saveAutoShut.delete(tray);
    fold.click();
  });
  if (typeof paintParlay === "function") paintParlay();
  if (scroll === false) return null;
  const tray = document.querySelector("#desk-glass-in .find-tray:not([hidden])") || document.querySelector(".find-tray:not([hidden])");
  if (tray) {
    tray.style.scrollMarginTop = "5.5rem";
    tray.scrollIntoView({ block: "start", behavior: "smooth" });
  }
  return tray;
}

const rosterPropDrill = new Map();
let rosterPropRec = localStorage.getItem("rosterPropRec") !== "0";

function rosterPropShut(names) {
  if (!names) return;
  names.querySelectorAll(":scope > .roster-props, :scope > .desk-rec-ask").forEach((node) => node.remove());
}

function rosterPropCats(person) {
  if (!person || typeof legSwapCatKey !== "function") return [];
  const best = new Map();
  (person.bets || []).forEach((bet) => {
    if (!Number(bet.odds) || parlayLeg.has(parlayKey(bet))) return;
    const cat = legSwapCatKey(person, bet), rec = typeof legIsRec === "function" && legIsRec(bet), had = best.get(cat);
    if (!had) best.set(cat, { person, bet, cat, count: 1, rec: !!rec });
    else {
      had.count += 1;
      if (rec && !had.rec) { had.bet = bet; had.rec = true; }
    }
  });
  return [...best.values()].sort((a, b) => Number(b.rec) - Number(a.rec) || (typeof legSwapCatSay === "function" ? legSwapCatSay(a.person, a.bet).localeCompare(legSwapCatSay(b.person, b.bet)) : 0));
}

function rosterPropLines(person, cat) {
  if (!person || !cat || typeof legSwapStat !== "function") return [];
  const stat = String(cat).includes("|") ? cat.slice(0, cat.lastIndexOf("|")) : cat;
  const num = (bet) => Number((String(bet.label || "").replace(person.name, "").match(/\d+(?:\.\d+)?/) || String(bet.market || "").match(/\d+(?:\.\d+)?/) || [])[0]) || 0;
  const seen = new Set(), rows = [];
  (person.bets || []).forEach((bet) => {
    const id = `${bet.label}|${bet.market}`;
    if (!Number(bet.odds) || seen.has(id) || parlayLeg.has(parlayKey(bet))) return;
    if (legSwapStat(person, bet) !== stat) return;
    seen.add(id);
    rows.push({ person, bet });
  });
  return rows.sort((a, b) => num(a.bet) - num(b.bet) || /\bunder\b/i.test(a.bet.label || "") - /\bunder\b/i.test(b.bet.label || ""));
}

function rosterPropRecs(person) {
  if (!person || typeof legIsRec !== "function") return [];
  const best = new Map();
  (person.bets || []).forEach((bet) => {
    if (!Number(bet.odds) || !legIsRec(bet) || parlayLeg.has(parlayKey(bet))) return;
    const cat = typeof legSwapCatKey === "function" ? legSwapCatKey(person, bet) : `${bet.market}|${bet.label}`;
    if (!best.has(cat)) best.set(cat, { person, bet, cat });
  });
  return [...best.values()];
}

function rosterPropAsk(box, hit) {
  box.querySelectorAll(".desk-rec-ask").forEach((node) => node.remove());
  if (!parlayLeg.size) { profileBetPut(hit, false); rosterPropShut(box.parentElement); return; }
  const ask = document.createElement("span");
  ask.className = "desk-rec-ask";
  ask.innerHTML = `<i>You have a bet open.</i><span role="button" tabindex="0" data-bet-go="add">Add to this bet</span><span role="button" tabindex="0" data-bet-go="new">Start a new bet</span>`;
  ask.addEventListener("click", (event) => {
    const go = event.target.closest("[data-bet-go]");
    if (!go) return;
    event.preventDefault();
    event.stopPropagation();
    ask.remove();
    profileBetPut(hit, go.dataset.betGo === "new");
    rosterPropShut(box.parentElement);
  });
  box.append(ask);
}

function rosterPropPaint(box, person) {
  box.replaceChildren();
  const top = document.createElement("div");
  top.className = "find-swap-top";
  const held = document.createElement("span");
  held.className = "find-swap-held";
  held.textContent = person.name;
  const rec = document.createElement("label");
  rec.className = "find-swap-rec";
  const check = document.createElement("input");
  check.type = "checkbox";
  check.checked = rosterPropRec;
  check.addEventListener("change", () => {
    rosterPropRec = check.checked;
    try { localStorage.setItem("rosterPropRec", rosterPropRec ? "1" : "0"); } catch (error) {}
    if (rosterPropRec) rosterPropDrill.delete(person.key);
    rosterPropPaint(box, person);
  });
  rec.append(check, document.createTextNode("Show Recommended"));
  const shut = document.createElement("button");
  shut.type = "button";
  shut.className = "find-swap-x";
  shut.textContent = "Close";
  shut.addEventListener("click", () => { rosterPropDrill.delete(person.key); rosterPropShut(box.parentElement); });
  top.append(held, rec, shut);
  box.append(top);

  const drill = rosterPropDrill.get(person.key) || "";
  const recs = rosterPropRec ? rosterPropRecs(person) : [];
  const useRec = !!(rosterPropRec && recs.length);
  if (drill && !useRec) {
    const back = document.createElement("button");
    back.type = "button";
    back.className = "find-swap-back";
    const sample = (person.bets || []).find((bet) => typeof legSwapCatKey === "function" && legSwapCatKey(person, bet) === drill);
    back.textContent = `◂ ${sample && typeof legSwapCatSay === "function" ? legSwapCatSay(person, sample) : "Props"}`;
    back.addEventListener("click", () => { rosterPropDrill.delete(person.key); rosterPropPaint(box, person); });
    box.append(back);
  }

  let rows;
  if (useRec) rows = recs.map((row) => ({ ...row, mode: "line" }));
  else if (drill) rows = rosterPropLines(person, drill).map((row) => ({ ...row, mode: "line" }));
  else rows = rosterPropCats(person).map((row) => ({ ...row, mode: "cat" }));

  if (!rows.length) {
    const none = document.createElement("p");
    none.textContent = useRec ? "No recommended props for this player." : "FanDuel has no props posted for this player.";
    box.append(none);
    return;
  }

  rows.forEach((row) => {
    const { bet, mode, count } = row;
    const price = Number(bet.odds);
    const go = document.createElement("button");
    go.type = "button";
    go.className = "find-swap-go";
    if (mode === "cat") {
      go.innerHTML = [`<i class="prop">${esc(typeof legSwapCatSay === "function" ? legSwapCatSay(person, bet) : bet.market)}</i>`, count > 1 && `<i class="pct">${esc(`${count} lines`)}</i>`].filter(Boolean).join("");
      go.addEventListener("click", () => { rosterPropDrill.set(person.key, row.cat); rosterPropPaint(box, person); });
    } else {
      go.innerHTML = [`${price ? `<i class="px">${esc(price > 0 ? `+${price}` : String(price))}</i>` : ""}`, typeof findPct === "function" && findPct(price) && `<i class="pct">${esc(findPct(price))}</i>`, `<i class="prop">${esc(typeof legSwapWhat === "function" ? legSwapWhat(person, bet) : bet.label)}</i>`].filter(Boolean).join("");
      const pill = typeof scriptRecPill === "function" && scriptRecPill(bet);
      if (pill) go.append(pill);
      go.addEventListener("click", () => rosterPropAsk(box, { person, bet, rec: typeof legIsRec === "function" && legIsRec(bet) }));
    }
    const line = document.createElement("div");
    line.className = "find-swap-row";
    line.append(go);
    box.append(line);
  });
}

function rosterOpenProps(person, anchor) {
  if (!person || person.kind !== "player") return;
  const chip = anchor && (anchor.closest(".find-chip") || anchor);
  const names = chip && chip.closest(".find-names");
  if (!names) return;
  const open = names.querySelector(`:scope > .roster-props[data-key="${person.key}"]`);
  rosterPropShut(names);
  if (open) { rosterPropDrill.delete(person.key); return; }
  const box = document.createElement("div");
  box.className = "roster-props find-tray-swap";
  box.dataset.key = person.key;
  chip.after(box);
  rosterPropPaint(box, person);
}

function profileBetPut(hit, fresh) {
  if (!hit || typeof parlayLeg === "undefined" || typeof parlayKey !== "function") return false;
  if (fresh && parlayLeg.size && typeof saveNew === "function") saveNew();
  if (parlayLeg.has(parlayKey(hit.bet)) || parlayLeg.size >= 8) {
    closePlayerPop();
    return false;
  }
  const inGame = !!(document.querySelector("#desk-glass-in .find-teams .find-match"));
  if (inGame && typeof parlayGameHold === "function") parlayGameHold(hit.bet.match);
  if (typeof legSwapAdd === "function") legSwapAdd(hit.person, hit.bet);
  else {
    parlayLeg.set(parlayKey(hit.bet), hit.bet);
    if (hit.person && hit.person.name && typeof legOwner !== "undefined") legOwner.set(parlayKey(hit.bet), hit.person.name);
    if (hit.person && hit.person.kind === "player" && !parlayPick.has(hit.person.key) && parlayPick.size < 8) parlayPick.set(hit.person.key, hit.person);
    if (typeof paintParlay === "function") paintParlay();
  }
  if (inGame && typeof parlayGameRelease === "function") parlayGameRelease();
  closePlayerPop();
  if (!inGame) parlayOpenTray();
  return true;
}

function profileMarkAdded(acts) {
  if (!acts || acts.querySelector(".bet-added")) return;
  const note = document.createElement("span");
  note.className = "bet-added";
  note.textContent = "Added";
  acts.append(note);
}

function profileAskMark(root, acts) {
  const box = root || (acts && acts.closest(".find-profile, .find-card, .td-more"));
  if (box) box.querySelectorAll(".find-log-pick").forEach((node) => node.classList.remove("find-log-pick"));
  if (acts && acts.classList.contains("find-log-bet")) acts.classList.add("find-log-pick");
}

function profileAskPut(acts, hit) {
  if (!acts || !hit) return;
  const key = hit.bet && typeof parlayKey === "function" ? parlayKey(hit.bet) : "";
  const mine = acts.nextElementSibling && acts.nextElementSibling.classList.contains("desk-rec-ask") ? acts.nextElementSibling : null;
  const root = acts.closest(".find-profile, .find-card, .td-more") || acts.parentElement;
  if (mine && mine.dataset.key === key) {
    mine.remove();
    profileAskMark(root, null);
    return;
  }
  if (root) root.querySelectorAll(".desk-rec-ask").forEach((node) => { if (!node.closest(".find-tray-swap")) node.remove(); });
  const row = document.createElement("span");
  row.className = "desk-rec-ask";
  if (key) row.dataset.key = key;
  row.innerHTML = `<i>You have a bet open.</i><span role="button" tabindex="0" data-bet-go="add">Add to this bet</span><span role="button" tabindex="0" data-bet-go="new">Start a new bet</span>`;
  row.addEventListener("click", (event) => {
    const go = event.target.closest("[data-bet-go]");
    if (!go) return;
    event.preventDefault();
    event.stopPropagation();
    row.remove();
    profileAskMark(root, null);
    const fresh = go.dataset.betGo === "new";
    if (!fresh && typeof parlayLeg !== "undefined" && !parlayLeg.size && typeof betCurrentOpen === "function") betCurrentOpen();
    if (profileBetPut(hit, fresh)) profileMarkAdded(acts);
  });
  acts.after(row);
  profileAskMark(root, acts);
}

function profileTdBet(person, kind, tip) {
  const tab = String(kind || "");
  if (!/anytime td|touchdowns/i.test(tab)) return null;
  const want2 = /2 anytime/i.test(tab), want3 = /3 anytime/i.test(tab);
  const skip = /half|quarter|\b1st\b|first|last|either|each quarter|each half/;
  const match = tip && tip.match, kickoff = tip && tip.kickoff, odds = tip && Number(tip.odds);
  const rows = (person.bets || []).filter((bet) => {
    if (String(bet.sport || "").toUpperCase() !== "NFL") return false;
    if (match && bet.match !== match) return false;
    if (kickoff && bet.kickoff !== kickoff) return false;
    const market = String(bet.market || "").toLowerCase();
    const text = `${bet.label || ""} ${bet.market || ""}`.toLowerCase().replace(/\btds\b/g, "touchdowns").replace(/\btd\b/g, "touchdown");
    if (want2) return market === "to score 2+ touchdowns";
    if (want3) return market === "to score 3+ touchdowns";
    if (skip.test(text) || /\b[23]\+/.test(text)) return false;
    return /anytime touchdown scorer|any time touchdown scorer/.test(text);
  });
  if (!rows.length) return null;
  const bet = (odds && rows.find((row) => Number(row.odds) === odds)) || rows[0];
  const label = want3 ? "Add 3+ TDs" : want2 ? "Add 2+ TDs" : "Add anytime TD";
  return { person, bet, label };
}

function profileAskProp(profile, person, acts) {
  if (!profile || !person || typeof legSwapBox !== "function" || typeof legSwapOpen === "undefined") return;
  const id = String(person.key || person.name || "");
  if (!id) return;
  if (window.profileBetWho) profileBetWho.set(id, person);
  const key = `who:${id}`;
  const open = profile.querySelector(":scope > .find-tray-swap");
  if (legSwapOpen.get(key) === "who" && open) {
    legSwapOpen.delete(key);
    if (typeof legSwapDrill !== "undefined") legSwapDrill.delete(key);
    open.remove();
    return;
  }
  legSwapOpen.set(key, "who");
  if (typeof legSwapDrill !== "undefined") legSwapDrill.delete(key);
  const box = legSwapBox(key, "who");
  if (acts) acts.after(box);
  else profile.append(box);
}

function profileRecBag() {
  if (typeof homeRecs === "undefined" || !homeRecs) return [];
  const bag = [];
  const push = (pick) => { if (pick && !bag.includes(pick)) bag.push(pick); };
  push(homeRecs.golden);
  push(homeRecs.silver);
  push(homeRecs.bronze);
  (homeRecs.picks || []).forEach(push);
  return bag;
}

function profileRecSplit(subject) {
  const fold = (text) => typeof plainName === "function" ? plainName(text) : String(text || "").toLowerCase();
  const last = (name) => { const bit = String(name || "").split(" ").pop(); return bit && bit.length > 3 ? bit : ""; };
  const same = (name, want) => !!(name && want && (name === want || (last(want) && (name === last(want) || name.endsWith(` ${last(want)}`) || want.endsWith(` ${last(name)}`)))));
  const who = fold(subject && subject.name);
  const team = fold(subject && (subject.kind === "team" ? subject.name : subject.team));
  const game = fold(subject && subject.match);
  const direct = [];
  const related = [];
  profileRecBag().forEach((pick) => {
    const name = fold(pick.who || "");
    const label = fold(String(pick.label || "").split(/\s+—\s+/)[0]);
    const side = fold(pick.team || "");
    const match = fold(pick.match || "");
    const market = String(pick.market || "");
    const mine = !!(who && (name === who || label === who || label.startsWith(`${who} `)));
    const teamBet = /moneyline|spread|total/i.test(market) && (same(name, team) || same(side, team) || same(label, team));
    const onTeam = !!(team && (same(side, team) || same(name, team)));
    if (subject.kind === "game") {
      if (game && match === game) direct.push(pick);
      return;
    }
    if (subject.kind === "team") {
      if (teamBet || mine) direct.push(pick);
      else if (onTeam) related.push(pick);
      return;
    }
    if (mine) direct.push(pick);
    else if (onTeam || teamBet) related.push(pick);
  });
  return { direct, related };
}

function profileRecHit(pick) {
  if (!pick) return null;
  const board = document.querySelector("#desk-glass-in .find-board") || document.querySelector(".find-board");
  if (board && typeof startHit === "function") {
    const hit = startHit(board, pick);
    if (hit && hit.bet && hit.person) return hit;
  }
  const who = String(pick.who || "").trim();
  const people = (board && board.people) || [];
  const person = people.find((one) => one.name === who && (one.bets || []).some((bet) => bet.label === pick.label && String(bet.market || "") === String(pick.market || "")));
  const bet = person && (person.bets || []).find((row) => row.label === pick.label && String(row.market || "") === String(pick.market || "") && (!pick.match || row.match === pick.match));
  return person && bet ? { person, bet } : null;
}

function profileRecRow(pick) {
  const row = document.createElement("p");
  row.className = "find-profile-rec";
  const odds = Number(pick.odds);
  const price = odds > 0 ? `+${odds}` : odds < 0 ? String(odds) : "";
  const title = typeof homeRecTitle === "function" ? homeRecTitle(pick) : (pick.text || pick.label || pick.who || "");
  const tag = pick.golden ? "Golden Ticket" : pick.silver ? "Silver Ticket" : pick.bronze ? "Bronze Ticket" : "";
  row.innerHTML = `<span>${esc(title)}</span>${price ? `<i class="px">${esc(price)}</i>` : ""}${tag ? `<i class="tag">${esc(tag)}</i>` : ""}`;
  const hit = profileRecHit(pick);
  if (hit) {
    const go = document.createElement("button");
    go.type = "button";
    go.className = "find-profile-rec-bet";
    const on = typeof parlayLeg !== "undefined" && parlayLeg.has(parlayKey(hit.bet));
    go.textContent = on ? "In the parlay" : "Bet";
    go.disabled = on;
    go.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (go.disabled) return;
      profileAskPut(row, hit);
    });
    row.append(go);
  }
  if (pick && pick.match && pick.label && pick.who && !/^(spread|moneyline|total)$/i.test(String(pick.market || ""))) {
    const dive = document.createElement("span");
    dive.className = "find-profile-dive";
    const have = (Array.isArray(pick.dive) && pick.dive.length ? pick.dive.join(" ") : "") || String(pick.read || "").trim();
    if (have) dive.textContent = have;
    row.append(dive);
    const query = new URLSearchParams({ match: pick.match || "", kickoff: pick.kickoff || "", label: pick.label || "", market: pick.market || "", who: pick.who || "", team: pick.team || "", odds: pick.odds || "", sport: pick.sport || "" });
    fetch(`/api/pick-dive?${query}`, { credentials: "same-origin", cache: "no-store" }).then((reply) => (reply.ok ? reply.json() : null)).then((data) => {
      if (!data || !dive.isConnected) return;
      const text = (Array.isArray(data.dive) && data.dive.length ? data.dive.join(" ") : "") || String(data.read || "").trim();
      if (text) dive.textContent = text;
    }).catch(() => {});
  }
  return row;
}

function profileRecMount(parent, person) {
  if (!parent || !person) return;
  let host = parent.querySelector(":scope > .find-profile-recs");
  if (!host) {
    host = document.createElement("div");
    host.className = "find-profile-recs";
    const acts = parent.querySelector(":scope > .find-profile-acts");
    if (acts) acts.after(host);
    else parent.append(host);
  }
  const paint = () => {
    if (!host.isConnected) return;
    const split = profileRecSplit(person);
    host.replaceChildren();
    host.hidden = !split.direct.length && !split.related.length;
    if (split.direct.length) {
      const title = document.createElement("b");
      title.textContent = "Recommended";
      host.append(title);
      split.direct.forEach((pick) => host.append(profileRecRow(pick)));
    }
    if (split.related.length) {
      const fold = document.createElement("details");
      fold.className = "find-profile-related";
      const summary = document.createElement("summary");
      summary.textContent = "Related recommended";
      fold.append(summary);
      split.related.forEach((pick) => fold.append(profileRecRow(pick)));
      host.append(fold);
    }
  };
  paint();
  if (typeof homeRecs !== "undefined" && homeRecs && !homeRecs.loading && (homeRecs.picks || []).length) return;
  if (typeof homeRecsLoad === "function") homeRecsLoad();
  let tries = 0;
  const wait = setInterval(() => {
    const ready = typeof homeRecs !== "undefined" && homeRecs && !homeRecs.loading;
    if (!host.isConnected || ready || ++tries > 20) {
      clearInterval(wait);
      if (host.isConnected) paint();
    }
  }, 300);
}

function openPlayerPop(person, list, bets, prefer, anchor) {
  if (!person || person.kind !== "player") return null;
  const rows = (bets || person.bets || []).slice().sort((a, b) => findRank(b.odds) - findRank(a.odds));
  const golf = rows.some((bet) => bet.sport === "PGA");
  const key = String(person.key || person.name || "");
  if (!anchor) {
    const open = document.getElementById("find-profile-pop");
    if (open && open.dataset.key === key) { closePlayerPop(); return null; }
    closePlayerPop();
  }
  const board = list && list.closest(".find-board");
  const pop = anchor ? null : document.createElement("div");
  if (pop) { pop.id = "find-profile-pop"; pop.dataset.key = key; }
  const profile = document.createElement("div");
  profile.className = "find-profile";
  profile.setAttribute("role", "dialog");
  profile.setAttribute("aria-modal", "true");
  profile.setAttribute("aria-label", person.name);
  const x = document.createElement("button");
  x.type = "button";
  x.className = "find-profile-x";
  x.setAttribute("aria-label", "Close");
  x.innerHTML = "&times;";
  x.addEventListener("click", closePlayerPop);
  const bare = typeof plainName === "function" ? plainName(person.name) : String(person.name || "").toLowerCase();
  const teamName = person.team || (typeof clubOf !== "undefined" && bare && clubOf.get(bare)) || "";
  const posName = person.pos || (typeof clubSpot !== "undefined" && bare && clubSpot.get(bare)) || (typeof quickAddPersonPos === "function" ? quickAddPersonPos(person) : "") || "";
  if (teamName && !person.team) person.team = teamName;
  if (posName && !person.pos) person.pos = posName;
  const matchSaid = (() => {
    const bet = rows.find((row) => row.match) || (person.bets || []).find((row) => row.match);
    if (!bet || !bet.match) return "";
    if (typeof gameShortList === "function") return gameShortList([bet]);
    if (typeof gameShort === "function") return gameShort(bet.match);
    return bet.match;
  })();
  const logoHtml = (() => {
    if (!teamName) return "";
    if (typeof quickAddLogoImg === "function") return quickAddLogoImg(teamName);
    if (typeof parlayGameLogoImg === "function") return parlayGameLogoImg(teamName);
    if (typeof tdLogoHtml === "function") return tdLogoHtml(teamName);
    return "";
  })();
  const heading = document.createElement("h3");
  heading.className = "find-profile-title";
  heading.innerHTML = `${logoHtml}<span class="find-profile-who"><b>${esc(person.name)}</b><span class="rec-count">${!rows.length ? "No bets posted" : `${rows.length} available bet${rows.length === 1 ? "" : "s"}`}</span></span>`;
  const meta = document.createElement("p");
  meta.className = "find-profile-meta";
  meta.textContent = [posName, teamName, matchSaid].filter(Boolean).join(" · ");
  profile.append(x, heading);
  if (meta.textContent) profile.append(meta);
  if (rows.length && !golf) {
    const acts = document.createElement("span");
    acts.className = "find-profile-acts";
    const preferHit = prefer && prefer.bet ? { person: prefer.person || person, bet: prefer.bet, rec: true } : null;
    const already = preferHit && typeof parlayKey === "function" && typeof parlayLeg !== "undefined" && parlayLeg.has(parlayKey(preferHit.bet));
    const betIt = document.createElement("button");
    betIt.type = "button";
    betIt.className = "find-profile-bet";
    betIt.textContent = already ? "In the parlay" : betOnSay(person);
    betIt.disabled = !!already;
    betIt.addEventListener("click", () => {
      if (betIt.disabled) return;
      profileAskProp(profile, person, acts);
    });
    const scriptGo = document.createElement("button");
    scriptGo.type = "button";
    scriptGo.className = "find-game-script-go";
    scriptGo.textContent = "View game script";
    scriptGo.addEventListener("click", () => {
      closePlayerPop();
      window.saveGone = true;
      if (typeof paintParlay === "function") paintParlay();
      document.querySelectorAll("#desk-glass-in .find-start").forEach((node) => {
        node.hidden = true;
        node.classList.remove("find-start-open");
      });
      if (!board) return;
      const bet = (preferHit && preferHit.bet) || rows[0];
      if (!bet || !bet.match) return;
      const want = String(bet.match);
      const findMatch = () => [...board.querySelectorAll(".find-teams .find-match")].find((node) => {
        const named = node.dataset.parlayMatch || "";
        if (named && (named === want || want.includes(named) || named.includes(want))) return true;
        const sides = [...node.querySelectorAll(":scope > .find-side-go")].map((side) => side.textContent.split(",")[0].trim());
        return sides.length >= 2 && sides.every((side) => want.includes(side));
      });
      let match = findMatch();
      if (!match) {
        if (typeof startOpen === "function") startOpen(board, bet);
        else {
          const teams = board.querySelector(":scope > .find-teams");
          const listNode = board.querySelector(":scope > .find-list");
          const hits = board.querySelector(":scope > .find-hits:not(.find-tray)");
          const span = board.querySelector(":scope > .find-span");
          const more = board.querySelector(".find-games-go");
          if (!teams || !listNode) return;
          if (hits) hits.replaceChildren();
          teams.replaceChildren();
          listNode.replaceChildren();
          listNode.classList.remove("find-only-on");
          if (span) { span.classList.add("find-picked"); span.querySelectorAll(".find-games").forEach((node) => { node.open = false; }); }
          if (more) more.hidden = false;
          paintMatch(teams, bet, board.people || [], listNode, hits, true);
        }
        match = findMatch() || board.querySelector(".find-teams .find-match");
      }
      if (!match) return;
      if (!match.dataset.parlayMatch) match.dataset.parlayMatch = want;
      window.parlayGameWatch = match.dataset.parlayMatch || want;
      if (match.closest("[data-parlay-games]") && typeof parlayGameExpand === "function") parlayGameExpand(match.dataset.parlayMatch || want);
      else if (match.classList.contains("find-game-shut")) match.classList.remove("find-game-shut");
      const script = match.querySelector(":scope > .find-script:not(.find-bets)") || match.querySelector(":scope > .find-script");
      if (script) script.open = true;
      const head = match.querySelector(":scope > .find-when") || match;
      if (typeof gameScrollTo === "function") gameScrollTo(head);
      else head.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    acts.append(betIt, scriptGo);
    profile.append(acts);
  }
  if (anchor) anchor.replaceChildren(profile);
  else {
    pop.append(profile);
    pop.addEventListener("click", (event) => { if (event.target === pop) closePlayerPop(); });
    closePlayerPop.onKey = (event) => { if (event.key === "Escape") closePlayerPop(); };
    document.addEventListener("keydown", closePlayerPop.onKey);
    document.body.append(pop);
  }
  profileRecMount(profile, person);
  if (window.paintCard && !golf) {
    heading.after = (...nodes) => profile.append(...nodes);
    paintCard(list || profile, heading, person);
  }
  if (typeof scriptRecTag === "function") scriptRecTag();
  if (typeof wherePaint === "function") wherePaint();
  return profile;
}

function showCardInGame(anchor, person) {
  if (!anchor || !person) return false;
  const match = anchor.closest(".find-match");
  if (!match) return false;
  const list = match.closest(".find-board") && match.closest(".find-board").querySelector(".find-list");
  openPlayerPop(person, list);
  return true;
}

function fillRoster(roster, team, list, hits, people) {
  const stamp = (roster.stamp = (roster.stamp || 0) + 1);
  roster.hidden = true;
  roster.open = false;
  roster.replaceChildren();
  const sport = (team.bets && team.bets[0] && team.bets[0].sport) || "";
  Promise.all([fetch("/api/choose", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ list: "roster", name: team.name, sport }) }).then((res) => res.json()), fetch("/api/choose", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ list: "out" }) }).then((res) => res.json()).catch(() => ({}))]).then(([data, report]) => {
    if (stamp !== roster.stamp || !roster.isConnected) return;
    const rows = Array.isArray(data.players) ? data.players : [];
    if (!rows.length) return;
    const summary = document.createElement("summary");
    summary.textContent = "Players";
    const names = document.createElement("div");
    names.className = "find-names";
    roster.replaceChildren(summary, names);
    roster.hidden = false;
    const byName = new Map();
    const bare = (name) => plainName(name).replace(/ (jr|sr|ii|iii|iv|v)$/, ""); (people || []).forEach((item) => { if (item.kind === "player" && (item.bets || []).length) byName.set(bare(item.name), item); });
    const lined = [], quiet = [], folded = [];
    rows.forEach((row) => { const name = row && row.name || row; const hit = byName.get(bare(name)); if (hit) lined.push(hit); else if (row && row.fold) folded.push(name); else quiet.push(name); });
    const withProps = lined.length === 1 ? "1 has props" : `${lined.length} have props`;
    const kick = team.bets && team.bets[0] && team.bets[0].kickoff, day = kick ? new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(Date.parse(kick)) : "", club = plainName(String(team.name || "").replace(/\(.*?\)/g, "")), nick = club.split(" ").pop(), absent = new Set((report.out || []).filter((row) => { const side = plainName(row.team); return (side === club || (nick.length > 3 && side.endsWith(` ${nick}`))) && (!row.back || !day || day < row.back); }).map((row) => plainName(row.player)));
    summary.textContent = `${rows.length} players, ${withProps}${absent.size ? `, ${absent.size} out` : ""}`;
    lined.sort((a, b) => a.name.localeCompare(b.name));
    quiet.sort((a, b) => Number(absent.has(plainName(b))) - Number(absent.has(plainName(a))) || a.localeCompare(b));
    folded.sort((a, b) => a.localeCompare(b));
    names.replaceChildren();
    lined.forEach((hit) => {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.key = hit.key;
      button.textContent = absent.has(plainName(hit.name)) ? `${hit.name}, out` : hit.name;
      if (parlayPick.has(hit.key)) { button.classList.add("on"); button.setAttribute("aria-pressed", "true"); }
      button.addEventListener("click", () => {
        if (button.closest(".find-everyone")) { rosterOpenProps(hit, button); return; }
        if (showCardInGame(button, hit)) return;
        const field = document.querySelector(".find-board label.find input");
        const boardRoster = list.parentElement && list.parentElement.querySelector(":scope > .find-roster");
        if (field) { field.value = hit.name; field.dispatchEvent(new Event("input", { bubbles: true })); }
        showFind(list, hits, hit, boardRoster || roster, people);
      });
      names.append(button);
    });
    quiet.forEach((name) => { const span = document.createElement("span"); const gone = absent.has(plainName(name)); span.textContent = gone ? `${name}, out` : name; if (gone) span.className = "find-absent"; names.append(span); });
    if (folded.length) { const more = document.createElement("details"); more.style.flex = "1 0 100%"; const sum = document.createElement("summary"); sum.textContent = `Defense and the line, ${folded.length}`; more.append(sum); folded.forEach((name) => { const span = document.createElement("span"); const gone = absent.has(plainName(name)); span.textContent = gone ? `${name}, out` : name; if (gone) span.className = "find-absent"; more.append(span); }); names.append(more); } if (typeof rosterGroup === "function") rosterGroup(roster, names, lined, rows, team);
    const build = document.createElement("button");
    build.type = "button";
    build.className = "find-parlay";
    build.addEventListener("click", () => { const tray = list.closest(".find-board") && list.closest(".find-board").querySelector(".find-tray"); const fold = tray && tray.querySelector(".find-fold"); if (tray && tray.classList.contains("find-shut") && fold) fold.click(); let box = list.parentElement; while (box && box !== document.body && !(box.scrollHeight > box.clientHeight && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement; (box && box !== document.body ? box : window).scrollTo({ top: 0, behavior: "smooth" }); });
    roster.append(build);
    paintParlay();
  }).catch(() => {});
}

function rosterNear(card) {
  const legs = Array.isArray(card.legs) ? card.legs : [];
  if (legs.length < 2) return "";
  const known = typeof recName === "function" ? recName(card) : "";
  if (known) {
    const hits = known === "Five near 90% each" ? "five" : known === "Four near 80% each" ? "four" : "";
    const id = hits ? "hits" : Object.keys(window.CARD_NAMES || {}).find((key) => window.CARD_NAMES[key] === known) || "";
    return `This is the one on the board. ${rosterWho(id, hits, known)}.`;
  }
  const found = rosterScan(legs, Number(card.american));
  if (!found.length) return "";
  const [main, extra] = found; card.near = found;
  const winSay = {
    chalk: "This is the heavy-favorite stack. Built to cash.",
    four: "Four locks near 85%. Built to cash.",
    mid3: "Three favorites in the cash window.",
    win4: "Four favorites built to cash more often.",
    safe2: "Two legs that should cash.",
    weekSafe: "The safer week stack. Built to cash.",
    todayBet: "The ticket that should hit most often today.",
  };
  const who = rosterWho(main.id, main.part, main.name);
  const line = main.fit
    ? (winSay[main.id] ? `${winSay[main.id]} ${who}.` : `This matches ${who}.`)
    : `This is close to ${who}.${main.why ? ` ${main.why}` : ""}`;
  return extra ? `${line} ${extra.fit ? "It also matches" : "It is also close to"} ${rosterWho(extra.id, extra.part, extra.name)}.` : line;
}

function rosterWho(id, part, name) {
  const no = id && typeof strategyNo === "function" ? strategyNo(id, part || "") : "";
  return [no, name].filter(Boolean).join(", ");
}

function rosterScan(legs, price) {
  const n = legs.length;
  const odds = legs.map((leg) => Number(leg.odds));
  if (odds.some((o) => !Number.isFinite(o) || !o)) return [];
  const chance = (o) => (o < 0 ? Math.abs(o) / (Math.abs(o) + 100) : 100 / (o + 100));
  const probs = odds.map(chance);
  const blob = (leg) => `${leg.market || ""} ${leg.label || ""} ${leg.runner || ""}`.toLowerCase();
  const games = legs.map((leg) => String(leg.match || leg.gameId || ""));
  const split = games.every(Boolean) && new Set(games).size === n;
  const same = games.every(Boolean) && new Set(games).size === 1;
  const when = legs.map((leg) => {
    const t = Date.parse(leg.kickoff || "");
    if (!Number.isFinite(t)) return null;
    return {
      day: new Date(t).toLocaleDateString("en-CA", { timeZone: "America/New_York" }),
      hour: Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" }).format(t)),
      week: new Date(t).toLocaleDateString("en-US", { timeZone: "America/New_York", weekday: "short" }),
    };
  });
  const timed = when.every(Boolean);
  const days = timed && new Set(when.map((row) => row.day)).size === n;
  const yard = legs.every((leg) => /yd|yard/.test(blob(leg)));
  const alt = legs.every((leg) => /\balt\b|\+/.test(blob(leg)));
  const td = legs.every((leg) => /anytime touchdown scorer|any time touchdown scorer/.test(blob(leg)) && !/half|quarter|\b1st\b|first|last|either|\b[23]\+/.test(blob(leg)));
  const nfl = legs.every((leg) => String(leg.sport || "").toUpperCase() === "NFL");
  const shy = legs.some((leg) => /reception/.test(blob(leg)) && Number((blob(leg).match(/(\d+(?:\.\d+)?)/) || [])[1]) >= 4.5);
  const gap = (lo, hi) => Math.max(0, ...odds.map((o) => (o < lo ? lo - o : o > hi ? o - hi : 0)));
  const under = (need) => Math.max(0, ...probs.map((c) => Math.max(0, need - c) * 100));
  const side = (leg) => /^over\b/i.test(leg.runner || "") ? "over" : /^under\b/i.test(leg.runner || "") ? "under" : "";
  const won = Number.isFinite(price) && price ? Math.round(5 * (price > 0 ? price / 100 : 100 / Math.abs(price)) * 100) / 100 : NaN;
  const game = same ? "The legs are in one game." : "";
  const rows = [];
  const put = (id, name, part, fit, near, why, miss, pay) => { if (fit || near) rows.push({ id, name, part, fit: !!fit, why: fit ? "" : why, miss: fit ? 0 : miss, pay: !!pay }); };
  const both = (bits) => { const said = bits.filter(Boolean).map((bit) => bit.replace(/\.$/, "")); return said.length < 2 ? (said[0] ? `${said[0]}.` : "") : `${said[0]}, and ${said[1][0].toLowerCase()}${said[1].slice(1)}.`; };
  const short = probs.filter((c) => c < 0.75).length;
  put("safe2", "Safe 2-leg, both 75%+", "", n === 2 && split && under(0.75) === 0, n === 2 && under(0.75) <= 8, both([short > 1 ? "Both legs are under 75%." : short ? "One leg is under 75%." : "", game]), under(0.75) + (split ? 0 : 4));
  put("mid3", "3 legs, −250 to −400", "", n === 3 && split && gap(-400, -250) === 0, n === 3 && gap(-440, -210) <= 40, both([gap(-400, -250) ? "One leg is outside −250 to −400." : "", game]), gap(-400, -250) / 5 + (split ? 0 : 4));
  put("win4", "4 legs, −150 to −300", "", n === 4 && split && gap(-300, -150) === 0, n === 4 && gap(-340, -110) <= 40, both([gap(-300, -150) ? "One leg is outside −150 to −300." : "", game]), gap(-300, -150) / 5 + (split ? 0 : 4));
  put("plusLegs", "+100 to +200 legs", "", n === 2 && split && gap(100, 200) === 0, n === 2 && gap(60, 240) <= 40 && odds.every((o) => o > 0), both([gap(100, 200) ? "One leg is outside +100 to +200." : "", game]), gap(100, 200) / 5 + (split ? 0 : 4));
  const fav = odds.filter((o) => o >= -300 && o <= -120).length, dog = odds.filter((o) => o >= 100 && o <= 220).length;
  const favWide = odds.filter((o) => o >= -340 && o <= -100).length, dogWide = odds.filter((o) => o >= 70 && o <= 260).length;
  put("mix21", "2 favorites and 1 underdog", "", n === 3 && split && fav === 2 && dog === 1, n === 3 && favWide === 2 && dogWide === 1, both([fav === 2 && dog === 1 ? "" : "The prices are a little outside the favorite and underdog window.", game]), (fav === 2 && dog === 1 ? 0 : 6) + (split ? 0 : 4));
  const spread = Math.max(...odds) - Math.min(...odds);
  put("low3", "Low-variance 3-leg", "", n === 3 && split && gap(-230, -170) === 0 && spread <= 60, n === 3 && split && gap(-260, -140) <= 30 && spread <= 90, gap(-230, -170) ? "The prices are a little further apart." : "", gap(-230, -170) / 5 + Math.max(0, spread - 60) / 10);
  put("yards3", "3 yardage legs near 80% each", "", n === 3 && split && yard && probs.every((c) => c >= 0.75 && c <= 0.85), n === 3 && yard && probs.every((c) => c >= 0.67 && c <= 0.9), both([probs.some((c) => c < 0.75 || c > 0.85) ? "One leg is off an 80% price." : "", game]), Math.max(...probs.map((c) => Math.abs(c - 0.8) * 100)) + (split ? 0 : 4));
  const overs = legs.filter((leg) => side(leg) === "over").length, unders = legs.filter((leg) => side(leg) === "under").length;
  put("ou4", "2 overs and 2 unders", "", n === 4 && split && overs === 2 && unders === 2 && gap(-220, -110) === 0, n === 4 && overs === 2 && unders === 2 && gap(-260, -100) <= 40, both([gap(-220, -110) ? "One price is outside −220 to −110." : "", game]), gap(-220, -110) / 5 + (split ? 0 : 4));
  put("alt3", "Alt lines, 3 legs, 85%+", "", n === 3 && split && alt && under(0.85) === 0, n === 3 && alt && under(0.85) <= 8, both([under(0.85) ? "One leg is under 85%." : "", game]), under(0.85) + (split ? 0 : 4));
  put("games4", "4 legs, 4 different games", "", n === 4 && split && gap(-280, -140) === 0, n === 4 && gap(-320, -100) <= 40, both([gap(-280, -140) ? "One leg is outside −280 to −140." : "", split ? "" : "The legs are not four different games."]), gap(-280, -140) / 5 + (split ? 0 : 6));
  put("early3", "Early slate, 2 to 3 legs", "", timed && (n === 2 || n === 3) && when.every((row) => row.hour < 16) && split && gap(-300, -130) === 0, timed && (n === 2 || n === 3) && when.every((row) => row.hour < 16) && gap(-340, -100) <= 40, both([gap(-300, -130) ? "One leg is outside −300 to −130." : "", game]), gap(-300, -130) / 5 + (split ? 0 : 4));
  put("prime3", "Prime time, 3 legs", "", timed && n === 3 && when.every((row) => row.hour >= 19) && split && gap(-300, -130) === 0, timed && n === 3 && when.every((row) => row.hour >= 19) && gap(-340, -100) <= 40, both([gap(-300, -130) ? "One leg is outside −300 to −130." : "", game]), gap(-300, -130) / 5 + (split ? 0 : 4));
  put("weekend4", "Weekend special, 4 legs", "", timed && n === 4 && when.every((row) => row.week === "Sat" || row.week === "Sun") && split && gap(-260, -140) === 0, timed && n === 4 && when.every((row) => row.week === "Sat" || row.week === "Sun") && gap(-300, -100) <= 40, both([gap(-260, -140) ? "One leg is outside −260 to −140." : "", game]), gap(-260, -140) / 5 + (split ? 0 : 4));
  put("td2", "2 NFL players, 1 anytime TD each", "", n === 2 && td && nfl, n === 2 && td, nfl ? "" : "One leg is not NFL.", nfl ? 4 : 8);
  put("td3", "3 NFL players, 1 anytime TD each", "", n === 3 && td && nfl, n === 3 && td, nfl ? "" : "One leg is not NFL.", nfl ? 4 : 8);
  put("chalk", "Heavy favorites, one ticket", "", n >= 2 && n <= 4 && gap(-700, -400) === 0 && Number.isFinite(price) && Math.abs(price + 180) <= 40, n >= 2 && n <= 4 && gap(-740, -360) <= 40 && Number.isFinite(price) && Math.abs(price + 180) <= 80, gap(-700, -400) ? "One leg is outside −400 to −700." : "The parlay price is a little off −180.", gap(-700, -400) / 5 + (Number.isFinite(price) ? Math.abs(price + 180) / 10 : 9));
  put("four", "Four locks near 85%", "", n === 4 && yard && !shy && probs.every((c) => Math.abs(c - 0.85) <= 0.05), n === 4 && yard && !shy && probs.every((c) => Math.abs(c - 0.85) <= 0.08), "One leg is off an 85% price.", Math.max(...probs.map((c) => Math.abs(c - 0.85) * 100)));
  put("plus", "Four yardage legs near +250", "", n === 4 && yard && !shy && Number.isFinite(price) && Math.abs(price - 250) <= 40 && probs.every((c) => Math.abs(c - 0.73) <= 0.12), n === 4 && yard && !shy && Number.isFinite(price) && Math.abs(price - 250) <= 80 && probs.every((c) => Math.abs(c - 0.73) <= 0.16), "The parlay price is a little off +250.", Number.isFinite(price) ? Math.abs(price - 250) / 10 : 9);
  put("hits", "Five near 90% each", "five", n === 5 && yard && !shy && probs.every((c) => Math.abs(c - 0.9) <= 0.08), n === 5 && yard && !shy && probs.every((c) => Math.abs(c - 0.9) <= 0.12), "One leg is off a 90% price.", Math.max(...probs.map((c) => Math.abs(c - 0.9) * 100)));
  put("hits", "Four near 80% each", "four", n === 4 && yard && !shy && probs.every((c) => Math.abs(c - 0.8) <= 0.08), n === 4 && yard && !shy && probs.every((c) => Math.abs(c - 0.8) <= 0.12), "One leg is off an 80% price.", Math.max(...probs.map((c) => Math.abs(c - 0.8) * 100)));
  [[5, "pay5"], [10, "pay10"], [15, "pay15"], [20, "pay20"], [25, "pay25"], [50, "pay50"]].forEach(([target, id]) => {
    const off = Math.abs(won - target);
    put(id, `A $5 bet wins $${target}`, "", n >= 2 && n <= 4 && off <= 1.25, false, "", 0, true);
  });
  [["weekThree", "3 legs, different days, near −200", 3, -200], ["weekFive", "5 legs, different days, near −200", 5, -200], ["weekSafe", "3 legs, different days, near −350", 3, -350], ["weekEven", "3 legs, different days, near −100", 3, -100]].forEach(([id, name, count, aim]) => {
    const off = Number.isFinite(price) ? Math.abs(price - aim) : 99;
    put(id, name, "", n === count && days && off <= 40, n === count && days && off <= 80, "The price is a little off the one this strategy aims at.", off / 5);
  });
  const fits = rows.filter((row) => row.fit && !row.pay).sort((a, b) => a.miss - b.miss);
  if (fits.length) return fits.slice(0, 2);
  const near = rows.filter((row) => !row.pay && row.miss <= 12).sort((a, b) => a.miss - b.miss);
  const paid = rows.filter((row) => row.pay && row.miss <= 8).sort((a, b) => a.miss - b.miss)[0];
  if (near.length) return paid ? [near[0], paid] : [near[0]];
  return paid ? [paid] : [];
}

function goldBuild(list, group) {
  const board = list.closest(".find-board"), wait = document.createElement("div"); wait.className = "bet-load"; wait.innerHTML = `<span class="bet-bird"><img src="/scene/parrot-head.webp?v=1" alt=""></span><p></p>`; wait.querySelector("p").textContent = "Picking the legs."; if (board) { board.classList.add("find-wait"); board.append(wait); } const done = () => { if (wait.isConnected) wait.remove(); if (board && !board.querySelector(".bet-load")) board.classList.remove("find-wait"); };
  Promise.all(group.map((person) => { const chosen = [...parlayLeg.values()].filter((bet) => String(bet.label || "").startsWith(person.name)); if (chosen.length) return chosen; const bets = (person.bets || []).filter((bet) => Number(bet.odds)); return fetch("/api/choose", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ list: "mark", name: person.name, bets }) }).then((res) => res.json()).then((data) => { const picked = new Set((data.marks || []).map((mark) => mark.index)); const gold = bets.filter((bet, index) => picked.has(index)); return gold.length ? gold : bets.slice().sort((a, b) => findRank(a.odds) - findRank(b.odds)).slice(0, 12); }).catch(() => bets.slice().sort((a, b) => findRank(a.odds) - findRank(b.odds)).slice(0, 12)); })).then((books) => { done(); if (!list.isConnected) return; paintRosterParlay(list, rosterMix(books.map((bets) => ({ bets }))), group.length); }).catch(done);
}

function rosterMix(group) {
  let books = group.map((person) => (person.bets || []).filter((bet) => Number(bet.odds)).sort((a, b) => findRank(a.odds) - findRank(b.odds)));
  if (books.some((rows) => !rows.length)) return [];
  const full = books.reduce((n, rows) => n * rows.length, 1);
  if (full > 8000) { const keep = Math.max(2, Math.floor(8000 ** (1 / books.length))); books = books.map((rows) => rows.slice(0, keep)); }
  let sets = [[]];
  books.forEach((rows) => { const next = []; sets.forEach((set) => rows.forEach((bet) => next.push(set.concat(bet)))); sets = next; });
  const cards = sets.map((legs) => { const dec = legs.reduce((p, leg) => p * (1 + findRank(leg.odds)), 1); const price = dec >= 2 ? Math.round((dec - 1) * 100) : Math.round(-100 / (dec - 1)); return { american: price, legs }; }).filter((card) => Number.isFinite(card.american)).sort((a, b) => findRank(a.american) - findRank(b.american)); cards.total = full; return cards;
}

function openRead(box, card) {
  let hold = box.querySelector(".find-research"); const go = box.querySelector(".find-more");
  if (hold) { hold.hidden = !hold.hidden; if (go) go.textContent = hold.hidden ? "See the read" : "Hide the read"; return; }
  hold = document.createElement("div"); hold.className = "find-research"; box.append(hold); if (go) go.textContent = "Hide the read";
  card.legs.forEach((leg) => { const raw = String(leg.label || "").split(/\s+—\s+/)[0].trim(); const who = leg.player || raw.split(/\d/)[0].replace(/\s+(over|under)\b.*$/i, "").trim(); const block = document.createElement("div"); block.className = "find-leg-read"; const when = leg.kickoff && window.when ? `${window.when(leg.kickoff)} ET` : ""; const title = document.createElement("p"); title.className = "rec-gist"; const prop = who && raw.toLowerCase().startsWith(who.toLowerCase()) ? raw.slice(who.length).trim() : raw; const spot = [leg.match, when].filter(Boolean).join(", "); title.innerHTML = `${who ? `<i class="who">${esc(who)}</i>` : ""}${prop ? ` <i class="prop">${esc(prop)}</i>` : ""}${spot ? `<em>${esc(spot)}</em>` : ""}`; if (leg.sport) { const badge = document.createElement("b"); badge.className = "leg-league"; badge.textContent = leg.sport; block.append(badge); } block.append(title); hold.append(block); const bet = { label: raw, market: leg.market || "", odds: Number(leg.odds), sport: leg.sport || "" }; fetch("/api/choose", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ list: "why", name: who, text: raw, sport: leg.sport || "", bet }) }).then((res) => res.json()).then((data) => { if (!hold.isConnected || !data) return; if (data.why) { const why = document.createElement("p"); why.className = "find-why"; why.textContent = data.why; block.append(why); } if (data.spans) { const log = document.createElement("div"); log.className = "find-log"; data.spans.split(". ").forEach((bit) => { const cut = bit.replace(/\.$/, "").split(", "); const item = document.createElement("span"); const b = document.createElement("b"); b.textContent = cut[0]; item.append(b, document.createTextNode(cut.slice(1).join(", ") || "")); log.append(item); }); block.append(log); } if (data.lean) { const lean = document.createElement("p"); lean.className = "find-dive find-lean"; lean.textContent = data.lean; block.append(lean); } if (window.tuckHist) tuckHist(block); }).catch(() => {}); });
}

function paintRosterParlay(list, cards, count) {
  markFind.stamp = (markFind.stamp || 0) + 1;
  const games = list.parentElement && list.parentElement.querySelector(".find-games");
  if (games) games.open = false;
  list.replaceChildren(); list.classList.remove("find-only-on");
  const rows = Array.isArray(cards) ? cards : [];
  const heading = document.createElement("h3");
  heading.textContent = rows.length ? `${rows.length === 1 ? `1 ${count}-leg parlay` : `${rows.length} ${count}-leg parlays`}` : "No parlay";
  list.append(heading);
  if (!rows.length) { const note = document.createElement("p"); note.className = "quiet"; note.textContent = "Nothing posted for one of these players."; list.append(note); return; }
  if (cards.total > rows.length) { const more = document.createElement("p"); more.className = "quiet"; more.textContent = `Showing ${rows.length} of ${cards.total}. These are the shortest prices.`; list.append(more); }
  if (rows.every((card) => new Set(card.legs.map((leg) => leg.match || "")).size === 1)) { const note = document.createElement("p"); note.className = "quiet"; note.textContent = "These legs are in one game, so FanDuel's same-game button can charge a different number."; list.append(note); }
  const pending = [];
  rows.forEach((card) => {
    const box = document.createElement("div");
    box.className = "rec-bet open";
    const price = Number(card.american);
    const tag = Number.isFinite(price) ? (price > 0 ? `+${price}` : String(price)) : "";
    const head = document.createElement("b");
    head.innerHTML = [tag && `<i class="px">${esc(tag)}</i>`, findPct(price) && `<i class="pct">${esc(findPct(price))}</i>`, tag && findCash(price) && `<i class="pay">${esc(`$5 profits ${findCash(price)}`)}</i>`, ((legs) => { const games = (legs || []).map((leg) => String(leg.match || leg.gameId || "")); return games.length > 1 && games.every(Boolean) && new Set(games).size === 1; })(card.legs) && `<i class="sg">Same game</i>`].filter(Boolean).join("");
    box.append(head); const ticket = { title: `${count}-leg parlay`, american: card.american, impliedPct: findPct(price), legs: card.legs }; const share = document.createElement("button"); share.type = "button"; share.className = "share-bet"; share.dataset.share = "rec"; share.dataset.shareId = String((window.recTickets = window.recTickets || []).push({ ticket, name: ticket.title }) - 1); share.setAttribute("aria-label", "Share this bet"); const more = document.createElement("button"); more.type = "button"; more.className = "find-more"; more.textContent = "See the read"; more.addEventListener("click", () => openRead(box, card)); box.append(share, more);
    pending.push([box, card]);
    const keys = [];
    card.legs.forEach((leg) => {
      const odds = Number(leg.odds);
      const legTag = Number.isFinite(odds) ? (odds > 0 ? `+${odds}` : String(odds)) : "";
      const raw = String(leg.label || "").split(/\s+—\s+/)[0].trim();
      const said = typeof recThing === "function" ? recThing(raw, leg.market || "") : raw;
      const line = document.createElement("p");
      line.className = "rec-gist";
      line.dataset.key = `${raw}|${odds}`;
      line.dataset.who = raw.split(/\d/)[0].replace(/\s+(over|under)\b.*$/i, "").trim();
      line.dataset.said = said;
      line.textContent = [legTag, findPct(odds), legTag ? `$5 profits ${findCash(odds)}` : "", said].filter(Boolean).join(" · ");
      box.append(line);
      keys.push(line.dataset.key);
    });
    box.dataset.keys = keys.join("~");
    box.dataset.won = String(Math.round((price < 0 ? 500 / -price : price / 20) * 100) / 100);
    list.append(box);
  });
  if (typeof siftParlays === "function") siftParlays(list, pending, count);
  const hold = list.parentElement && list.parentElement.querySelector(".find-teams"); if (hold) { hold.querySelectorAll(".find-body").forEach((node) => { node.hidden = true; }); hold.querySelectorAll(".find-side-go").forEach((node) => node.classList.remove("on")); } heading.scrollIntoView({ block: "start" });
}

function pgaKind(bet) {
  const market = String(bet.market || "").toLowerCase();
  if (market === "win only" || market.includes("tournament")) return "To win the tournament";
  if (market === "top 5" || market === "top 10" || market === "top 20") return market.replace("t", "T");
  if (market.startsWith("3 ball")) return "3-ball";
  if (market.includes("match")) return "Matchup";
  return bet.market || "Bet";
}

function paintField(holder, game, people, list, hits) {
  const match = document.createElement("div");
  match.className = "find-match find-pga";
  const when = document.createElement("p");
  when.className = "find-when";
  when.textContent = [game.match, game.kickoff && window.when ? `${window.when(game.kickoff)} ET` : ""].filter(Boolean).join(", ");
  const note = document.createElement("p");
  note.className = "quiet";
  note.textContent = "Shortest price first. That is who the book likes for that bet.";
  match.append(when, note);
  if (typeof pgaScript === "function") pgaScript(match, game, people);
  const rows = [];
  people.forEach((person) => { if (person.kind !== "player") return; (person.bets || []).forEach((bet) => { if (bet.match === game.match && bet.kickoff === game.kickoff) rows.push({ person, bet }); }); });
  const groups = new Map();
  rows.forEach((row) => { const name = pgaKind(row.bet); groups.set(name, (groups.get(name) || []).concat(row)); });
  const order = ["To win the tournament", "Top 5", "Top 10", "Top 20", "Matchup", "3-ball"];
  if (!rows.length) { const none = document.createElement("p"); none.className = "quiet"; none.textContent = "No player bets are posted for this tournament yet."; match.append(none); }
  [...groups.keys()].sort((a, b) => ((order.indexOf(a) + 1) || 9) - ((order.indexOf(b) + 1) || 9)).forEach((name) => {
    const group = document.createElement("details");
    group.className = "find-pga-group";
    const head = document.createElement("summary");
    const picks = groups.get(name);
    head.className = "find-pga-head";
    head.textContent = `${name}, ${picks.length}`;
    group.append(head);
    picks.sort((a, b) => findRank(a.bet.odds) - findRank(b.bet.odds)).forEach(({ person, bet }) => {
      const price = Number(bet.odds), shown = price > 0 ? `+${price}` : String(price);
      const pick = document.createElement("button");
      pick.type = "button";
      pick.className = "find-side-go";
      pick.textContent = `${person.name}, ${shown}`;
      pick.addEventListener("click", () => showFind(list, hits, person, null, people));
      group.append(pick);
    });
    match.append(group);
  });
  holder.append(match);
}

function paintMatch(holder, game, people, list, hits, noted) {
  if (game.sport === "PGA") { paintField(holder, game, people, list, hits); return; }
  const match = document.createElement("div"); match.className = "find-match"; const body = document.createElement("div"); body.className = "find-body"; body.hidden = true;
  (game.match.includes(" @ ") ? game.match.split(" @ ") : game.match.split(" v ").reverse()).map((side) => side.replace(/\s*\([^)]*\)/g, "").trim().toLowerCase()).forEach((side) => {
    const person = people.find((item) => item.name.toLowerCase() === side) || people.find((item) => side.includes(item.name.toLowerCase()) && item.name.length > 3);
    if (!person) return;
    const bets = (person.bets || []).filter((bet) => bet.match === game.match && bet.kickoff === game.kickoff).sort((a, b) => findRank(b.odds) - findRank(a.odds));
    const pick = document.createElement("button"); pick.type = "button"; pick.className = "find-side-go"; pick.textContent = `${person.name}, ${bets.length} ${bets.length === 1 ? "bet" : "bets"}`; const panel = document.createElement("div"); panel.className = "find-side"; panel.hidden = true; const tabs = document.createElement("div"); tabs.className = "find-tabs"; const teamGo = document.createElement("button"); teamGo.type = "button"; teamGo.className = "find-tab"; teamGo.textContent = `Team bets, ${bets.length}`; const playerGo = document.createElement("button"); playerGo.type = "button"; playerGo.className = "find-tab"; playerGo.textContent = "Player bets"; const teamPane = document.createElement("div"); teamPane.className = "find-pane"; teamPane.hidden = true; const playerPane = document.createElement("div"); playerPane.className = "find-pane"; playerPane.hidden = true; const players = document.createElement("details"); players.className = "find-roster"; players.open = true; playerPane.append(players); fillRoster(players, person, list, hits, people); const swap = (pane, go) => { const show = pane.hidden; panel.querySelectorAll(".find-pane").forEach((node) => { node.hidden = true; }); panel.querySelectorAll(".find-tab").forEach((node) => node.classList.remove("on")); pane.hidden = !show; if (show) go.classList.add("on"); }; teamGo.addEventListener("click", () => swap(teamPane, teamGo)); playerGo.addEventListener("click", () => { swap(playerPane, playerGo); if (!playerPane.hidden) players.open = true; }); tabs.append(teamGo, playerGo); panel.append(tabs, teamPane, playerPane);
    const grouped = new Map(); bets.forEach((bet) => { const name = bet.market || "Bets"; const rows = grouped.get(name) || []; rows.push(bet); grouped.set(name, rows); }); grouped.forEach((rows, name) => { const head = document.createElement("p"); head.className = "find-market"; head.textContent = `${name}, ${rows.length} ${rows.length === 1 ? "bet" : "bets"}`; teamPane.append(head); rows.forEach((bet) => { const price = Number(bet.odds); const shown = price > 0 ? `+${price}` : String(price); const row = document.createElement("div"); row.className = "rec-bet open"; row.dataset.odds = String(price || ""); row.dataset.kind = /spread/i.test(name) ? "Spread" : /total/i.test(name) ? "Total" : /moneyline|winner/i.test(name) ? "Moneyline" : /kick/i.test(name) ? "Kicking" : (typeof propKind === "function" ? propKind(`${bet.label} ${name}`) : "Other"); const title = document.createElement("b"); title.textContent = [shown, findPct(price), `$5 profits ${findCash(price)}`].filter(Boolean).join(" · "); const line = document.createElement("p"); line.className = "rec-gist"; line.textContent = bet.label; row.append(title, line); teamPane.append(row); }); }); if (typeof siftKinds === "function") siftKinds(teamPane);
    if (match.querySelector(".find-side-go")) { const at = document.createElement("b"); at.className = "find-at"; at.textContent = "@"; match.append(at); }
    match.append(pick); body.append(panel); pick.addEventListener("click", () => { const show = panel.hidden; match.querySelectorAll(".find-side").forEach((node) => { node.hidden = true; }); match.querySelectorAll(".find-side-go").forEach((node) => node.classList.remove("on")); panel.hidden = !show; body.hidden = !show; if (show) { pick.classList.add("on"); if (playerPane.hidden && teamPane.hidden) swap(playerPane, playerGo); players.open = true; } });
  });
  const stamp = document.createElement("p"); stamp.className = "find-when"; stamp.textContent = game.kickoff && window.when ? `${window.when(game.kickoff)} ET` : ""; if (stamp.textContent) match.append(stamp); if (typeof gameGuide === "function") gameGuide(match, people, list, hits, noted); if (typeof trayLockPast === "function") trayLockPast(match, game); match.append(body); holder.append(match); if (noted === true && /^(NBA|NFL|NHL)$/.test(String(game.sport || "")) && typeof gameWait === "function") { gameWait(match, "notes"); gameWait(match, "script"); } if (typeof beatLine === "function") beatLine(match, game); if (typeof paintTotal === "function") paintTotal(holder, game, people); if (typeof paintScores === "function") paintScores(holder, game, people, list, hits); if (typeof paintGameFour === "function") paintGameFour(holder, game); if (noted) loadGame(holder, game, false); if (noted === true && typeof clubGame === "function") clubGame(holder, game);
}

function loadGame(holder, game, open) {
  const box = document.createElement("details"); box.className = "find-brief find-team-bets"; box.open = !!open; const sum = document.createElement("summary"); sum.innerHTML = `<b class="find-script-head">Game details</b>`; const wait = document.createElement("p"); wait.className = "quiet"; wait.textContent = "Looking up the game."; box.append(sum, wait); const match = holder.classList.contains("find-match") ? holder : [...holder.querySelectorAll(".find-match")].pop(); const anchor = match && (match.querySelector(":scope > .find-stacks") || match.querySelector(":scope > .find-everyone") || match.querySelector(":scope > .find-body")); if (anchor) { box.style.gridColumn = "1 / -1"; anchor.before(box); } else if (match) match.append(box); else holder.append(box);
  const paint = (data) => { if (!box.isConnected || !data) return false; const sections = data.sections || []; if (!data.lead && !sections.length) return false; box.replaceChildren(sum); if (data.lead) { const lead = document.createElement("p"); lead.className = "find-dive"; lead.textContent = data.lead; box.append(lead); } sections.forEach((section) => { const block = document.createElement("div"); block.className = "find-note"; const name = document.createElement("b"); name.textContent = section.name; block.append(name); if (section.script) (section.lines || []).forEach((text) => { const row = document.createElement("p"); row.className = "find-why"; row.textContent = text; block.append(row); }); const cols = section.cols || []; if (cols.length) { const grid = document.createElement("div"); grid.className = "find-cols"; cols.forEach((col) => { const cell = document.createElement("div"); if (col.title) { const title = document.createElement("strong"); title.textContent = col.title; cell.append(title); } (col.lines || []).forEach((text) => { if (/( min\.| of the plays)/.test(text) && /^(Last |This season|Career)/.test(text)) { const log = document.createElement("div"); log.className = "out-min"; text.replace(/\.$/, "").split(". ").forEach((bit) => { const cut = bit.split(", "); const item = document.createElement("span"); const name = document.createElement("b"); name.textContent = cut[0]; item.append(name, document.createTextNode(cut.slice(1).join(", ") || "")); log.append(item); }); cell.append(log); return; } const row = document.createElement("span"); row.textContent = text; cell.append(row); }); grid.append(cell); }); block.append(grid); } (section.script ? [] : (section.lines || [])).forEach((text) => { const row = document.createElement("p"); row.textContent = text; block.append(row); }); if (section.text && !cols.length && !(section.lines || []).length) { const row = document.createElement("p"); row.textContent = section.text; block.append(row); } box.append(block); }); return true; };
  if (window.noteGame) window.noteGame(game).then((data) => { if (!box.dataset.server) paint(data); }).catch(() => { if (!box.dataset.server && !box.querySelector("b") && wait.isConnected) wait.textContent = "The game notes did not load."; });
  fetch("/api/choose", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ list: "game", match: game.match, sport: game.sport, kickoff: game.kickoff, espnId: game.espnId || "" }) }).then((res) => res.json()).then((data) => { if (paint(data)) box.dataset.server = "1"; else if (!box.querySelector("b") && wait.isConnected) wait.textContent = "The game notes did not load."; }).catch(() => { if (!box.querySelector("b") && wait.isConnected) wait.textContent = "The game notes did not load."; }).finally(() => { if (typeof gameWaitDone === "function") gameWaitDone(match, "notes"); });
}

function findPlayerTeam(person) {
  const fold = (text) => typeof plainName === "function" ? plainName(text) : String(text || "").toLowerCase();
  if (person && person.team) return fold(person.team);
  const bare = fold(person && person.name).replace(/ (jr|sr|ii|iii|iv|v)$/, "");
  if (typeof clubOf !== "undefined" && clubOf.get(bare)) return fold(clubOf.get(bare));
  return "";
}

function findShowPlayers(holder, person) {
  const match = holder && [...holder.querySelectorAll(".find-match")].find((node) => !node.classList.contains("find-pga"));
  if (!match) return;
  match.classList.remove("find-game-shut");
  const foldBtn = match.querySelector(":scope > .find-when .find-game-fold");
  if (foldBtn) foldBtn.textContent = "Hide ▴";
  const want = findPlayerTeam(person);
  const go = want && [...match.querySelectorAll(":scope > .find-side-go")].find((btn) => {
    const text = typeof plainName === "function" ? plainName(String(btn.textContent || "").split(",")[0]) : "";
    const last = want.split(" ").pop();
    return text === want || text.endsWith(` ${want}`) || text.startsWith(`${want} `) || (last && last.length > 3 && (text.endsWith(` ${last}`) || text === last));
  });
  if (go && !go.classList.contains("on")) go.click();
  const players = match.querySelector(":scope > .find-everyone");
  const target = players || match;
  target.style.scrollMarginTop = "5.5rem";
  if (typeof gameScrollTo === "function") gameScrollTo(target);
  else target.scrollIntoView({ block: "start" });
}

function searchPlayerGame(person, people) {
  const own = (person.bets || []).find((bet) => bet.match && bet.sport !== "PGA");
  if (own) return own;
  const team = findPlayerTeam(person);
  if (!team || !people) return null;
  const games = [...loadedGames(people, "today"), ...loadedGames(people, "week")];
  const last = team.split(" ").pop();
  return games.find((game) => { const text = plainName(game.match); return text.includes(team) || (last && last.length > 3 && text.includes(last)); }) || null;
}

function searchGameGo(profile, person, people, list, hits) {
  const game = searchPlayerGame(person, people);
  if (!profile || !game || profile.querySelector(".find-search-game")) return;
  let acts = profile.querySelector(".find-profile-acts");
  if (!acts) {
    acts = document.createElement("span");
    acts.className = "find-profile-acts";
    const meta = profile.querySelector(".find-profile-meta");
    (meta || profile.querySelector("h3")).after(acts);
  }
  const go = document.createElement("button");
  go.type = "button";
  go.className = "find-game-script-go find-search-game";
  const short = typeof gameShort === "function" ? gameShort(game.match) : "";
  go.textContent = short ? `The game, ${short}` : "The game";
  go.addEventListener("click", () => {
    const board = list && list.closest(".find-board");
    const holder = board && board.querySelector(":scope > .find-teams");
    if (!holder) return;
    holder.replaceChildren();
    holder.dataset.who = person.name || "";
    const span = board.querySelector(":scope > .find-span");
    if (span) { span.classList.add("find-picked"); const more = span.querySelector(".find-games-go"); if (more) more.hidden = false; span.querySelectorAll(".find-games").forEach((node) => { node.open = false; }); }
    paintMatch(holder, game, people, list, hits, true);
    findShowPlayers(holder, person);
  });
  acts.append(go);
}

function searchShowCard(list, hits, person, people, kind, tip) {
  const glass = document.getElementById("desk-glass-in");
  const held = glass ? glass.scrollTop : 0;
  hits.replaceChildren();
  if (typeof clubTheme === "function") clubTheme(list, person);
  const holder = list.parentElement && list.parentElement.querySelector(".find-teams");
  if (holder) holder.replaceChildren();
  const board = list && list.closest(".find-board");
  if (board) board.classList.remove("find-td-on");
  list.replaceChildren();
  list.classList.remove("find-only-on", "find-td-board");
  const bets = (person.bets || []).slice().sort((a, b) => findRank(b.odds) - findRank(a.odds));
  const profile = openPlayerPop(person, list, bets, profileTdBet(person, kind, tip));
  if (profile && typeof manageSearchTake === "function") manageSearchTake(profile);
  const keep = () => { if (glass && glass.scrollTop !== held) glass.scrollTop = held; };
  keep();
  requestAnimationFrame(keep);
}

function showFind(list, hits, person, roster, people, keep, kind, tip) {
  if (person.kind !== "player" || (person.bets || []).some((bet) => bet.sport === "PGA")) closePlayerPop();
  const games = list.parentElement && list.parentElement.querySelector(".find-games");
  if (games) games.open = false;
  const bets = (person.bets || []).slice().sort((a, b) => findRank(b.odds) - findRank(a.odds));
  const golf = bets.some((bet) => bet.sport === "PGA");
  if (person.kind === "player" && !golf) { searchShowCard(list, hits, person, people, kind, tip); return; }
  hits.replaceChildren(); if (typeof clubTheme === "function") clubTheme(list, person);
  if (roster && !keep) fillRoster(roster, person, list, hits, people);
  const holder = list.parentElement && list.parentElement.querySelector(".find-teams"); if (holder) { holder.replaceChildren(); holder.dataset.who = person.kind === "player" ? person.name : ""; const span = list.parentElement.querySelector(".find-span"); if (span) { span.classList.add("find-picked"); const go = span.querySelector(".find-games-go"); if (go) go.hidden = false; span.querySelectorAll(".find-games").forEach((node) => { node.open = false; }); } const seen = new Set(); bets.forEach((bet) => { const key = `${bet.match}|${bet.kickoff}`; if (!bet.match || seen.has(key)) return; seen.add(key); paintMatch(holder, bet, people, list, hits, person.kind === "player" ? true : "shut"); }); }
  const board = list && list.closest(".find-board"); if (board) board.classList.remove("find-td-on");
  list.replaceChildren(); list.classList.remove("find-only-on", "find-td-board");
  // Team / game search: THE GAME above already has team bets and player bets.
  if (person.kind !== "player") {
    profileRecMount(list, person);
    if (!bets.length) {
      const note = document.createElement("p");
      note.textContent = "Nothing posted for that name.";
      list.append(note);
    }
    return;
  }
  const heading = document.createElement("h3");
  heading.innerHTML = `${esc(person.name)}${person.pos || person.team ? `, ${esc([person.pos, person.team].filter(Boolean).join(", "))}` : ""} <span class="rec-count">${!bets.length ? "No bets posted" : `${bets.length} available bet${bets.length === 1 ? "" : "s"}`}</span>`;
  list.append(heading);
  if (!bets.length) {
    const note = document.createElement("p");
    note.textContent = "Nothing posted for that name.";
    list.append(note);
    return;
  }
  bets.forEach((bet, index) => {
    const price = Number(bet.odds);
    const shown = price > 0 ? `+${price}` : String(price);
    const row = document.createElement("div");
    row.className = "rec-bet open";
    row.dataset.i = String(index);
    const head = document.createElement("b");
    head.innerHTML = [shown && `<i class="px">${esc(shown)}</i>`, findPct(price) && `<i class="pct">${esc(findPct(price))}</i>`, findCash(price) && `<i class="pay">${esc(`$5 profits ${findCash(price)}`)}</i>`].filter(Boolean).join("") + (bet.sport ? `<b class="leg-league">${esc(bet.sport)}</b>` : "");
    const line = document.createElement("p");
    line.className = "rec-gist";
    const when = bet.kickoff && typeof window.when === "function" ? `${window.when(bet.kickoff)} ET` : "";
    const raw = String(bet.label || "").trim(), rest = raw.replace(person.name, "").trim(), market = String(bet.market || "").replace(person.name, "").replace(/^\s*-\s*/, "").trim(), unit = market.replace(/^(alt|alternate)\s+/i, ""), named = !rest || /^(over|under)$/i.test(rest), hasUnit = /pts|points|rebounds?|\brebs?\b|assists?|\basts?\b|threes?|yards?|goals?|shots?|steals?|blocks?/i.test(rest), said = bet.sport === "PGA" ? raw : !hasUnit && unit ? [person.name || raw, rest, unit].filter(Boolean).join(" ") : (named ? [person.name || raw, [rest, market].filter(Boolean).join(" ")].filter(Boolean).join(" ") : raw);
    const prop = person.name && said.toLowerCase().startsWith(person.name.toLowerCase()) ? said.slice(person.name.length).trim() : said; const spot = [bet.match, when].filter(Boolean).join(", ");
    line.innerHTML = `${person.name ? `<i class="who">${esc(person.name)}</i>` : ""}${prop ? ` <i class="prop">${esc(prop)}</i>` : ""}${spot ? `<em>${esc(spot)}</em>` : ""}`;
    const leg = document.createElement("button"); leg.type = "button"; leg.className = "find-leg"; leg.dataset.key = parlayKey(bet); leg.textContent = parlayLeg.has(leg.dataset.key) ? "In the parlay" : "Add this leg"; if (parlayLeg.has(leg.dataset.key)) leg.classList.add("on"); leg.addEventListener("click", () => { if (parlayLeg.has(leg.dataset.key) || parlayLeg.size >= 8) return; parlayLeg.set(leg.dataset.key, bet); if (person.kind === "player" && !parlayPick.has(person.key) && parlayPick.size < 8) parlayPick.set(person.key, person); paintParlay(); }); const share = document.createElement("button"); share.type = "button"; share.className = "share-bet"; share.dataset.share = "rec"; const ticket = { title: said, american: price, impliedPct: findPct(price), game: bet.match || "", kickoff: bet.kickoff || "", legs: [{ label: said, odds: price, market: bet.market || "", kickoff: bet.kickoff || "" }] }; share.dataset.shareId = String((window.recTickets = window.recTickets || []).push({ ticket, name: said }) - 1); share.setAttribute("aria-label", "Share this bet"); row.append(head, line, leg, share);
    row.dataset.kind = typeof propKind === "function" ? ((full, seen) => full === "PRA" && seen !== "PRA" ? seen : full)(propKind(`${said} ${market}`), propKind(said)) : ""; row.dataset.odds = String(bet.odds || ""); row.dataset.market = market; list.append(row);
  });
  if (typeof siftKinds === "function" && !golf) siftKinds(list, kind); if (person.kind === "player" && !golf) markFind(list, person.name, bets);
}

function markFind(list, name, bets) {
  const stamp = (markFind.stamp = (markFind.stamp || 0) + 1), wait = document.createElement("div"), board = list.closest(".find-board"); wait.className = "find-looking"; wait.innerHTML = `<img src="/scene/parrot-head.webp?v=1" alt=""><p></p>`; wait.querySelector("p").textContent = `Looking up ${name}.`; const top = list.querySelector("h3"); if (top) top.after(wait); else list.prepend(wait);
  fetch("/api/choose", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ list: "mark", name, bets }) }).then((res) => res.json()).then((data) => {
    if (wait.isConnected) wait.remove(); if (board && !board.querySelector(".bet-load")) board.classList.remove("find-wait"); if (stamp !== markFind.stamp || !list.isConnected || !data.known) return;
    const marks = Array.isArray(data.marks) ? data.marks : [];
    const note = document.createElement("p");
    note.className = "quiet";
    note.textContent = marks.length === 1 ? `On 1 of these, ${name} has done it more often than the price says.` : marks.length ? `On ${marks.length} of these, ${name} has done it more often than the price says.` : `None of these show ${name} doing it more often than the price says.`;
    const heading = list.querySelector("h3");
    if (heading) heading.after(note);
    if (!marks.length) { [...list.querySelectorAll(".rec-bet")].forEach((row) => { if (typeof askRead === "function") askRead(row, name); }); return; } const shared = [...new Set(marks.flatMap((mark) => mark.notes || []))].filter((line) => marks.filter((mark) => (mark.notes || []).includes(line)).length * 2 >= marks.length);
    const byIndex = new Map(marks.map((mark) => [Number(mark.index), mark]));
    const marked = [];
    const rest = [];
    [...list.querySelectorAll(".rec-bet")].forEach((row) => {
      const mark = byIndex.get(Number(row.dataset.i));
      if (!mark) { if (typeof askRead === "function") askRead(row, name); rest.push(row); return; }
      const why = document.createElement("p");
      why.className = "find-why";
      why.textContent = mark.why;
      row.append(why); if (mark.spans) { const log = document.createElement("div"); log.className = "find-log"; mark.spans.split(". ").forEach((bit) => { const [label, value] = bit.replace(/\.$/, "").split(", "); const item = document.createElement("span"); const name = document.createElement("b"); name.textContent = label; item.append(name, document.createTextNode(value || "")); log.append(item); }); row.append(log); if (mark.lean) { const lean = document.createElement("p"); const show = /^(Targets|Carries|Passes) /.test(mark.lean); lean.className = show ? "find-why" : "find-dive find-lean"; lean.textContent = mark.lean; if (show) why.after(lean); else row.append(lean); } } const own = (mark.notes || []).filter((line) => !shared.includes(line)); if (own.length) { const dive = document.createElement("p"); dive.className = "find-dive"; dive.textContent = own.join(" · "); row.append(dive); }
      if (window.tuckHist) tuckHist(row); row.dataset.gap = String(mark.gap);
      row.classList.add("find-mark");
      marked.push(row);
    });
    marked.sort((a, b) => Number(b.dataset.gap) - Number(a.dataset.gap));
    const button = document.createElement("button");
    button.type = "button"; button.className = "find-show";
    const filtering = typeof kindOn === "function" && kindOn(list); if (!filtering) list.classList.add("find-only-on"); button.textContent = "Show all";
    button.addEventListener("click", () => { const all = button.textContent === "Show all"; if (all) { list.classList.remove("find-only-on"); list.querySelectorAll(".find-kinds .find-names button.on").forEach((chip) => chip.click()); const wipe = list.querySelector(".find-kinds .find-clear"); if (wipe) wipe.click(); } else list.classList.add("find-only-on"); button.textContent = all ? `Show the ${marked.length}` : "Show all"; });
    if (heading) heading.append(button); if (shared.length) { const once = document.createElement("p"); once.className = "find-dive"; once.textContent = shared.join(" · "); note.after(once); }
    marked.concat(rest).forEach((row) => list.append(row)); if (window.sortFind) sortFind(list);
  }).catch(() => { if (wait.isConnected) wait.remove(); if (board && !board.querySelector(".bet-load")) board.classList.remove("find-wait"); });
}

window.paintFind = paintFind;
