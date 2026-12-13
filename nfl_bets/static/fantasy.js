/** Fantasy Sports · Start/Sit from Sleeper + Vegas-implied fantasy points. */

let fantasyState = { user: "", leagues: [], leagueId: "", result: null, openId: "", showVegas: false, wantConnect: false, pulling: false, pullError: "", checks: null, checking: false, checkedAt: 0, checkError: "", pickupSlot: "", matchups: null, matchAsked: false, matching: false, matchError: "", wire: null };

const FANTASY_MATCH_MAX = 4;
let fantasyMatchZoom = FANTASY_MATCH_MAX - 1;
function fantasyVisit() {
  if (fantasyState.matching) return;
  fantasyState.matchups = null;
  fantasyState.matchAsked = false;
  fantasyState.matchError = "";
  fantasyMatchZoom = FANTASY_MATCH_MAX - 1;
  try { localStorage.setItem("fantasyMatchZoom", String(fantasyMatchZoom)); } catch (error) {}
}
function fantasyMatchApply(next) {
  fantasyMatchZoom = Math.max(0, Math.min(FANTASY_MATCH_MAX, Math.round(Number(next) || 0)));
  document.querySelectorAll(".fantasy-board").forEach((board) => { board.dataset.matchZoom = String(fantasyMatchZoom); });
  try { localStorage.setItem("fantasyMatchZoom", String(fantasyMatchZoom)); } catch (error) {}
  if (fantasyMatchZoom > 0) fantasyAskMatchups();
  if (fantasyMatchZoom >= FANTASY_MATCH_MAX - 1) fantasyPathWarm();
  fantasyOrderLeagues();
}

const FANTASY_ZOOM_MAX = 2;
let fantasyZoom = (() => {
  try {
    const n = Number(localStorage.getItem("fantasyZoom"));
    if (Number.isFinite(n)) return Math.max(0, Math.min(FANTASY_ZOOM_MAX, Math.round(n)));
  } catch (error) {}
  return 0;
})();
function fantasyZoomApply(next) {
  fantasyZoom = Math.max(0, Math.min(FANTASY_ZOOM_MAX, Math.round(Number(next) || 0)));
  document.querySelectorAll(".fantasy-board").forEach((board) => { board.dataset.fantasyZoom = String(fantasyZoom); });
  try { localStorage.setItem("fantasyZoom", String(fantasyZoom)); } catch (error) {}
}

function fantasyZoomBar() {
  const bar = document.createElement("div");
  bar.className = "fantasy-zoom";
  const less = document.createElement("span");
  less.textContent = "Less";
  const more = document.createElement("span");
  more.textContent = "More";
  const input = document.createElement("input");
  input.type = "range";
  input.min = "0";
  input.max = String(FANTASY_ZOOM_MAX);
  input.step = "1";
  input.value = String(fantasyZoom);
  input.setAttribute("aria-label", "Show more or less on each player");
  input.addEventListener("input", () => fantasyZoomApply(input.value));
  bar.append(less, input, more);
  if (typeof rowSlide === "function") rowSlide(input);
  return bar;
}

function fantasySavedUser() {
  return String(window.memberSleeper || fantasyState.user || "").trim().replace(/^@/, "");
}

async function fantasyRemember(user) {
  const name = String(user || "").trim().replace(/^@/, "");
  if (!name || !window.memberCard || document.body.classList.contains("needs-member")) return;
  if (String(window.memberSleeper || "") === name) return;
  try {
    const res = await fetch("/api/sleeper", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sleeper: name }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return;
    window.memberSleeper = (data.member && data.member.sleeper) || name;
    if (window.memberCard) window.memberCard.sleeper = window.memberSleeper;
  } catch (error) {}
}

function fantasyEsc(text) {
  return String(text ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function fantasyOdds(n) {
  const o = Number(n);
  if (!Number.isFinite(o) || !o) return "";
  return o > 0 ? `+${o}` : String(o);
}

function fantasyPts(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return "—";
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

async function fantasyGet(path) {
  const res = await fetch(path, { credentials: "same-origin" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Could not load (${res.status})`);
  return data;
}

async function fantasyPost(path, body, signal) {
  const res = await fetch(path, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body || {}),
    signal,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Could not load (${res.status})`);
  return data;
}

function fantasyBoard() {
  return document.querySelector('.rec-board[data-page="fantasy"]');
}

function fantasyHead(board) {
  const head = document.createElement("div");
  head.className = "fantasy-head";
  const title = document.createElement("h2");
  title.textContent = "Fantasy Start / Sit";
  head.append(title);
  if (fantasyState.result && !fantasyState.result.error) head.append(fantasyZoomBar());
  board.append(head);
}

async function fantasyPullLeagues(board, user) {
  const name = String(user || "").trim().replace(/^@/, "");
  if (!name) return;
  fantasyState.pulling = true;
  fantasyState.pullError = "";
  paintFantasy(board, { loading: true, loadSay: "Looking up Sleeper…" });
  try {
    const data = await fantasyGet(`/api/fantasy/sleeper?user=${encodeURIComponent(name)}`);
    fantasyState.user = (data.user && data.user.username) || name;
    fantasyState.leagues = data.leagues || [];
    fantasyPathClear();
    fantasyState.leagueId = "";
    fantasyState.result = null;
    fantasyState.checks = null;
    fantasyState.checkError = "";
    fantasyState.wantConnect = false;
    await fantasyRemember(fantasyState.user);
    paintFantasy(board);
  } catch (error) {
    fantasyState.wantConnect = true;
    fantasyState.pullError = String((error && error.message) || error);
    paintFantasy(board);
  } finally {
    fantasyState.pulling = false;
  }
}

function fantasyConnect(board) {
  if (!fantasyState.user) fantasyState.user = fantasySavedUser();
  const signedIn = !!(window.memberCard && !document.body.classList.contains("needs-member"));
  const box = document.createElement("form");
  box.className = "fantasy-connect";
  box.innerHTML = `
    <p class="fantasy-lead">Paste your Sleeper username. We pull this week’s roster, project points with your league’s scoring from Vegas lines, and fill Start / Sit. Roster is not saved.${signedIn ? " We’ll remember the username on this membership." : ""}</p>
    <label class="fantasy-field">
      <span>Sleeper username</span>
      <input name="user" type="text" autocomplete="username" spellcheck="false" placeholder="yourname" value="${fantasyEsc(fantasyState.user)}">
    </label>
    <button type="submit" class="fantasy-go">Pull leagues</button>
    <p class="fantasy-note quiet">${fantasyEsc(fantasyState.pullError || "")}</p>
  `;
  box.addEventListener("submit", async (event) => {
    event.preventDefault();
    const input = box.querySelector('input[name="user"]');
    const note = box.querySelector(".fantasy-note");
    const go = box.querySelector(".fantasy-go");
    const user = String(input.value || "").trim().replace(/^@/, "");
    if (!user) { note.textContent = "Enter a Sleeper username."; return; }
    go.disabled = true;
    note.textContent = "Looking up Sleeper…";
    fantasyState.wantConnect = false;
    await fantasyPullLeagues(board, user);
  });
  board.append(box);
}

function fantasyMatchBar() {
  const bar = document.createElement("div");
  bar.className = "fantasy-zoom fantasy-match-zoom";
  const less = document.createElement("span");
  less.textContent = "Less";
  const more = document.createElement("span");
  more.textContent = "More";
  const range = document.createElement("input");
  range.type = "range";
  range.min = "0";
  range.max = String(FANTASY_MATCH_MAX);
  range.step = "1";
  range.value = String(fantasyMatchZoom);
  range.setAttribute("aria-label", "Show matchup score, projection, win chance, record, and playoff chance");
  range.addEventListener("input", () => fantasyMatchApply(range.value));
  bar.append(less, range, more);
  if (typeof rowSlide === "function") rowSlide(range);
  return bar;
}

function fantasyMatchLine(id) {
  const row = fantasyState.matchups && fantasyState.matchups[id];
  if (fantasyState.matching && !row) return `<i class="league-match">Checking the score.</i>`;
  if (!row) return "";
  if (row.error) return `<i class="league-match">Score did not load.</i>`;
  const live = (Number(row.pts) > 0 || Number(row.oppPts) > 0);
  const pts = live && Number.isFinite(row.pts) ? row.pts.toFixed(1) : "";
  const opp = live && Number.isFinite(row.oppPts) ? row.oppPts.toFixed(1) : "";
  const proj = Number.isFinite(row.proj) ? row.proj.toFixed(1) : "—";
  const win = Number.isFinite(row.win) ? `${row.win}% to win` : "";
  const record = row.record ? `<em class="league-record">${fantasyEsc(row.record)}</em>` : "";
  const playoffSay = fantasyPlayoffText(id, row.playoff);
  const playoff = playoffSay ? `<em class="league-playoff">${playoffSay}</em>` : "";
  const path = fantasyPaths[id] || {};
  const byeSay = "You have the bye this week.";
  const pathSay = path.byeLine || path.brief || "";
  const playoffBye = !!(row.playoffBye || pathSay === byeSay);
  const briefText = playoffBye && pathSay === byeSay ? "" : pathSay;
  const brief = fantasyEsc(briefText);
  const season = `<span class="league-season">${record}${playoff}<em class="league-brief">${brief}</em></span>`;
  const who = playoffBye ? byeSay : row.bye ? "No matchup this week." : `vs ${row.opponent || "Opponent"}`;
  const scorePts = pts && opp ? `<em class="league-pts">${pts}–${opp}</em>` : "";
  const score = row.bye || playoffBye ? "" : `${scorePts}<em class="league-proj">proj ${proj}</em><em class="league-win">${fantasyEsc(win)}</em>`;
  return `<i class="league-match"><em class="league-who">${fantasyEsc(who)}</em>${score}${season}</i>`;
}

const fantasyPaths = {};
const fantasyPathBusy = new Set();

function fantasyPathClear() {
  Object.keys(fantasyPaths).forEach((key) => delete fantasyPaths[key]);
  fantasyPathBusy.clear();
}

function fantasyPathApply(box, path) {
  if (!box || !path) return;
  const title = path.summary ? `Path to the playoffs · ${path.summary}` : "Path to the playoffs";
  const summary = box.querySelector("summary");
  const head = box.querySelector(".fantasy-path-title");
  const body = box.querySelector(".fantasy-path-body");
  if (!body) return;
  if (summary) summary.textContent = title;
  if (head) head.textContent = title;
  body.replaceChildren();
  (path.lines || [path.error || "The playoff path did not load."]).forEach((line) => {
    const p = document.createElement("p");
    p.textContent = line;
    body.append(p);
  });
}

function fantasyPlace(n) {
  const v = Number(n) || 0;
  const tail = v % 100;
  const suf = tail >= 11 && tail <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[v % 10] || "th");
  return `${v}${suf}`;
}

function fantasyStand(brief) {
  if (brief === "In.") return { id: "in", label: "In" };
  if (brief === "Out." || brief === "Win out is not enough.") return { id: "out", label: "Out" };
  if (brief) return { id: "fight", label: "Fighting" };
  return null;
}

function fantasyPlayoffText(id, pct) {
  const stand = fantasyStand(((fantasyPaths[id] || {}).brief) || "");
  if (stand && stand.id === "in") return "100% playoffs";
  if (stand && stand.id === "out") return "0% playoffs";
  return Number.isFinite(pct) ? `${pct}% playoffs` : "";
}

function fantasyBucket(league) {
  const path = fantasyPaths[league.league_id];
  const stand = fantasyStand((path && path.brief) || "");
  if (stand) return stand.id === "in" ? 0 : stand.id === "out" ? 2 : 1;
  if (path && path.error) return 4;
  if (fantasyMatchZoom >= FANTASY_MATCH_MAX - 1) return 3;
  return -1;
}

function fantasySortLeagues(leagues) {
  const playoff = (league) => {
    const row = fantasyState.matchups && fantasyState.matchups[league.league_id];
    return Number.isFinite(row && row.playoff) ? row.playoff : -1;
  };
  const place = (league) => {
    const path = fantasyPaths[league.league_id];
    return path && path.place ? path.place : 99;
  };
  return leagues.slice().sort((a, b) => {
    const bucket = fantasyBucket(a) - fantasyBucket(b);
    if (bucket) return bucket;
    if (fantasyBucket(a) === 1) {
      const pct = playoff(b) - playoff(a);
      if (pct) return pct;
    } else {
      const spot = place(a) - place(b);
      if (spot) return spot;
    }
    return String(a.name || "").localeCompare(String(b.name || ""));
  });
}

function fantasyOrderLeagues(box) {
  const list = box && box.classList && box.classList.contains("fantasy-leagues") ? box : document.querySelector(".fantasy-board .fantasy-leagues");
  if (!list || !fantasyState.leagues.length) return;
  const cards = new Map();
  list.querySelectorAll(":scope > .fantasy-team").forEach((card) => {
    const id = (card.querySelector("[data-league]") || {}).dataset;
    if (id && id.league) cards.set(id.league, card);
  });
  list.querySelectorAll(":scope > .league-group").forEach((node) => node.remove());
  let last = -1;
  fantasySortLeagues(fantasyState.leagues).forEach((league) => {
    const card = cards.get(String(league.league_id));
    if (!card) return;
    const bucket = fantasyBucket(league);
    if (bucket !== last) {
      const text = ["In", "Fighting", "Out", "Still checking the playoff path", "The playoff path did not load"][bucket];
      if (text) {
        const rule = document.createElement("div");
        rule.className = "league-group";
        const label = document.createElement("span");
        label.textContent = text;
        rule.append(label);
        list.append(rule);
      }
    }
    last = bucket;
    list.append(card);
  });
}

function fantasyPathFill(leagueId) {
  const path = fantasyPaths[leagueId];
  if (!path) return;
  document.querySelectorAll(`.fantasy-path[data-league="${leagueId}"]`).forEach((box) => fantasyPathApply(box, path));
  document.querySelectorAll(`button.fantasy-league[data-league="${leagueId}"]`).forEach((card) => {
    const brief = card.querySelector(".league-brief");
    if (brief) {
      const say = path.byeLine || path.brief || "";
      const who = card.querySelector(".league-who");
      brief.textContent = who && who.textContent === say ? "" : say;
    }
    const stand = fantasyStand(path.brief || "");
    let tags = card.querySelector(".league-tags");
    if (stand && !tags) {
      tags = document.createElement("span");
      tags.className = "league-tags";
      card.append(tags);
    }
    let mark = tags && tags.querySelector(".league-stand");
    if (stand && tags && !mark) {
      mark = document.createElement("i");
      tags.append(mark);
    }
    if (mark && stand) {
      mark.className = `league-tag league-stand ${stand.id}`;
      mark.textContent = stand.label;
    } else if (mark) mark.remove();
    const playoff = card.querySelector(".league-playoff");
    const say = fantasyPlayoffText(leagueId, Number(String(playoff && playoff.textContent || "").replace(/[^\d.-]/g, "")));
    if (playoff && say) playoff.textContent = say;
    if (!(path.place && path.teams)) return;
    let spot = card.querySelector(".league-place");
    if (!spot) {
      spot = document.createElement("em");
      spot.className = "league-place";
      const record = card.querySelector(".league-record");
      const season = card.querySelector(".league-season");
      if (record) record.after(spot);
      else if (season) season.prepend(spot);
    }
    if (spot) spot.textContent = `${fantasyPlace(path.place)} of ${path.teams}`;
  });
  fantasyOrderLeagues();
}

function fantasyPathLoad(leagueId) {
  if (!leagueId || fantasyPaths[leagueId] || fantasyPathBusy.has(leagueId) || !fantasyState.user) return;
  fantasyPathBusy.add(leagueId);
  const user = fantasyState.user;
  fantasyPost("/api/fantasy/playoff", { user, leagueId }, AbortSignal.timeout(15000)).then((data) => {
    if (fantasyState.user !== user) return;
    fantasyPaths[leagueId] = (data && data.path) || { error: "The playoff path did not load." };
    fantasyPathFill(leagueId);
  }).catch(() => {
    if (fantasyState.user !== user) return;
    fantasyPaths[leagueId] = { error: "The playoff path did not load." };
    fantasyPathFill(leagueId);
  }).finally(() => {
    fantasyPathBusy.delete(leagueId);
    if (fantasyPathBusy.size) return;
    const board = fantasyBoard();
    if (board && board.querySelector(".bet-load") && !fantasyState.result) paintFantasy(board);
  });
}

function fantasyPathWarm() {
  if (fantasyMatchZoom < FANTASY_MATCH_MAX - 1) return;
  (fantasyState.leagues || []).forEach((league) => {
    if (league && league.league_id) fantasyPathLoad(league.league_id);
  });
}

function fantasySleeperOpen(leagueId) {
  window.open(`https://sleeper.com/leagues/${encodeURIComponent(leagueId)}/team`, "_blank", "noopener,noreferrer");
}

function fantasySleeperButton(leagueId) {
  const sleeper = document.createElement("button");
  sleeper.type = "button";
  sleeper.className = "fantasy-open";
  sleeper.textContent = "Sleeper";
  sleeper.addEventListener("click", (event) => {
    event.stopPropagation();
    fantasySleeperOpen(leagueId);
  });
  return sleeper;
}

function fantasyPathBox(leagueId, hold) {
  const box = document.createElement(hold ? "div" : "details");
  box.className = hold ? "fantasy-path fantasy-path-open" : "fantasy-path";
  box.dataset.league = String(leagueId || "");
  const body = document.createElement("div");
  body.className = "fantasy-path-body";
  const wait = document.createElement("p");
  wait.textContent = "Checking the standings and the rest of the schedule.";
  body.append(wait);
  if (hold) {
    const head = document.createElement("p");
    head.className = "fantasy-path-title";
    head.textContent = "Path to the playoffs";
    const open = document.createElement("button");
    open.type = "button";
    open.className = "fantasy-open";
    open.textContent = "Roster";
    const row = document.createElement("div");
    row.className = "fantasy-path-head";
    row.append(head, fantasySleeperButton(leagueId), open);
    box.append(row, body);
  } else {
    const summary = document.createElement("summary");
    summary.textContent = "Path to the playoffs";
    box.append(summary, body);
  }
  if (leagueId && !hold) {
    fantasyPathApply(box, fantasyPaths[leagueId]);
    fantasyPathLoad(leagueId);
  } else if (leagueId) fantasyPathApply(box, fantasyPaths[leagueId]);
  return box;
}

async function fantasyAskMatchups() {
  if (fantasyState.matchAsked || fantasyState.matching || !fantasyState.user || !fantasyState.leagues.length) return;
  fantasyState.matchAsked = true;
  fantasyState.matching = true;
  const user = fantasyState.user;
  const board = fantasyBoard();
  try {
    const data = await fantasyPost("/api/fantasy/matchups", { user });
    if (fantasyState.user !== user) return;
    const map = {};
    (data.leagues || []).forEach((row) => { if (row && row.league_id) map[row.league_id] = row; });
    fantasyState.matchups = map;
    fantasyState.matchError = data.error || "";
  } catch (error) {
    if (fantasyState.user !== user) return;
    fantasyState.matchups = {};
    fantasyState.matchError = "Matchups did not load.";
  }
  if (fantasyState.user !== user) return;
  fantasyState.matching = false;
  const live = fantasyBoard();
  if (live && live.isConnected && !fantasyState.result) paintFantasy(live);
  else if (board && board.isConnected && !fantasyState.result) paintFantasy(board);
}

let fantasyRootWhen = "";
let fantasyRootTab = "for";
let fantasyRootZoom = 0;
const ROOT_ORDER = ["pass_yd", "rush_yd", "rec", "rec_yd", "pass_td", "rush_td", "rec_td"];
const ROOT_VOLUME = new Set(["pass_yd", "rush_yd", "rec", "rec_yd"]);
function fantasyRootRepaint() {
  const open = !!document.querySelector(".fantasy-root[open]");
  const live = fantasyBoard();
  if (live) paintFantasy(live);
  if (open) {
    const fold = document.querySelector(".fantasy-root");
    if (fold) fold.open = true;
  }
}
function fantasyRootNum(amount) {
  const n = Number(amount);
  if (!Number.isFinite(n)) return "";
  if (Math.abs(n - Math.round(n)) < 0.05) return String(Math.round(n));
  return n.toFixed(1);
}
function fantasyRootSay(row) {
  const n = fantasyRootNum(row.amount);
  if (!n || n === "0") return "";
  const one = n === "1";
  const word = {
    rec: one ? "catch" : "catches",
    rec_yd: "rec yds",
    rush_yd: "rush yds",
    pass_yd: "pass yds",
    pass_td: one ? "pass TD" : "pass TDs",
    rush_td: one ? "rush TD" : "rush TDs",
    rec_td: one ? "rec TD" : "rec TDs",
  }[row.key] || "";
  return word ? `${n} ${word}` : "";
}
function fantasyRootBits(lines, zoom) {
  const rows = (lines || []).filter((row) => row && row.key);
  if (!zoom || !rows.length) return [];
  const byKey = new Map(rows.map((row) => [row.key, row]));
  let keys;
  if (zoom === 1) {
    if (byKey.has("pass_yd")) keys = ["pass_yd"];
    else if (byKey.has("rec")) keys = ["rec"];
    else if (byKey.has("rush_yd")) keys = ["rush_yd"];
    else keys = [];
  } else if (zoom === 2) keys = ROOT_ORDER.filter((key) => ROOT_VOLUME.has(key) && byKey.has(key));
  else keys = ROOT_ORDER.filter((key) => byKey.has(key));
  return keys.map((key) => fantasyRootSay(byKey.get(key))).filter(Boolean);
}
function fantasyRootingLists() {
  const add = (bag, player, league) => {
    if (!player || !player.id || !player.name) return;
    const hit = bag.get(player.id) || { id: player.id, name: player.name, team: player.team || "", out: !!player.out, when: player.when || "", kick: Number(player.kick) || 0, leagues: [], lines: [] };
    if (player.out) hit.out = true;
    if (player.when && !hit.when) hit.when = player.when;
    if (player.kick && !hit.kick) hit.kick = Number(player.kick) || 0;
    if (league && !hit.leagues.includes(league)) hit.leagues.push(league);
    if (Array.isArray(player.lines) && player.lines.length && !hit.lines.length) hit.lines = player.lines;
    bag.set(player.id, hit);
  };
  const mine = new Map();
  const theirs = new Map();
  Object.values(fantasyState.matchups || {}).forEach((row) => {
    if (!row || row.skip || row.bye || row.error) return;
    const league = row.name || "";
    (row.rootFor || []).forEach((player) => add(mine, player, league));
    (row.rootAgainst || []).forEach((player) => add(theirs, player, league));
  });
  const sort = (bag) => [...bag.values()].sort((a, b) => b.leagues.length - a.leagues.length || a.name.localeCompare(b.name));
  const both = [];
  mine.forEach((player, id) => {
    const other = theirs.get(id);
    if (!other) return;
    both.push({
      id,
      name: player.name,
      team: player.team,
      out: player.out || other.out,
      when: player.when || other.when || "",
      kick: player.kick || other.kick || 0,
      forLeagues: player.leagues,
      againstLeagues: other.leagues,
      lines: (player.lines && player.lines.length) ? player.lines : (other.lines || []),
    });
  });
  both.sort((a, b) => (b.forLeagues.length + b.againstLeagues.length) - (a.forLeagues.length + a.againstLeagues.length) || a.name.localeCompare(b.name));
  return { for: sort(mine), against: sort(theirs), both };
}

function fantasyRootWindows(root) {
  const seen = new Map();
  [...root.for, ...root.against].forEach((player) => {
    if (!player.when) return;
    const kick = Number(player.kick) || 0;
    const prev = seen.get(player.when);
    if (prev == null || (kick && kick < prev)) seen.set(player.when, kick);
  });
  return [...seen.entries()].sort((a, b) => a[1] - b[1]).map(([when]) => when);
}

function fantasyRootingBlock() {
  if (fantasyState.matching && !fantasyState.matchups) {
    const wait = document.createElement("p");
    wait.className = "fantasy-lead";
    wait.textContent = "Checking who you are rooting for.";
    return wait;
  }
  const root = fantasyRootingLists();
  if (!root.for.length && !root.against.length) return null;
  const windows = fantasyRootWindows(root);
  if (fantasyRootWhen && !windows.includes(fantasyRootWhen)) fantasyRootWhen = "";
  const pick = (people) => (fantasyRootWhen ? people.filter((player) => player.when === fantasyRootWhen) : people);
  const box = document.createElement("details");
  box.className = "fantasy-root";
  const summary = document.createElement("summary");
  summary.textContent = "Who you're rooting for";
  box.append(summary);
  const times = document.createElement("div");
  times.className = "fantasy-root-when";
  [["", "All"], ...windows.map((when) => [when, when])].forEach(([when, label]) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `fantasy-when${when === fantasyRootWhen ? " on" : ""}`;
    btn.dataset.when = when;
    btn.textContent = label;
    btn.setAttribute("aria-pressed", String(when === fantasyRootWhen));
    btn.addEventListener("click", () => {
      if (fantasyRootWhen === when) return;
      fantasyRootWhen = when;
      fantasyRootRepaint();
    });
    times.append(btn);
  });
  box.append(times);
  const bar = document.createElement("div");
  bar.className = "fantasy-zoom fantasy-root-zoom";
  const less = document.createElement("span");
  less.textContent = "Less";
  const more = document.createElement("span");
  more.textContent = "More";
  const range = document.createElement("input");
  range.type = "range";
  range.min = "0";
  range.max = "3";
  range.step = "1";
  range.value = String(fantasyRootZoom);
  range.setAttribute("aria-label", "Show the catches, yards, and touchdowns Vegas expects");
  range.addEventListener("input", () => {
    fantasyRootZoom = Math.max(0, Math.min(3, Math.round(Number(range.value) || 0)));
    document.querySelectorAll(".fantasy-board").forEach((node) => { node.dataset.rootZoom = String(fantasyRootZoom); });
  });
  bar.append(less, range, more);
  if (typeof rowSlide === "function") rowSlide(range);
  box.append(bar);
  const tabs = document.createElement("div");
  tabs.className = "fantasy-root-tabs";
  [["for", "Rooting for"], ["against", "Rooting against"], ["both", "Rooting both ways"]].forEach(([id, label]) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `fantasy-root-tab ${id}${fantasyRootTab === id ? " on" : ""}`;
    btn.textContent = label;
    btn.setAttribute("aria-pressed", String(fantasyRootTab === id));
    btn.addEventListener("click", () => {
      if (fantasyRootTab === id) return;
      fantasyRootTab = id;
      fantasyRootRepaint();
    });
    tabs.append(btn);
  });
  box.append(tabs);
  const tab = fantasyRootTab === "against" || fantasyRootTab === "both" ? fantasyRootTab : "for";
  const people = tab === "against" ? root.against : tab === "both" ? root.both : root.for;
  const col = document.createElement("section");
  col.className = tab;
  const shown = pick(people);
  if (!shown.length) {
    const none = document.createElement("p");
    none.className = "fantasy-root-none";
    none.textContent = fantasyRootWhen ? `None at ${fantasyRootWhen}.` : "None this week.";
    col.append(none);
  } else {
    const list = document.createElement("ul");
    shown.forEach((player) => {
      const item = document.createElement("li");
      const team = player.team ? ` · ${player.team}` : "";
      const sitting = player.out ? " · Out" : "";
      const name = document.createElement("span");
      if (tab === "both") {
        const say = (n) => `${n} ${n === 1 ? "league" : "leagues"}`;
        name.textContent = `${player.name}${team}${sitting} · for ${say(player.forLeagues.length)}, against ${say(player.againstLeagues.length)}`;
        item.title = `For: ${player.forLeagues.join(", ")}. Against: ${player.againstLeagues.join(", ")}.`;
      } else {
        const n = player.leagues.length;
        name.textContent = `${player.name}${team}${sitting} · ${n} ${n === 1 ? "league" : "leagues"}`;
        item.title = player.leagues.join(", ");
      }
      item.append(name);
      [1, 2, 3].forEach((zoom) => {
        const bits = fantasyRootBits(player.lines, zoom);
        if (!bits.length) return;
        const line = document.createElement("span");
        line.className = `fantasy-root-line z${zoom}`;
        line.textContent = bits.join(" · ");
        item.append(line);
      });
      list.append(item);
    });
    col.append(list);
  }
  box.append(col);
  return box;
}

function fantasyLeaguePicker(board) {
  if (!fantasyState.leagues.length) {
    const none = document.createElement("p");
    none.className = "fantasy-empty";
    none.textContent = "No NFL leagues on that Sleeper account for this season.";
    board.append(none);
    return;
  }
  const box = document.createElement("div");
  box.className = "fantasy-leagues";
  const label = document.createElement("p");
  label.className = "fantasy-lead";
  label.textContent = `Leagues for ${fantasyState.user}. Pick one.`;
  box.append(label);
  const check = document.createElement("button");
  check.type = "button";
  check.className = "fantasy-go";
  check.textContent = fantasyState.checking ? (fantasyState.checks ? "Updating…" : "Checking your teams…") : (fantasyState.checks ? "Update" : "Check my teams");
  check.disabled = !!fantasyState.checking;
  check.addEventListener("click", () => fantasyCheckAll(board));
  const actions = document.createElement("div");
  actions.className = "fantasy-actions";
  actions.append(check);
  const wire = document.createElement("button");
  wire.type = "button";
  wire.className = "fantasy-go";
  wire.textContent = fantasyState.wire && fantasyState.wire.busy && !fantasyState.wire.leagueId ? "Checking the wire…" : "Check the wire";
  wire.disabled = !!(fantasyState.wire && fantasyState.wire.busy);
  wire.addEventListener("click", () => fantasyWireRun(board, ""));
  actions.append(wire);
  const seek = typeof fantasySeekMount === "function" ? fantasySeekMount() : null;
  if (seek) actions.append(seek);
  if (fantasyState.checkedAt) {
    const when = document.createElement("p");
    when.className = "fantasy-updated";
    const clock = new Date(fantasyState.checkedAt).toLocaleTimeString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
    when.textContent = `Updated at ${clock} ET.`;
    actions.append(when);
  }
  box.append(actions);
  const wireBox = fantasyWirePanel("");
  if (wireBox) box.append(wireBox);
  if (fantasyState.checkError) {
    const note = document.createElement("p");
    note.className = "fantasy-note";
    note.textContent = fantasyState.checkError;
    box.append(note);
  }
  if (fantasyState.checks) {
    const rows = fantasyState.leagues.map((league) => fantasyState.checks[league.league_id]).filter(Boolean);
    const moveTag = (tag) => tag && tag.id !== "miss" && tag.id !== "game" && tag.id !== "later";
    const need = rows.filter((row) => (row.tags || []).some(moveTag)).length;
    const missed = rows.filter((row) => (row.tags || []).some((tag) => tag.id === "miss")).length;
    const changeLeagues = rows.filter((row) => (row.tags || []).some((tag) => tag.id === "change")).length;
    const games = [...new Set(rows.flatMap((row) => (row.tags || []).filter((tag) => tag.id === "game").map((tag) => tag.label)))];
    const later = [...new Set(rows.flatMap((row) => (row.tags || []).filter((tag) => tag.id === "later").map((tag) => tag.label)))];
    const moveLine = need === 1 ? "1 league still needs a move for later." : `${need} leagues still need a move for later.`;
    const checked = rows.filter((row) => !row.skip && !(row.tags || []).some((tag) => tag.id === "miss")).length;
    if (!need && !missed && checked) {
      const banner = document.createElement("p");
      banner.className = "fantasy-clear";
      const head = document.createElement("b");
      head.textContent = checked === 1 ? "Your lineup is good to go." : `All ${checked} lineups are good to go.`;
      banner.append(head);
      const extra = games.length ? `You have players in ${games.join(" and ")}.` : (later.length ? "You have players playing today." : "");
      if (extra) {
        const sub = document.createElement("span");
        sub.textContent = extra;
        banner.append(sub);
      }
      box.append(banner);
    } else {
      const say = document.createElement("p");
      say.className = "fantasy-lead";
      if (changeLeagues) say.textContent = changeLeagues === 1 ? "One league needs a change." : `${changeLeagues} leagues need a change.`;
      else if (games.length) say.textContent = `You have players in ${games.join(" and ")}. ${moveLine}`;
      else if (later.length) say.textContent = `You have players playing today. ${moveLine}`;
      else if (need) say.textContent = `Nothing kicks off today. ${need} ${need === 1 ? "league still needs" : "leagues still need"} a move.`;
      else say.textContent = "Could not check those leagues.";
      box.append(say);
    }
  }
  const rooting = fantasyRootingBlock();
  if (rooting) box.append(rooting);
  box.append(fantasyMatchBar());
  fantasyAskMatchups();
  fantasySortLeagues(fantasyState.leagues).forEach((league) => {
    const btn = document.createElement("button");
    btn.type = "button";
    const hit = fantasyState.checks && fantasyState.checks[league.league_id];
    const tags = hit && !hit.skip ? (hit.tags || []) : null;
    const moves = tags ? tags.filter((tag) => tag.id !== "game" && tag.id !== "later") : null;
    const needs = !!(moves && moves.length);
    btn.dataset.league = league.league_id;
    btn.className = `fantasy-league${fantasyState.leagueId === league.league_id ? " on" : ""}${needs ? " needs" : ""}${tags && !needs ? " ready" : ""}`;
    const tagHtml = tags
      ? `<span class="league-tags">${tags.map((tag) => `<i class="league-tag ${fantasyEsc(tag.id)}">${fantasyEsc(tag.label)}</i>`).join("") || `<i class="league-tag ok">All set</i>`}</span>`
      : "";
    btn.innerHTML = `<b>${fantasyEsc(league.name)}</b>${fantasyMatchLine(league.league_id)}${tagHtml}`;
    btn.addEventListener("click", () => fantasyRun(board, league.league_id));
    const card = document.createElement("div");
    card.className = "fantasy-team";
    const open = document.createElement("button");
    open.type = "button";
    open.className = "fantasy-open";
    open.textContent = "Roster";
    open.addEventListener("click", () => fantasyRun(board, league.league_id));
    const acts = document.createElement("div");
    acts.className = "fantasy-row-acts";
    acts.append(open, fantasySleeperButton(league.league_id));
    const path = fantasyPathBox(league.league_id, true);
    path.addEventListener("click", () => fantasyRun(board, league.league_id));
    card.append(btn, acts, path);
    box.append(card);
  });
  fantasyOrderLeagues(box);
  fantasyPathWarm();
  fantasyState.leagues.forEach((league) => fantasyPathFill(league.league_id));
  const again = document.createElement("button");
  again.type = "button";
  again.className = "fantasy-back";
  again.textContent = "Different username";
  again.addEventListener("click", () => {
    fantasyState = {
      user: fantasyState.user,
      leagues: [],
      leagueId: "",
      result: null,
      openId: "",
      showVegas: false,
      wantConnect: true,
      pulling: false,
      pullError: "",
      checks: null,
      checking: false,
      checkError: "",
      pickupSlot: "",
      matchups: null,
      matchAsked: false,
      matching: false,
      matchError: "",
    };
    fantasyRootWhen = "";
    fantasyPathClear();
    paintFantasy(board);
  });
  actions.append(again);
  // Keep a change control on the league picker too.
  const change = document.createElement("p");
  change.className = "fantasy-lead";
  change.textContent = `Sleeper: ${fantasyState.user}`;
  box.prepend(change);
  board.append(box);
}

function fantasyWireLast(name) {
  const bits = String(name || "").trim().split(/\s+/);
  return bits[bits.length - 1] || name;
}

function fantasyDropSay(drops) {
  const held = drops || [];
  const dynasty = held.find((row) => row && row.dynasty);
  if (dynasty) {
    const n = Number(dynasty.over) || 1;
    const over = n === 1 ? "one player over" : `${n} players over`;
    return `You're ${over} the roster limit, so no moves until you cut someone. This week's score is not the cut.`;
  }
  const list = held.filter((row) => row && row.name);
  const last = (name) => fantasyWireLast(name);
  const names = list.map((row) => row.name);
  const who = names.length === 1 ? names[0] : names.length === 2 ? `${names[0]} and ${names[1]}` : `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`;
  const proj = list.map((row) => `${last(row.name)} projects ${Number(row.pts).toFixed(1)}`).join(". ");
  const over = list.length === 1 ? "one player over" : `${list.length} players over`;
  return `Drop ${who}. ${proj}. You're ${over} the roster limit, so no moves until then.`;
}

function fantasyWireLine(move) {
  const add = move.add || {};
  const drop = move.drop;
  const addPts = Number(add.pts).toFixed(1);
  if (!drop) return `Pick up ${add.name}. You have an open roster spot. ${fantasyWireLast(add.name)} projects ${addPts} this week.`;
  return `Pick up ${add.name}. Drop ${drop.name}. ${fantasyWireLast(add.name)} projects ${addPts}. ${fantasyWireLast(drop.name)} projects ${Number(drop.pts).toFixed(1)}.`;
}

function fantasyWirePanel(leagueId) {
  const wire = fantasyState.wire;
  if (!wire) return null;
  if (leagueId && wire.leagueId && wire.leagueId !== leagueId) return null;
  if (!leagueId && wire.leagueId) return null;
  const box = document.createElement("div");
  box.className = "fantasy-wire";
  const bar = document.createElement("div");
  bar.className = "fantasy-wire-bar";
  const close = document.createElement("button");
  close.type = "button";
  close.className = "fantasy-wire-x";
  close.textContent = "Close";
  close.addEventListener("click", () => {
    if (fantasyState.wire) fantasyState.wire.stamp = 0;
    fantasyState.wire = null;
    const live = fantasyBoard();
    if (live) paintFantasy(live);
  });
  bar.append(close);
  box.append(bar);
  if (wire.busy) {
    box.append(Object.assign(document.createElement("p"), { textContent: "Checking the waiver wire." }));
    return box;
  }
  if (wire.error) {
    box.append(Object.assign(document.createElement("p"), { textContent: wire.error }));
    return box;
  }
  const rows = (wire.rows || []).filter((row) => !leagueId || row.league_id === leagueId);
  if (!rows.length) return null;
  rows.forEach((row) => {
    const head = document.createElement("p");
    head.className = "fantasy-wire-league";
    head.textContent = row.dynasty ? `${row.name} · Dynasty` : (row.name || "League");
    box.append(head);
    if ((row.drops || []).length) box.append(Object.assign(document.createElement("p"), { textContent: fantasyDropSay(row.drops) }));
    if (row.error) {
      box.append(Object.assign(document.createElement("p"), { textContent: row.error }));
      return;
    }
    const say = (row.moves || []).length ? "" : (row.dynasty ? "The young players stay. Nobody on the wire is worth a drop." : "Nobody on the wire beats a player you would drop.");
    if (say) box.append(Object.assign(document.createElement("p"), { textContent: say }));
    (row.moves || []).forEach((move) => box.append(Object.assign(document.createElement("p"), { textContent: fantasyWireLine(move) })));
  });
  return box;
}

async function fantasyWireRun(board, leagueId) {
  if (!fantasyState.user || (fantasyState.wire && fantasyState.wire.busy)) return;
  const stamp = Date.now();
  fantasyState.wire = { busy: true, stamp, leagueId: leagueId || "", error: "", rows: [] };
  paintFantasy(board);
  try {
    const data = await fantasyPost("/api/fantasy/wire", { user: fantasyState.user, leagueId: leagueId || "" }, AbortSignal.timeout(45000));
    if (!fantasyState.wire || fantasyState.wire.stamp !== stamp) return;
    fantasyState.wire = { busy: false, stamp, leagueId: leagueId || "", error: "", rows: data.leagues || [] };
  } catch (error) {
    if (!fantasyState.wire || fantasyState.wire.stamp !== stamp) return;
    fantasyState.wire = { busy: false, stamp, leagueId: leagueId || "", error: (error && error.message) || "The wire did not load.", rows: [] };
  }
  const live = fantasyBoard();
  if (live) paintFantasy(live);
}

async function fantasyCheckAll(board) {
  if (fantasyState.checking || !fantasyState.user) return;
  const refresh = !!fantasyState.checks;
  fantasyState.checking = true;
  fantasyState.checkError = "";
  paintFantasy(board);
  try {
    const data = await fantasyPost("/api/fantasy/league-check", { user: fantasyState.user, refresh }, AbortSignal.timeout(20000));
    const checks = {};
    (data.leagues || []).forEach((row) => { checks[row.league_id] = row; });
    fantasyState.checks = checks;
    fantasyState.checkedAt = Date.now();
  } catch (error) {
    fantasyState.checkError = String((error && error.message) || error);
  } finally {
    fantasyState.checking = false;
    paintFantasy(board);
  }
}

function fantasyStamp(data) {
  const line = (rows) => (rows || []).map((player) => (player && player.id) || `empty:${player && player.slot}`).join(",");
  if (!data) return "";
  return [line(data.start), line(data.sit), line(data.out), line(data.taxi), line(data.ir)].join("#");
}

let fantasyWatchToken = 0;

function fantasyArmWatch() {
  const token = ++fantasyWatchToken;
  const leagueId = fantasyState.leagueId;
  setTimeout(() => fantasyQuietRefresh(token, leagueId), 15000);
}

async function fantasyQuietRefresh(token, leagueId) {
  if (token !== fantasyWatchToken) return;
  if (!fantasyState.result || fantasyState.result.error || fantasyState.leagueId !== leagueId) return;
  const board = fantasyBoard();
  if (!board) return;
  try {
    const data = await fantasyPost("/api/fantasy/start-sit", { user: fantasyState.user, leagueId, watch: true });
    if (token !== fantasyWatchToken || fantasyState.leagueId !== leagueId) return;
    if (fantasyStamp(data) !== fantasyStamp(fantasyState.result)) {
      fantasyState.result = data;
      paintFantasy(board);
      return;
    }
    fantasyState.result.received = data.received;
    const received = board.querySelector(".fantasy-received");
    if (received) received.textContent = fantasyReceived(data.received);
  } catch (error) {}
  if (token === fantasyWatchToken) fantasyArmWatch();
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  if (!fantasyState.result || fantasyState.result.error || !fantasyState.leagueId) return;
  fantasyQuietRefresh(fantasyWatchToken, fantasyState.leagueId);
});

async function fantasyRun(board, leagueId, opts) {
  fantasyState.leagueId = leagueId;
  fantasyState.pickupSlot = "";
  fantasyState.result = null;
  fantasyState.openId = "";
  fantasyState.showVegas = false;
  paintFantasy(board, { loading: true });
  try {
    const body = { user: fantasyState.user, leagueId };
    if (opts && opts.refresh) body.refresh = true;
    const data = await fantasyPost("/api/fantasy/start-sit", body);
    fantasyState.result = data;
    paintFantasy(board);
  } catch (error) {
    fantasyState.result = { error: String((error && error.message) || error) };
    paintFantasy(board);
  }
}

function fantasyStatLine(player) {
  const rows = (Array.isArray(player.stats) ? player.stats : []).filter((row) => row && row.have && row.amount != null);
  if (!rows.length) return `<span class="stats mute">No Vegas lines yet</span>`;
  return `<span class="stats">${rows.map((row) => {
    const val = row.have && row.amount != null ? fantasyPts(row.amount) : "—";
    const juice = row.have && row.odds != null ? fantasyOdds(row.odds) : "";
    const lean = row.have && row.odds != null ? (Number(row.odds) < 0 ? "fav" : "dog") : "";
    return `<i><b>${fantasyEsc(row.short)}</b> ${fantasyEsc(val)}${juice ? `<em class="juice ${lean}">${fantasyEsc(juice)}</em>` : ""}</i>`;
  }).join("")}</span>`;
}

function fantasyScoreCell(player) {
  if (player.empty) return `<span class="score"><b>—</b></span>`;
  const live = player.livePts != null && Number.isFinite(Number(player.livePts));
  const primary = live ? fantasyPts(player.livePts) : fantasyPts(player.score);
  const primaryCls = live ? "live" : "vegas";
  const primaryTag = live ? "live" : "veg";
  const slp = player.sleeperPts != null && Number.isFinite(Number(player.sleeperPts)) ? fantasyPts(player.sleeperPts) : "—";
  return `<span class="score"><b class="${primaryCls}">${fantasyEsc(primary)}</b><i>${primaryTag}</i><b class="slp">${fantasyEsc(slp)}</b><i>slp</i></span>`;
}

function fantasyPct(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return "";
  return `${Math.round(v)}%`;
}

function fantasyMatchBits(player) {
  const bits = [];
  if (player.team) bits.push(player.team);
  if (player.matchup && !player.bye) bits.push(player.matchup);
  else if (player.bye) bits.push("Bye");
  return bits;
}

function fantasyMetaBits(player) {
  const bits = [];
  if (player.locked || player.gameLocked) bits.push("Locked");
  if (player.ir) bits.push("IR");
  else if (player.out) bits.push(player.injury || "Out");
  else if (player.questionable || /^questionable$/i.test(player.injury || "")) bits.push("Questionable");
  else if (player.injury && !/active|normal/i.test(player.injury)) bits.push(player.injury);
  const own = fantasyPct(player.ownPct);
  const start = fantasyPct(player.startPct);
  if (own) bits.push(`${own} own`);
  if (start) bits.push(`${start} start`);
  return bits;
}

function fantasyRoleTag(kind, player) {
  if (kind === "out") return { cls: "out", label: "Out" };
  if (kind === "ir") return { cls: "ir", label: "IR" };
  // Only flag an action. Cards stay in the Sleeper column they already occupy.
  if (kind === "start" && player && player.shouldStart === false) return { cls: "sit", label: "Sit" };
  if (kind === "sit" && player && player.shouldStart === true) return { cls: "start", label: "Start" };
  return null;
}

function fantasySoon(player) {
  const kick = Number(player && player.kick);
  const now = Date.now();
  if (!Number.isFinite(kick) || kick <= now) return "";
  if (kick - now <= 60 * 60 * 1000) return "now";
  const day = (ms) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(ms);
  return day(kick) === day(now) ? "today" : "";
}

function fantasyHole(player, pickups) {
  if (!player) return null;
  const slot = String(player.slot || "").toUpperCase();
  if (!slot) return null;
  const holes = (pickups || []).filter((row) => String(row.slot || "").toUpperCase() === slot);
  if (player.empty) return holes.find((row) => !row.holding) || null;
  return holes.find((row) => row.holding && row.holding === player.name) || null;
}

function fantasyFillKey(player, index) {
  return `${String((player && player.slot) || "").toUpperCase()}:${index}`;
}

function fantasyTogglePickup(key) {
  fantasyState.pickupSlot = fantasyState.pickupSlot === key ? "" : key;
  const board = fantasyBoard();
  if (board) paintFantasy(board);
}

function fantasyPickupList(hole) {
  const box = document.createElement("div");
  box.className = "fantasy-pickups fantasy-pickup-pop";
  const opts = (hole.options || []).map((row) =>
    `<li><b>${fantasyEsc(row.name)}</b> ${fantasyEsc(row.pos)}${row.team ? ` · ${fantasyEsc(row.team)}` : ""} <em>${fantasyEsc(fantasyPts(row.sleeperPts))} pts</em></li>`
  ).join("") || "<li class=\"quiet\">No free agents projecting into this slot right now.</li>";
  box.innerHTML = `<p>${fantasyEsc(hole.why)}</p><ul>${opts}</ul>`;
  return box;
}

function fantasySlotLabel(slot, kind) {
  const raw = String(slot || (kind === "ir" ? "IR" : kind === "taxi" ? "TAXI" : kind === "out" ? "OUT" : "BN")).toUpperCase();
  if (raw === "SUPER_FLEX") return "SUPER";
  return raw;
}

function fantasyTogglePlayer(id) {
  const next = String(id || "");
  fantasyState.openId = fantasyState.openId === next ? "" : next;
  fantasyState.showVegas = false;
  const board = fantasyBoard();
  if (board) paintFantasy(board);
}

function fantasyRow(player, kind, hole) {
  const row = document.createElement("button");
  row.type = "button";
  const locked = !!(player.locked || player.gameLocked);
  const q = !!(player.questionable || /^questionable$/i.test(player.injury || ""));
  const role = fantasyRoleTag(kind, player);
  const mismatch = !!(role && ((kind === "start" && role.cls === "sit") || (kind === "sit" && role.cls === "start")));
  row.className = `fantasy-row ${kind}${player.bye ? " bye" : ""}${locked ? " locked" : ""}${q ? " questionable" : ""}${mismatch ? " rec-swap" : ""}${hole ? " needs-fill" : ""}`;
  const slotLabel = fantasySlotLabel(player.slot, kind);
  const slot = `<i class="slot">${fantasyEsc(slotLabel)}</i>`;
  const match = fantasyMatchBits(player).join(" · ");
  const meta = fantasyMetaBits(player).join(" · ");
  const soon = mismatch ? fantasySoon(player) : "";
  const soonHtml = soon === "now" ? ` <i class="role-tag now">Right now</i>` : soon === "today" ? ` <i class="role-tag today">Today</i>` : "";
  const roleHtml = role ? ` <i class="role-tag ${role.cls}">${fantasyEsc(role.label)}</i>${soonHtml}` : "";
  row.innerHTML = `
    ${slot}
    <span class="who">
      <b>${fantasyEsc(player.name || "—")}${roleHtml}</b>
      ${match ? `<em class="match">${fantasyEsc(match)}</em>` : ""}
      ${meta ? `<em class="meta">${fantasyEsc(meta)}</em>` : ""}
    </span>
    ${player.empty ? `<span class="stats mute">Empty</span>` : fantasyStatLine(player)}
    ${fantasyScoreCell(player)}
  `;
  if (hole) {
    row.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      fantasyTogglePickup(row.dataset.fill);
    });
  } else if (player.empty) {
    row.disabled = true;
  } else {
    row.addEventListener("click", () => {
      fantasyTogglePlayer(player.id);
    });
  }
  return row;
}

function fantasyProof(player) {
  const box = document.createElement("div");
  box.className = "fantasy-proof";
  const whys = (player.why || []).map((line) => `<li>${fantasyEsc(line)}</li>`).join("") || "<li>No Vegas lines matched this player yet.</li>";
  const props = (player.props || []).map((bet) => {
    const odds = fantasyOdds(bet.odds);
    return `<li><b>${fantasyEsc(odds)}</b> ${fantasyEsc(bet.label)}${bet.match ? ` <i>${fantasyEsc(bet.match)}</i>` : ""}</li>`;
  }).join("");
  box.innerHTML = `
    <p class="fantasy-proof-head">${fantasyEsc(player.name)} · ${fantasyEsc(fantasyPts(player.score))} projected pts</p>
    <p class="fantasy-proof-method">${fantasyEsc(player.method || "Vegas lines through your league scoring.")}</p>
    <ul class="fantasy-whys">${whys}</ul>
    <button type="button" class="fantasy-vegas-toggle">${fantasyState.showVegas ? "Hide Vegas lines" : "Show Vegas lines"}</button>
    ${fantasyState.showVegas && props ? `<ul class="fantasy-props">${props}</ul>` : ""}
    ${fantasyState.showVegas && !props ? `<p class="quiet">No FanDuel props on the board for him this week.</p>` : ""}
  `;
  const toggle = box.querySelector(".fantasy-vegas-toggle");
  if (toggle) {
    toggle.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      fantasyState.showVegas = !fantasyState.showVegas;
      const board = fantasyBoard();
      if (board) paintFantasy(board);
    });
  }
  return box;
}

function fantasyReceived(iso) {
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return "";
  const time = when.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return `Sleeper sent this roster at ${time}.`;
}

function fantasyLineup(board, result) {
  const wrap = document.createElement("div");
  wrap.className = "fantasy-lineup";

  const meta = document.createElement("div");
  meta.className = "fantasy-meta";
  meta.innerHTML = `
    <div class="fantasy-meta-top">
      <p class="fantasy-league-name">${fantasyEsc((result.league && result.league.name) || "League")}</p>
      <span class="fantasy-meta-acts">
        <button type="button" class="fantasy-back fantasy-reload">Reload</button>
        <button type="button" class="fantasy-back fantasy-league-switch">Pick a different league</button>
      </span>
    </div>
    <p class="fantasy-roster-who">${fantasyEsc((result.owner && (result.owner.team_name || result.owner.display_name)) || fantasyState.user)}${result.week != null ? ` · Wk ${fantasyEsc(result.week)}` : ""}</p>
    <p class="fantasy-method">${fantasyEsc(result.method || "Projected fantasy points from Vegas lines using your Sleeper scoring.")}</p>
    ${result.received ? `<p class="fantasy-received">${fantasyEsc(fantasyReceived(result.received))}</p>` : ""}
  `;
  const switchLeague = meta.querySelector(".fantasy-league-switch");
  if (switchLeague) switchLeague.addEventListener("click", () => { fantasyBack(); });
  const reload = meta.querySelector(".fantasy-reload");
  if (reload) {
    reload.addEventListener("click", () => {
      if (!fantasyState.leagueId) return;
      fantasyRun(board, fantasyState.leagueId, { refresh: true });
    });
  }
  const leagueId = result.league && result.league.league_id;
  const acts = meta.querySelector(".fantasy-meta-acts");
  if (acts && leagueId) {
    const sleeper = document.createElement("button");
    sleeper.type = "button";
    sleeper.className = "fantasy-back";
    sleeper.textContent = "Open in Sleeper";
    sleeper.addEventListener("click", () => {
      fantasySleeperOpen(leagueId);
    });
    acts.append(sleeper);
    const wire = document.createElement("button");
    wire.type = "button";
    wire.className = "fantasy-back";
    wire.textContent = fantasyState.wire && fantasyState.wire.busy && fantasyState.wire.leagueId === leagueId ? "Checking the wire…" : "Check the wire";
    wire.disabled = !!(fantasyState.wire && fantasyState.wire.busy);
    wire.addEventListener("click", () => fantasyWireRun(board, leagueId));
    acts.append(wire);
  }
  if (result.league && result.league.league_id) wrap.append(fantasyPathBox(result.league.league_id));
  wrap.append(meta);
  if ((result.drops || []).length) {
    const drops = document.createElement("div");
    drops.className = "fantasy-drops";
    drops.append(Object.assign(document.createElement("p"), { textContent: fantasyDropSay(result.drops) }));
    wrap.append(drops);
  }
  const wireBox = fantasyWirePanel(leagueId);
  if (wireBox) wrap.append(wireBox);

  if ((result.swaps || []).length) {
    const swaps = document.createElement("div");
    swaps.className = "fantasy-swaps";
    swaps.innerHTML = `<h3>Swaps</h3>${result.swaps.map((row) => row.out ? `<p><b>Start ${fantasyEsc(row.in.name)}</b> over ${fantasyEsc(row.out.name)} <em>+${fantasyEsc(fantasyPts(row.gain))} pts</em></p>` : `<p><b>Start ${fantasyEsc(row.in.name)}</b> at ${fantasyEsc(row.slot)}.</p>`).join("")}`;
    wrap.append(swaps);
  }

  const addPlayer = (col, player, kind) => {
    const index = kind === "start" ? (result.start || []).indexOf(player) : -1;
    const hole = kind === "start" ? fantasyHole(player, result.pickups) : null;
    const key = hole ? fantasyFillKey(player, index) : "";
    const row = fantasyRow(player, kind, hole);
    if (key) row.dataset.fill = key;
    if (player.id && String(fantasyState.openId) === String(player.id)) row.classList.add("open");
    col.append(row);
    if (key && fantasyState.pickupSlot === key) col.append(fantasyPickupList(hole));
    if (!player.empty && player.id) {
      const proof = fantasyProof(player);
      if (String(fantasyState.openId) === String(player.id)) proof.classList.add("open");
      col.append(proof);
    }
  };

  // Less: starters in roster order, then bench, out, taxi, and IR. One player a line.
  const spots = document.createElement("div");
  spots.className = "fantasy-spots";
  const list = document.createElement("div");
  list.className = "fantasy-pos-cards";
  const breakBefore = (label) => {
    const rule = document.createElement("div");
    rule.className = "fantasy-break";
    rule.textContent = label;
    list.append(rule);
  };
  (result.start || []).forEach((player) => addPlayer(list, player, "start"));
  if ((result.sit || []).length) breakBefore("Bench");
  (result.sit || []).forEach((player) => addPlayer(list, player, "sit"));
  if ((result.out || []).length) breakBefore("Out");
  (result.out || []).forEach((player) => addPlayer(list, player, "out"));
  if ((result.taxi || []).length) breakBefore("Taxi");
  (result.taxi || []).forEach((player) => addPlayer(list, player, "taxi"));
  if ((result.ir || []).length) breakBefore("IR");
  (result.ir || []).forEach((player) => addPlayer(list, player, "ir"));
  spots.append(list);
  wrap.append(spots);

  const split = document.createElement("div");
  split.className = "fantasy-split";

  const start = document.createElement("section");
  start.className = "fantasy-col start";
  start.innerHTML = "<h3>Your lineup</h3>";
  (result.start || []).forEach((player) => addPlayer(start, player, "start"));
  split.append(start);

  const sit = document.createElement("section");
  sit.className = "fantasy-col sit";
  sit.innerHTML = "<h3>Your bench</h3>";
  (result.sit || []).forEach((player) => addPlayer(sit, player, "sit"));
  if (!(result.sit || []).length) {
    const none = document.createElement("p");
    none.className = "quiet";
    none.textContent = "Everyone who projects into a slot is starting.";
    sit.append(none);
  }
  split.append(sit);

  if ((result.out || []).length) {
    const out = document.createElement("section");
    out.className = "fantasy-col out";
    out.innerHTML = "<h3>Out</h3>";
    result.out.forEach((player) => addPlayer(out, player, "out"));
    split.append(out);
  }

  if ((result.taxi || []).length) {
    const taxi = document.createElement("section");
    taxi.className = "fantasy-col taxi";
    taxi.innerHTML = "<h3>Taxi</h3>";
    result.taxi.forEach((player) => addPlayer(taxi, player, "taxi"));
    split.append(taxi);
  }

  if ((result.ir || []).length) {
    const ir = document.createElement("section");
    ir.className = "fantasy-col ir";
    ir.innerHTML = "<h3>IR</h3>";
    result.ir.forEach((player) => addPlayer(ir, player, "ir"));
    split.append(ir);
  }

  wrap.append(split);
  board.append(wrap);
}

function paintFantasy(keep, opts) {
  if (!keep) fantasyVisit();
  window.asking = true;
  if (document.body.classList.contains("tv-zoom-on") && typeof tvZoomShut === "function") tvZoomShut();
  const desk = document.getElementById("desk");
  const guest = document.body.classList.contains("needs-member");
  if (guest) { if (desk && !desk.classList.contains("tv-full") && window.toggleTv) toggleTv(); }
  else if (window.goFull) goFull();
  if (window.birdQuiet) birdQuiet();
  if (!desk || !desk.classList.contains("tv-full")) { if (!guest && window.goFull) goFull(); }
  if (!desk || !desk.classList.contains("tv-full")) { window.asking = false; return; }
  if (location.pathname !== "/fantasy") history.pushState({ page: "fantasy" }, "", "/fantasy");
  desk.classList.remove("bird-on", "solo", "dug");
  if (window.tvForce) tvForce();
  if (window.tvPush) tvPush();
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
  let board = keep && keep.isConnected && keep.dataset && keep.dataset.page === "fantasy" ? keep : null;
  if (!board) {
    document.querySelectorAll(".rec-board").forEach((node) => node.remove());
    board = document.createElement("div");
    board.className = "rec-board find-board fantasy-board";
    board.dataset.page = "fantasy";
    const hold = document.getElementById("desk-hold");
    if (hold) [...row.children].forEach((node) => hold.append(node));
    row.append(board);
    row.scrollTop = 0;
  }

  board.replaceChildren();
  board.dataset.fantasyZoom = String(fantasyZoom);
  board.dataset.matchZoom = String(fantasyMatchZoom);
  board.dataset.rootZoom = String(fantasyRootZoom);
  fantasyHead(board);

  if (opts && opts.loading) {
    const load = document.createElement("div");
    load.className = "bet-load";
    load.innerHTML = `<span class="bet-bird"><img src="/scene/parrot-head.webp?v=1" alt=""></span><p>${fantasyEsc((opts && opts.loadSay) || "Projecting the roster.")}</p>`;
    board.append(load);
    return;
  }

  if (fantasyState.result && fantasyState.result.error) {
    const err = document.createElement("p");
    err.className = "fantasy-empty";
    err.textContent = fantasyState.result.error;
    board.append(err);
    fantasyLeaguePicker(board);
    return;
  }

  if (fantasyState.result) {
    fantasyLineup(board, fantasyState.result);
    fantasyArmWatch();
    return;
  }

  if (fantasyState.leagues.length) {
    if (fantasyMatchZoom > 0) fantasyAskMatchups();
    if (fantasyMatchZoom >= FANTASY_MATCH_MAX - 1) fantasyPathWarm();
    if (!fantasyState.checks && !fantasyState.checking) fantasyCheckAll(board);
    else fantasyLeaguePicker(board);
    return;
  }

  const saved = fantasySavedUser();
  if (saved && !fantasyState.wantConnect) {
    fantasyState.user = fantasyState.user || saved;
    if (!fantasyState.pulling) fantasyPullLeagues(board, saved);
    else {
      const load = document.createElement("div");
      load.className = "bet-load";
      load.innerHTML = `<span class="bet-bird"><img src="/scene/parrot-head.webp?v=1" alt=""></span><p>Looking up Sleeper…</p>`;
      board.append(load);
    }
    return;
  }

  fantasyConnect(board);
}

function fantasyCheckFromRoster(leagueId, result) {
  const starts = (result.sit || []).filter((row) => row && row.id && row.shouldStart === true);
  const sits = (result.start || []).filter((row) => row && row.id && !row.empty && row.shouldStart === false && !(row.locked || row.gameLocked));
  const tags = [];
  if (starts.length || sits.length) tags.push({ id: "change", label: "Change" });
  const pickups = (result.pickups || []).length;
  if (pickups) tags.push({ id: "pickup", label: pickups > 1 ? `Pickup ${pickups}` : "Pickup" });
  return { league_id: leagueId, name: (result.league && result.league.name) || "", ok: !tags.length, tags };
}

async function fantasyRefreshLeague(leagueId) {
  if (!leagueId || !fantasyState.user) return;
  const user = fantasyState.user;
  try {
    const [checked, scored] = await Promise.all([
      fantasyPost("/api/fantasy/league-check", { user, leagueId, refresh: true }, AbortSignal.timeout(20000)),
      fantasyPost("/api/fantasy/matchups", { user, fresh: true, leagueId }, AbortSignal.timeout(20000)),
    ]);
    if (fantasyState.user !== user) return;
    const row = (checked.leagues || []).find((item) => item && item.league_id === leagueId);
    if (row) {
      fantasyState.checks = fantasyState.checks || {};
      fantasyState.checks[leagueId] = row;
    }
    const game = (scored.leagues || []).find((item) => item && item.league_id === leagueId);
    if (game) {
      fantasyState.matchups = fantasyState.matchups || {};
      fantasyState.matchups[leagueId] = game;
    }
  } catch (error) {}
  if (fantasyState.user !== user || fantasyState.result) return;
  const live = fantasyBoard();
  if (live) paintFantasy(live);
}

function fantasyBack() {
  const board = fantasyBoard();
  if (!board || !board.isConnected) return false;
  // From a loaded lineup, go back to league pick — do not leave Fantasy.
  if (fantasyState.result || fantasyState.leagueId) {
    const leagueId = fantasyState.leagueId;
    const seen = fantasyState.result;
    fantasyState.leagueId = "";
    fantasyState.result = null;
    fantasyState.openId = "";
    fantasyState.pickupSlot = "";
    fantasyState.showVegas = false;
    if (leagueId && seen && !seen.error) {
      fantasyState.checks = fantasyState.checks || {};
      fantasyState.checks[leagueId] = fantasyCheckFromRoster(leagueId, seen);
    } else if (leagueId && fantasyState.checks) delete fantasyState.checks[leagueId];
    if (leagueId && fantasyState.matchups) delete fantasyState.matchups[leagueId];
    paintFantasy(board);
    if (leagueId) fantasyRefreshLeague(leagueId);
    return true;
  }
  return false;
}

window.paintFantasy = paintFantasy;
window.fantasyBack = fantasyBack;
window.fantasyGo = function fantasyGo() { paintFantasy(); return true; };

function fantasyFromUrl() {
  if (location.pathname !== "/fantasy") return;
  const born = Date.now();
  const open = () => {
    if (location.pathname !== "/fantasy") return;
    const shown = document.querySelector('.rec-board[data-page="fantasy"]');
    if (shown && shown.isConnected) return;
    const desk = document.getElementById("desk");
    if (desk && !document.body.classList.contains("needs-member") && window.goFull) paintFantasy();
    const live = document.querySelector('.rec-board[data-page="fantasy"]');
    if (live && live.isConnected) return;
    if (Date.now() - born < 30000) setTimeout(open, 200);
  };
  setTimeout(open, 200);
}
fantasyFromUrl();

window.addEventListener("popstate", () => {
  const open = document.querySelector('.rec-board[data-page="fantasy"]');
  if (location.pathname === "/fantasy") { if (!open) paintFantasy(); return; }
  if (!open) return;
  fantasyState.result = null;
  fantasyState.leagueId = "";
  const back = document.getElementById("desk-back");
  if (back) back.click();
});

function fantasyLeave() {
  if (location.pathname === "/fantasy") history.replaceState({ page: "home" }, "", "/");
  if (!document.body.classList.contains("needs-member")) return;
  if (window.memberCard) {
    if (window.showGateMode) showGateMode(window.memberCard.mustChangePass ? "pass" : "trial");
    if (window.deskGate) window.deskGate();
    return;
  }
  if (window.showGate) showGate();
}

const fantasyHome = document.getElementById("desk-home");
if (fantasyHome) fantasyHome.addEventListener("click", fantasyLeave);
