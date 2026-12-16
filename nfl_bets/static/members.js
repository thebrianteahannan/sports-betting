const memberFetch = window.fetch.bind(window);

function gateAskLogin() {
  const desk = document.getElementById("desk");
  const full = document.getElementById("desk-full");
  if (document.body.classList.contains("tv-zoom-on") && typeof tvZoomShut === "function") tvZoomShut();
  if (desk && full && desk.classList.contains("tv-full")) full.click();
  showGateMode("login", { stay: true });
  if (window.deskGate) window.deskGate();
  if (window.tvTickStay) tvTickStay();
  else if (window.tvTickRest) tvTickRest();
  const mail = document.getElementById("login-email");
  if (!mail) return;
  mail.classList.add("gate-mail-flash");
  try { mail.focus({ preventScroll: false }); } catch (error) { mail.focus(); }
  setTimeout(() => { if (mail.isConnected) mail.classList.remove("gate-mail-flash"); }, 1600);
}
window.gateAskLogin = gateAskLogin;

function showGateMode(mode, opts) {
  const wait = document.getElementById("gate-wait"); if (wait) wait.hidden = true;
  const trial = document.getElementById("gate-trial");
  const forgot = document.getElementById("forgot-form"), reset = document.getElementById("reset-form"), pass = document.getElementById("pass-form");
  document.getElementById("gate-pick").hidden = mode !== "pick";
  document.getElementById("member-form").hidden = mode !== "join";
  document.getElementById("login-form").hidden = mode !== "login";
  if (forgot) forgot.hidden = mode !== "forgot";
  if (reset) reset.hidden = mode !== "reset";
  if (pass) pass.hidden = mode !== "pass";
  if (trial) trial.hidden = mode !== "trial";
  if (mode === "join") bornRange(document.getElementById("member-born"));
  if (mode === "forgot") {
    const ok = document.getElementById("forgot-ok"), err = document.getElementById("forgot-error");
    if (ok) { ok.hidden = true; ok.textContent = ""; }
    if (err) err.textContent = "";
    const loginMail = document.getElementById("login-email"), forgotMail = document.getElementById("forgot-email");
    if (loginMail && forgotMail && loginMail.value && !forgotMail.value) forgotMail.value = loginMail.value;
  }
  if (mode === "pass") {
    const err = document.getElementById("pass-error");
    if (err) err.textContent = "";
    ["pass-new", "pass-new2"].forEach((id) => { const field = document.getElementById(id); if (field) field.value = ""; });
  }
  const filling = mode === "join" || mode === "login" || mode === "forgot" || mode === "reset" || mode === "pass" || mode === "trial";
  if (filling && !(opts && opts.stay)) { goFull(); if (window.tvTickStay) tvTickStay(); }
  else if (filling) { if (window.tvTickStay) tvTickStay(); }
  else if (window.tvTickRelease) tvTickRelease();
}

function gateFormOpen() {
  return ["login-form", "member-form", "forgot-form", "reset-form", "pass-form"].some((id) => { const node = document.getElementById(id); return node && !node.hidden; });
}
window.gateFormOpen = gateFormOpen;

function passShowToggle(fieldId, buttonId) {
  const field = document.getElementById(fieldId), go = document.getElementById(buttonId);
  if (!field || !go) return;
  const on = field.type === "password";
  field.type = on ? "text" : "password";
  go.textContent = on ? "Hide" : "Show";
  go.setAttribute("aria-pressed", String(on));
}

async function paintGateRecord() {
  const line = document.getElementById("gate-record");
  if (!line || line.dataset.ready) return;
  try {
    const response = await memberFetch("/api/record", { cache: "no-store" });
    if (!response.ok) return;
    const row = await response.json(), pct = Number(row.pct), won = Number(row.won), lost = Number(row.lost);
    if (!Number.isFinite(pct) || !Number.isFinite(won) || !Number.isFinite(lost)) return;
    line.dataset.ready = "1";
    line.hidden = false;
    line.innerHTML = `Recommended bets have hit <b>${pct.toFixed(1)}%</b>, from ${won} wins and ${lost} losses. <span class="fine">Past results do not promise the next ticket.</span>`;
    window.birdPct = pct.toFixed(1);
  } catch (error) {}
}

function birdBrag() {
  const archive = ((window.state && window.state.board && window.state.board.archive) || []); const parked = new Set(((window.state && window.state.board && window.state.board.shelved) || []));
  const picks = Object.entries(CARD_NAMES).flatMap(([id, name]) => (id === "hits" ? [["hits", "Five near 90% each", "five"], ["hits", "Four near 80% each", "four"]] : [[id, name, ""]])).flatMap(([id, name, part]) => {
    const done = archive.filter((ticket) => ticket.card === id && (ticket.result === "won" || ticket.result === "lost") && (!part || hitsPart(ticket) === part));
    const rates = [7, 30].map((span) => ({ span: span === 7 ? "week" : "month", pct: parseFloat(recPct(done, Date.now() - 86400000 * span)), n: recPct.n })).filter((row) => row.n >= 5 && row.pct >= 75).sort((a, b) => b.pct - a.pct);
    return rates[0] && !parked.has(part ? `${id}|${part}` : id) ? [{ id, name, part, span: rates[0].span, pct: rates[0].pct }] : [];
  }).sort((a, b) => b.pct - a.pct);
  if (!picks.length || !(window.state && window.state.admin)) { window.birdHot = null; return ""; }
  const hot = picks[window.birdTurn || 0]; window.birdTurn = ((window.birdTurn || 0) + 1) % picks.length;
  return (window.birdHot = Object.assign(hot, { text: `Not to brag, but ${hot.name} hit ${hot.pct.toFixed(1)}% this ${hot.span}.` })).text;
}
function birdBragGo(text) {
  const hot = window.birdHot; if (!hot || hot.text !== text) return false;
  if (window.goFull) goFull(); birdMenu("bets");
  const block = [...document.querySelectorAll(".rec-board .rec-strategy")].find((node) => node.dataset.card === hot.id && (node.dataset.part || "") === hot.part);
  if (block) { block.classList.add("open"); block.scrollIntoView({ block: "start" }); }
  return true;
}
function showGate() {
  if (typeof deskHydrateScene === "function") setTimeout(deskHydrateScene, 50);
  if (typeof podLoadSoon === "function") setTimeout(podLoadSoon, 1200);
  const already = document.body.classList.contains("needs-member");
  const login = document.getElementById("login-form"), join = document.getElementById("member-form");
  const form = (join && !join.hidden && join) || (login && !login.hidden && login) || (document.getElementById("forgot-form") && !document.getElementById("forgot-form").hidden && document.getElementById("forgot-form")) || (document.getElementById("reset-form") && !document.getElementById("reset-form").hidden && document.getElementById("reset-form")) || (document.getElementById("pass-form") && !document.getElementById("pass-form").hidden && document.getElementById("pass-form")) || null;
  const typing = already && form && form.contains(document.activeElement);
  document.body.classList.add("needs-member");
  const desk = document.getElementById("desk");
  if (desk) desk.classList.remove("bird-on");
  paintGateRecord();
  if (window.state) window.state.showLive = false;
  cornerReady("gate-profile", "Sign in");
  const trialOn = document.getElementById("gate-trial");
  if (!gateFormOpen() && !(trialOn && !trialOn.hidden)) showGateMode("login", { stay: true });
  if (typing) return;
  if (window.deskGate) window.deskGate();
}

window.birdBrag = birdBrag; window.birdBragGo = birdBragGo; window.recBlurb = recBlurb;

function showMember(payload) {
  if (typeof deskHydrateScene === "function") deskHydrateScene();
  if (typeof podLoadMore === "function") setTimeout(podLoadMore, 400);
  const member = payload.member || {};
  const admin = !!member.admin;
  const mustPass = !!member.mustChangePass;
  const board = member.board !== false && !mustPass;
  if (board) document.body.classList.remove("needs-member");
  else document.body.classList.add("needs-member");
  if (window.tvZoomShut) tvZoomShut();
  cornerReady("member-profile", "Profile", member.name || "");
  const wait = document.getElementById("gate-wait");
  if (wait) wait.hidden = true;
  window.memberAdmin = admin;
  memberHeading(member.name, admin);
  window.memberName = member.name || "";
  window.memberBorn = member.born || "";
  window.memberState = member.state || "";
  window.memberBook = member.book || ""; window.memberBookList = Array.isArray(member.books) && member.books.length ? member.books : (member.book ? [member.book] : []); window.memberSleeper = member.sleeper || ""; window.memberHide = member.hide || {}; window.memberTeams = Array.isArray(member.teams) ? member.teams : null; window.memberLeague = member.league || null; window.memberListed = member.listed !== false; window.memberBank = member.bankroll === true; paintListed(); paintBank();
  if (typeof rosterHide === "function") rosterHide();
  window.fullAt = member.fullAt || "";
  if (window.applyMember) applyMember(window.memberState);
  window.memberReady = !mustPass;
  const call = document.getElementById("call-name");
  if (call && document.activeElement !== call) call.value = member.name || "";
  const spoken = document.getElementById("bird-line");
  const said = spoken ? spoken.textContent : "";
  const desk = document.getElementById("desk");
  if (desk && desk.classList.contains("bird-on") && ((said === "Aight, bet!" && Date.now() > (window.squawkUntil || 0)) || said.startsWith("Hey. What") || said.startsWith("What should I call you") || said.startsWith("When were you born") || said.startsWith("Which state") || said.startsWith("Which sportsbook"))) birdGreet();
  const adminBox = document.getElementById("profile-admin");
  if (adminBox) adminBox.hidden = !admin || mustPass;
  window.memberCard = member;
  const plan = document.getElementById("activity-plan");
  if (plan) plan.hidden = false;
  if (window.paintBilling) paintBilling(member);
  const rows = payload.activity || [];
  window.ratedBuilt = rows.filter((row) => row.kind === "rate" && row.detail && row.detail.built && Number(row.detail.stars) > 0).map((row) => ({
    id: row.id, built: true, title: row.detail.title || "Built bet", american: row.detail.american,
    copy: row.detail.copy || "", legs: row.detail.legs || [], stars: Number(row.detail.stars) || 0, goodAt: row.at, result: "open",
  }));
  if (window.loadReports) window.loadReports();
  if (window.state) {
    window.state.admin = admin;
    window.state.showLive = false;
  }
  if (mustPass) {
    showGateMode("pass");
    if (window.deskGate) window.deskGate();
    return;
  }
  if (!board) {
    showGateMode("trial");
    if (window.deskGate) window.deskGate();
    return;
  }
  if (window.render) window.render();
  if (admin && window.loadAdmin) window.loadAdmin();
  if (admin && typeof startPaint === "function" && document.querySelector('#desk-glass-in .find-board[data-page="rec"] .find-start') && ![...document.querySelectorAll("#desk-glass-in .desk-games-tab")].some((tab) => tab.textContent.trim() === "History")) startPaint(1);
  if (window.tvTickPaintCards) tvTickPaintCards(true);
  if (window.tvTickMeetFirst) tvTickMeetFirst();
  if (window.trialWarnMaybe) trialWarnMaybe(member);
}

const CARD_NAMES = window.CARD_NAMES = {
  band: "−150 to +100 window",
  todayBet: "Most likely to cash today", chalk: "Heavy favorites, one ticket", four: "Four locks near 85%",
  mid3: "3 legs, −250 to −400", win4: "4 legs, −150 to −300", safe2: "Safe 2-leg, both 75%+",
  weekSafe: "3 legs, different days, near −350",
  plusLegs: "+100 to +200 legs", plus: "Four yardage legs near +250", mix21: "2 favorites and 1 underdog",
  hits: "Five near 90% vs four near 80%", low3: "Low-variance 3-leg",
  weekThree: "3 legs, different days, near −200", yards3: "3 yardage legs near 80% each",
  weekFive: "5 legs, different days, near −200", ou4: "2 overs and 2 unders",
  alt3: "Alt lines, 3 legs, 85%+",
  weekEven: "3 legs, different days, near −100", games4: "4 legs, 4 different games", early3: "Early slate, 2 to 3 legs", prime3: "Prime time, 3 legs", weekend4: "Weekend special, 4 legs", td2: "2 NFL players, 1 anytime TD each", td3: "3 NFL players, 1 anytime TD each", pay5: "A $5 bet wins $5", pay10: "A $5 bet wins $10", pay15: "A $5 bet wins $15", pay20: "A $5 bet wins $20", pay25: "A $5 bet wins $25", pay50: "A $5 bet wins $50", pra: "Do-it-all PRA", sixth: "6th man in a blowout",
};

async function refreshActivity() {
  const response = await memberFetch("/api/me", { cache: "no-store" });
  if (!response.ok) return;
  showMember(await response.json());
}

async function sendMember(path, fields, errorId) {
  const error = document.getElementById(errorId);
  error.textContent = "";
  const body = {};
  Object.entries(fields).forEach(([key, id]) => {
    body[key] = document.getElementById(id).value;
  });
  const response = await memberFetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = await response.json();
  if (!response.ok) {
    error.textContent = payload.error || "Could not open the membership.";
    return;
  }
  if (window.state) window.state.tab = "today";
  const next = payload.activity ? payload : { member: payload.member, activity: [] };
  showMember(next);
  if (next.member && next.member.mustChangePass) return;
  if (window.startDesk) window.startDesk();
  const desk = document.getElementById("desk"); const full = document.getElementById("desk-full"); if (desk && full && desk.classList.contains("tv-full")) full.click();
  if (typeof showTab === "function") showTab("today");
  const home = document.getElementById("desk-home");
  if (location.pathname === "/fantasy" && window.fantasyGo) fantasyGo();
  else if (home) home.click();
  const settle = () => {
    if (typeof homeGamesLoad === "function") homeGamesLoad();
    if (typeof homeRecsLoad === "function") homeRecsLoad();
    if (window.deskRefit) deskRefit();
    else if (window.homeGamesPaint) homeGamesPaint();
  };
  requestAnimationFrame(() => { settle(); setTimeout(settle, 120); setTimeout(settle, 450); });
}

async function signOut() {
  await memberFetch("/api/logout", { method: "POST" });
  if (window.state && window.state.timer) clearTimeout(window.state.timer);
  location.replace("/");
}

function gateFromUrl() {
  const params = new URLSearchParams(location.search);
  const reset = params.get("reset");
  if (reset) {
    history.replaceState(null, "", "/");
    const field = document.getElementById("reset-token");
    if (field) field.value = reset;
    showGateMode("reset");
    return;
  }
  const gate = params.get("gate");
  if (gate !== "join" && gate !== "login" && gate !== "forgot") return;
  history.replaceState(null, "", "/");
  showGateMode(gate);
}

function memberHeading(name, admin) {
  const heading = document.querySelector("#activity h2");
  if (!heading) return;
  heading.innerHTML = `${esc(name || "Your membership")}${admin ? `<a class="admin-tag" href="#profile-admin">Admin</a>` : ""}<button type="button" id="member-out">Sign out</button>`;
}

function cornerReady(id, label, name) {
  const who = document.getElementById("who");
  if (!who) return;
  who.hidden = false;
  if (who.parentElement !== document.body) document.body.append(who);
  let button = who.querySelector("#gate-profile, #member-profile");
  if (!button) {
    button = document.createElement("button");
    button.type = "button";
    who.append(button);
  }
  button.id = id;
  button.type = "button";
  button.disabled = false;
  button.classList.toggle("corner-wait", id === "gate-profile");
  if (id === "gate-profile") button.dataset.note = "Log in to see your profile.";
  else delete button.dataset.note;
  button.setAttribute("aria-label", label);
  button.removeAttribute("title");
  if (name) button.setAttribute("data-name", name);
  else button.removeAttribute("data-name");
  if (!button.querySelector("svg")) button.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="3.2"/><path d="M5 19c1.5-3.1 4-4.6 7-4.6s5.5 1.5 7 4.6"/></svg>`;
}

let memberChecking = true;
let profileWhenIn = false;

function openProfile() {
  if (typeof goFull === "function") goFull();
  if (typeof showTab === "function") showTab("profile");
}

async function bootMember() {
  const say = document.getElementById("gate-wait-say");
  const slow = setTimeout(() => { if (say) say.textContent = "Still checking."; }, 2000);
  let response;
  try {
    response = await memberFetch("/api/me", { cache: "no-store" });
  } catch (error) {
    clearTimeout(slow);
    memberChecking = false;
    showGate();
    if (profileWhenIn) { profileWhenIn = false; gateAskLogin(); }
    document.documentElement.classList.remove("desk-going");
    return;
  }
  clearTimeout(slow);
  memberChecking = false;
  if (!response.ok) {
    showGate();
    if (profileWhenIn) { profileWhenIn = false; gateAskLogin(); }
    gateFromUrl();
    document.documentElement.classList.remove("desk-going");
    if (location.pathname === "/fantasy" && window.fantasyGo) fantasyGo();
    return;
  }
  const payload = await response.json();
  showMember(payload);
  if (payload.member && (payload.member.mustChangePass || payload.member.board === false)) {
    profileWhenIn = false;
    document.documentElement.classList.remove("desk-going");
    if (location.pathname === "/fantasy" && payload.member.board === false && !payload.member.mustChangePass && window.fantasyGo) fantasyGo();
    return;
  }
  if (window.startDesk) window.startDesk();
  if (profileWhenIn && payload.member && payload.member.board !== false && !payload.member.mustChangePass) {
    profileWhenIn = false;
    openProfile();
  }
  if (location.pathname === "/fantasy" && window.fantasyGo) fantasyGo();
  if (new URLSearchParams(location.search).get("go") === "profile") { history.replaceState(null, "", "/"); setTimeout(() => { const me = document.getElementById("member-profile"); if (me) me.click(); requestAnimationFrame(() => requestAnimationFrame(() => document.documentElement.classList.remove("desk-going"))); }, 600); }
}

window.fetch = async function memberAwareFetch(url, options) {
  const response = await memberFetch(url, options);
  const target = String(url);
  if (response.status === 401 && target.startsWith("/api/") && !target.startsWith("/api/me") && !document.body.classList.contains("needs-member")) showGate();
  if (response.status === 402 && target.startsWith("/api/") && window.memberCard && !document.querySelector('.rec-board[data-page="fantasy"]')) showMember({ member: Object.assign({}, window.memberCard, { board: false, trial: false }), activity: [] });
  if (response.ok && (target === "/api/archive/good" || target === "/api/picks")) refreshActivity();
  return response;
};

document.getElementById("who").addEventListener("click", (event) => {
  if (event.target.closest("#member-profile")) openProfile();
  else if (event.target.closest("#gate-profile")) {
    if (memberChecking) { profileWhenIn = true; return; }
    gateAskLogin();
  }
});
document.addEventListener("click", (event) => {
  if (!event.target.closest("a.admin-tag")) return;
  const box = document.getElementById("profile-admin");
  if (!box || box.hidden) return;
  event.preventDefault();
  box.scrollIntoView({ block: "start", behavior: "smooth" });
});
function calledName() {
  return String(window.memberName || "").trim().split(/\s+/)[0];
}

function birdGreet() {
  if (typeof liveHide === "function") liveHide();
  if (typeof pageUrlHome === "function") pageUrlHome();
  const desk = document.getElementById("desk");
  const full = document.getElementById("desk-full");
  if (desk && full && desk.classList.contains("tv-full")) {
    full.click();
    if (document.querySelector(".rec-board") && !desk.classList.contains("tv-full")) return;
  }
  if (!window.memberReady || document.body.classList.contains("needs-member") || !window.birdSay) return;
  const called = calledName();
  if (!called) return birdAskName();
  if (!window.memberBorn) return birdAskBorn();
  window.asking = false;
  const shared = window.sharedGreet ? sharedGreet() : ""; birdSay(`Hey, ${called}. ${shared || "How are we going to find your favorite bet for today?"}`, [...(shared ? [["menu", window.sharedLabel ? sharedLabel() : "See the bets", "shared"]] : []), ["menu", "The Bets", "find"], ["menu", "Parlay's Picks", "rec"], ["menu", "The Games", "live"]]);
}

function birdLaw() {
  const note = window.lawNote ? lawNote() : "";
  if (!note) return false;
  if (window.lawMarkToday) lawMarkToday();
  window.asking = true;
  birdSay(note, []);
  const row = document.getElementById("bird-picks");
  if (row) {
    row.innerHTML = `<button type="button" id="bird-law-go">Continue</button>`;
    document.getElementById("bird-law-go").addEventListener("pointerdown", (event) => {
      event.preventDefault();
      window.lawShut = window.memberState || "";
      birdGreet();
    });
  }
  return true;
}

function bornRange(input) {
  if (!input) return;
  const now = new Date(), stamp = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  input.max = stamp(new Date(now.getFullYear() - 21, now.getMonth(), now.getDate()));
  input.min = stamp(new Date(now.getFullYear() - 120, now.getMonth(), now.getDate()));
}
function birdAskBorn() {
  window.asking = true;
  birdSay("When were you born? You have to be 21 to use this site.", []);
  const row = document.getElementById("bird-picks");
  if (!row) return;
  row.innerHTML = `<input id="bird-born" type="date" autocomplete="bday"><button type="button" id="bird-born-go">That's my birthday</button><p id="bird-born-error"></p>`;
  const field = row.querySelector("#bird-born");
  bornRange(field);
  field.addEventListener("keydown", (event) => { if (event.key === "Enter") saveBorn(field.value); });
  row.querySelector("#bird-born-go").addEventListener("click", () => saveBorn(field.value));
}
async function saveBorn(raw) {
  const born = String(raw || ""), error = document.getElementById("bird-born-error");
  if (!born) { if (error) error.textContent = "Enter your date of birth."; return; }
  const response = await memberFetch("/api/born", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ born }) });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) { if (error) error.textContent = payload.error || "Enter your date of birth."; return; }
  window.memberBorn = (payload.member && payload.member.born) || "";
  if (((document.getElementById("bird-line") || {}).textContent || "").startsWith("When were you born")) birdGreet();
}

function birdAskState() {
  window.asking = true;
  birdSay("Which state are you in? We need it so the site only shows bets you are allowed to place there.", []);
  const row = document.getElementById("bird-picks");
  if (row && window.paintStatePick) paintStatePick(row, saveState);
}

function birdAskBook() {
  const books = window.booksHere ? booksHere() : [];
  const mine = typeof memberBooks === "function" ? memberBooks() : (window.memberBook ? [window.memberBook] : []);
  if (!books.length || mine.some((id) => books.some((book) => book.id === id))) return false;
  window.asking = true;
  const place = window.stateName ? stateName() : "your state";
  birdSay(`Which sportsbooks are you using in ${place}? The prices on this desk are FanDuel's.`, []);
  const row = document.getElementById("bird-picks");
  if (row && window.fillBookChecks) {
    row.innerHTML = `<div id="bird-book" class="book-picks"></div><button type="button" id="bird-book-go">Those are my sportsbooks</button>`;
    fillBookChecks(document.getElementById("bird-book"));
    document.getElementById("bird-book-go").addEventListener("click", () => saveBook(bookChecks(document.getElementById("bird-book"))));
  }
  return true;
}

async function saveBook(raw) {
  const admin = !!(window.memberAdmin || (window.state && window.state.admin));
  const open = new Set((window.booksHere ? booksHere() : []).map((book) => book.id));
  const books = [...new Set((Array.isArray(raw) ? raw : [raw]).map((id) => String(id || "").trim().toLowerCase()).filter((id) => id && (admin || !open.size || open.has(id))))];
  if (!books.length) return;
  const response = await memberFetch("/api/book", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ books }) });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) return;
  window.memberBook = (payload.member && payload.member.book) || books[0] || "";
  window.memberBookList = (payload.member && payload.member.books) || books;
  if (window.fillBookChecks) fillBookChecks(document.getElementById("call-book"));
  if (window.render) window.render();
  if (typeof startPaint === "function" && document.querySelector(".find-start")) startPaint(1);
  const said = (document.getElementById("bird-line") || {}).textContent || "";
  if (said.startsWith("Which sportsbook")) birdGreet();
}

async function saveState(raw) {
  const state = String(raw || "").trim().toUpperCase();
  if (!state) return;
  const response = await memberFetch("/api/state", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ state }) });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) return;
  window.memberState = (payload.member && payload.member.state) || "";
  if (window.applyMember) applyMember(window.memberState);
  if (window.render) window.render();
  const said = (document.getElementById("bird-line") || {}).textContent || "";
  if (said.startsWith("Which state")) birdGreet();
}

function birdAskName() {
  window.asking = true;
  birdSay("What should I call you?", []);
  const row = document.getElementById("bird-picks");
  if (!row) return;
  row.innerHTML = `<input id="bird-name" maxlength="40" placeholder="Your name" autocomplete="nickname"><button type="button" id="bird-name-go">That's me</button>`;
  document.getElementById("bird-name").addEventListener("keydown", (event) => { if (event.key === "Enter") saveCalledName(event.target.value); });
  document.getElementById("bird-name-go").addEventListener("click", () => saveCalledName(document.getElementById("bird-name").value));
}

async function saveCalledName(raw) {
  const name = String(raw || "").replace(/\s+/g, " ").trim();
  if (name && name.length < 2) return;
  const response = await memberFetch("/api/name", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) return;
  window.memberName = (payload.member && payload.member.name) || "";
  memberHeading(window.memberName, window.memberAdmin);
  const call = document.getElementById("call-name");
  if (call) call.value = window.memberName;
  const who = document.querySelector("#member-profile");
  if (who) who.dataset.name = window.memberName;
  if (window.memberName) birdGreet();
  else birdAskName();
}

function hitsPart(ticket) {
  const mark = String(ticket.title || "").toLowerCase().split("·").pop();
  return mark.includes("five near 90") ? "five" : mark.includes("four near 80") ? "four" : ((ticket.legs || []).length >= 5 ? "five" : "four");
}

function recPct(rows, since) {
  const seen = new Map();
  rows.forEach((ticket) => {
    const when = Date.parse(ticket.settledAt || ticket.offeredAt || "");
    const key = (ticket.legs || []).map((leg) => leg.label).join("|");
    const prior = seen.get(key);
    if (key && Number.isFinite(when) && when >= since && (!prior || when >= prior.when)) seen.set(key, { when, won: ticket.result === "won" });
  });
  const list = [...seen.values()]; recPct.n = list.length;
  return list.length ? `${((list.filter((row) => row.won).length / list.length) * 100).toFixed(1)}%` : "—";
}

function weekPay(rows, since) {
  const seen = new Map();
  rows.forEach((ticket) => {
    const when = Date.parse(ticket.settledAt || ticket.offeredAt || "");
    const key = (ticket.legs || []).map((leg) => leg.label).join("|");
    const price = Number(ticket.american);
    const pay = price < 0 ? 500 / -price : price > 0 ? price / 20 : NaN;
    const prior = seen.get(key);
    if (key && Number.isFinite(when) && when >= since && Number.isFinite(pay) && (!prior || when >= prior.when)) seen.set(key, { when, pay });
  });
  const list = [...seen.values()].map((row) => row.pay).sort((a, b) => a - b);
  return list.length ? Math.round(list[list.length >> 1]) : 0;
}
window.recPct = recPct; window.weekPay = weekPay; window.hitsPart = hitsPart;
function recThing(head, market) {
  const text = String(head || ""), raw = String(market || "").split(/\s+-\s+/).pop().replace(/\s+\d+$/, "").trim(), first = text.split("\n")[0], who = first.replace(/\s+(yes|no)$/i, "");
  if (!raw) return text;
  const phrase = (raw.toLowerCase().startsWith(who.toLowerCase()) ? raw.slice(who.length).trim() : raw).replace(/^player\s+/i, "").replace(/^team\s+/i, "").replace(/(\d+)\s+or\s+more\b/i, "$1+").replace(/\s+/g, " ").trim().toLowerCase();
  const words = phrase.split(/[^a-z0-9+]+/).filter((word) => word.length > 2 && !/^(the|and|for|player|team|record|have|more|than|yes|no|alt|alternate|betting|combo)$/.test(word));
  const nums = phrase.match(/\d+(?:\.\d+)?\+?/g) || [], said = text.toLowerCase().replace(/\byards?\b/g, "yd").replace(/\byds\b/g, "yd").replace(/\bpoints?\b/g, "pt").replace(/\bpts\b/g, "pt").replace(/\brebounds?\b/g, "reb").replace(/\bassists?\b/g, "ast").replace(/\btouchdowns?\b/g, "td").replace(/\btds\b/g, "td");
  if (!phrase || !words.length || (words.every((word) => said.includes(word.replace(/yards?/g, "yd").replace(/yds/g, "yd").replace(/points?/g, "pt").replace(/pts/g, "pt").replace(/rebounds?/g, "reb").replace(/assists?/g, "ast").replace(/touchdowns?/g, "td").replace(/tds/g, "td"))) && nums.every((num) => text.includes(num)))) return text;
  const lowFirst = first.toLowerCase(), hole = nums.find((num) => !text.includes(num)), tail = (first.match(/\S+$/) || [""])[0].toLowerCase(), known = hole && words.every((word) => said.includes(word.replace(/yards?/g, "yd").replace(/yds/g, "yd").replace(/points?/g, "pt").replace(/pts/g, "pt").replace(/rebounds?/g, "reb").replace(/assists?/g, "ast"))) && words.some((word) => tail.startsWith(word.slice(0, 4)) || word.startsWith(tail.slice(0, 4))); let extra = phrase; if (!known) phrase.split(" ").forEach((word, i, all) => { const lead = all.slice(0, i + 1).join(" "); if (lowFirst.endsWith(lead)) extra = all.slice(i + 1).join(" "); });
  return text.replace(first, known ? `${first.replace(/\s+\S+$/, "")} ${hole} ${first.match(/\S+$/)[0]}`.replace(/\s+/g, " ").trim() : extra ? `${extra === phrase && /\s/.test(first) && phrase.split(/[^a-z0-9+]+/).includes(tail) ? first.replace(/\s+\S+$/, "") : first} ${extra}`.replace(/\s+/g, " ").trim() : first);
}
function recBlurb(ticket, shown, pct, price) { return shown && pct && window.recWin ? recWin(price) : ""; }

function recLine(leg) {
  const odds = Number(leg.odds), tag = Number.isFinite(odds) ? (odds > 0 ? `+${odds}` : String(odds)) : "";
  const parts = String(leg.label || "").split(/\s+—\s+/), head = parts[0] || "";
  const where = parts.slice(1).join(" — ") || [leg.sport, leg.match, leg.kickoff && typeof when === "function" ? `${when(leg.kickoff)} ET` : ""].filter(Boolean).join(" · ") || "";
  const market = String(leg.market || "").split(/\s+-\s+/).pop().replace(/^Either Player\s*/i, "").replace(/\s+\d+$/, "").trim(), low = head.toLowerCase(), race = market.match(/^race to\s+(\d+(?:\.\d+)?)\s+(.+)$/i), bare = market.match(/^(\d+(?:\.\d+)?\+?)\s+([a-z].+)$/i), unit = (market.match(/\b(points|tries|goals)\b/i) || [])[1], filled = race && !/race to/.test(low) ? `${head.replace(/\s+(points|tries|goals)$/i, "")} race to ${race[1]} ${race[2].toLowerCase()}` : bare && !/\d/.test(head) ? `${head} ${bare[1]} ${bare[2].toLowerCase()}` : /winning margin/i.test(market) && !/win by|\bby\s+\d|margin/i.test(low) ? head.replace(/(\d+(?:\.\d+)?\+)$/, "to win by $1") : unit && !low.includes(unit.toLowerCase()) && /\d/.test(head) ? `${head} ${unit.toLowerCase()}` : recThing(head, market);
  const title = market && /\s+or\s+|\s+&\s+/i.test(filled) && !filled.toLowerCase().includes(market.toLowerCase()) ? `${filled} · ${market}` : filled, lines = title.split("\n"), say = lines.length < 2 && title.match(/^(.*?)\s+((?:to|race to)\s+.+)$/i), cut = lines.length < 2 && !say && title.match(/^(.*?)(?:\s*:\s*|\s+)((?:\d+(?:\.\d+)?\+|[+-]\d|over\b|under\b).+)$/i), year = lines.length < 2 && !say && !cut && title.match(/^(.*?)(,\s*.+)$/), pace = year && /per game|a game|no games/.test(year[2]), named = lines.length > 1 ? `<i>${esc(lines[0])}</i>${lines.slice(1).map((line) => `<em>${esc(line)}</em>`).join("")}` : say && say[1] ? `<i>${esc(say[1])}</i> ${esc(say[2])}` : cut && cut[1] ? `<i>${esc(cut[1])}</i> ${esc(cut[2])}` : pace ? `<i>${esc(year[1])}</i><em>${esc(year[2].replace(/^,\s*/, ""))}</em>` : year && year[1] ? `<i>${esc(year[1])}</i>${esc(year[2])}` : `<i>${esc(title)}</i>`;
  return `<span class="leg-line" data-player="${esc(leg.player || "")}" data-sport="${esc(leg.sport || "")}" data-market="${esc(market)}" data-label="${esc(head)}"><b>${named}</b><i>${esc([tag, leg.pct, where].filter(Boolean).join(" · "))}</i></span>`;
}

const PAGE_FROM = { "/build": "find", "/recommended": "rec", "/history": "history", "/movement": "moves", "/bets": "manage", "/strategies": "bets" };

function pageUrl(kind) {
  window.deskPage = kind || "home";
}

function pageUrlHome() {
  window.deskPage = "home";
}

function pageOpen(kind) {
  if (kind === "manage") { window.saveGone = false; window.saveShut = false; window.pageUrlHold = true; birdMenu("find"); window.pageUrlHold = false; return; }
  birdMenu(kind);
}

function birdMenu(kind) {
  if (kind === "guide") { window.location.href = "/guide"; return; }
  if (kind === "live") {
    const bad = typeof paintLive === "function" && paintLive.length >= 2;
    const open = typeof openTheGames === "function" ? openTheGames : (!bad && typeof paintLive === "function" ? paintLive : null);
    if (open) { open(); return; }
    const frame = document.getElementById("live-frame");
    if (!frame) { window.location.href = "/live"; return; }
    if (!frame.getAttribute("src") || frame.getAttribute("src") === "about:blank") frame.src = "/live";
    document.body.classList.add("live-on");
    frame.hidden = false;
    if (typeof pageUrl === "function") pageUrl("live");
    return;
  }
  if (kind === "shared" && window.sharedOpenFresh) { sharedOpenFresh(); return; } if (kind === "how" && window.paintHow) { paintHow(); return; } if (kind === "stack" && window.trayStackOpen) { trayStackOpen(""); return; } if (kind === "pick" || kind === "ones") { if (window.birdMenu) birdMenu("bets"); return; } if (kind === "news" && window.paintRec) { if (typeof startTab !== "undefined") startTab = "news"; if (window.saveNew && !document.getElementById("desk").classList.contains("tv-full")) saveNew(); paintRec(); return; } if (kind === "rec" && window.paintRec) { if (typeof startTab !== "undefined") startTab = "rec"; if (window.saveNew && !document.getElementById("desk").classList.contains("tv-full")) saveNew(); paintRec(); return; } if (kind === "moves") { if (window.paintMoves) { if (window.goFull) goFull(); paintMoves(); return; } return; } if (kind === "history") { if (window.paintHistory) { if (window.goFull) goFull(); paintHistory(); return; } if (window.goFull) goFull(); if (typeof showTab === "function") showTab("profile"); const box = document.getElementById("admin-history"); if (box) setTimeout(() => box.scrollIntoView({ block: "start" }), 60); return; } if (kind === "fantasy" && window.paintFantasy) { paintFantasy(); return; } if (kind === "manage") { window.saveGone = false; window.saveShut = false; pageUrl("manage"); window.pageUrlHold = true; birdMenu("find"); window.pageUrlHold = false; return; } if (kind === "find" && window.paintFind) { if (window.saveNew && !document.getElementById("desk").classList.contains("tv-full")) saveNew(); paintFind(); return; } if (kind !== "bets") return;
  pageUrl("bets");
  window.asking = true; if (window.goFull) goFull(); if (window.birdQuiet) birdQuiet(); if (window.tvPush && (document.querySelector("#desk-glass-in .rec-board") || { dataset: { page: "" } }).dataset.page !== "bets") tvPush();
  const desk = document.getElementById("desk");
  if (!desk || !desk.classList.contains("tv-full")) { if (window.goFull) goFull(); }
  if (!desk || !desk.classList.contains("tv-full")) { window.asking = false; return; }
  desk.classList.remove("bird-on", "solo", "dug"); window.recOpen = false; const guide = document.getElementById("bird-guide"); if (guide) guide.hidden = true;
  const row = document.getElementById("desk-glass-in");
  if (!row) return;
  document.querySelectorAll(".rec-board").forEach((node) => node.remove());
  const board = document.createElement("div"); board.className = "rec-board"; board.dataset.page = "bets"; board.insertAdjacentHTML("afterbegin", `<h2>${window.recPast ? "Finished bets, by strategy." : "Experimental Strategy."}</h2>`);
  const archive = ((window.state && window.state.board && window.state.board.archive) || []);
  const now = Date.now();
  const day = 86400000;
  const past = !!window.recPast;
  const onRec = (event) => { const go = event.target.closest("[data-shelve-go]"); if (go) { const row = document.getElementById("desk-glass-in"); state.shelving = !state.shelving; window.recKeep = { scroll: row ? row.scrollTop : 0, strategies: [...document.querySelectorAll(".rec-strategy.open")].map((node) => `${node.dataset.card}|${node.dataset.part || ""}`), bets: [...document.querySelectorAll(".rec-bet.open")].map((node) => node.dataset.key) }; birdMenu("bets"); return; } const shelve = event.target.closest("[data-shelve]"); if (shelve) { if (window.shelveStrategy) shelveStrategy(shelve.dataset.shelve, shelve.dataset.part); return; } const hist = event.target.closest(".rec-hist"); if (hist) { const card = hist.closest(".rec-strategy"); card.classList.toggle("show-past"); card.classList.add("open"); if (window.recHistLabel) recHistLabel(card); if (window.fillOpen) fillOpen(card); return; } if (event.target.closest(".rec-bet")) return; const strategy = event.target.closest(".rec-strategy"); if (strategy) { if (strategy.classList.contains("show-past")) { strategy.classList.remove("show-past"); if (window.recHistLabel) recHistLabel(strategy); return; } strategy.classList.toggle("open"); if (strategy.classList.contains("open") && window.fillOpen) fillOpen(strategy); } };
  board.addEventListener("click", onRec);
  window.recTickets = [];
  const strategies = Object.entries(CARD_NAMES).flatMap(([id, name]) => (
    id === "hits" ? [["hits", "Five near 90% each", "five"], ["hits", "Four near 80% each", "four"]] : [[id, name, ""]]
  ));
  const filled = [], empty = [], shelf = [], parked = new Set(((window.state && window.state.board && window.state.board.shelved) || []));
  strategies.forEach(([id, name, part]) => {
    const block = document.createElement("section");
    block.className = "rec-strategy"; block.dataset.card = id; block.dataset.part = part;
    const heading = document.createElement("h3");
    heading.innerHTML = `${window.strategyNo ? `<span class="rec-no">${strategyNo(id, part)}</span>` : ""} ${name} <span class="rec-count"></span>`;
    if (window.state && state.admin && state.shelving) heading.insertAdjacentHTML("beforeend", `<button type="button" class="shelve" data-shelve="${id}" data-part="${part}">${parked.has(part ? `${id}|${part}` : id) ? "Put back" : "Archive"}</button>`);
    block.append(heading);
    const done = archive.filter((ticket) => ticket.card === id && (ticket.result === "won" || ticket.result === "lost") && (!part || hitsPart(ticket) === part));
    const history = document.createElement("p");
    history.className = "rec-history";
    const rates = [day, day * 7, day * 30, day * 365].map((span) => recPct(done, now - span)); const all = recPct(done, 0), hit = parseFloat(all), needs = archive.filter((ticket) => ticket.card === id && (!part || hitsPart(ticket) === part)).map((ticket) => { const implied = Number(ticket.impliedPct); if (ticket.impliedPct != null && ticket.impliedPct !== "" && Number.isFinite(implied)) return implied; const price = Number(ticket.american); return price > 0 ? (100 / (price + 100)) * 100 : price < 0 ? (Math.abs(price) / (Math.abs(price) + 100)) * 100 : NaN; }).filter((n) => Number.isFinite(n)).sort((a, b) => a - b), need = needs.length ? needs[needs.length >> 1] : NaN, risk = recPct.n >= 3 && Number.isFinite(hit) && Number.isFinite(need) ? Math.min(100, Math.max(0, Math.round(50 + (need - hit) * recPct.n / (recPct.n + 12) / 2))) : NaN; if (Number.isFinite(risk)) block.classList.add(risk < 40 ? "rec-low" : risk < 50 ? "rec-mid" : risk < 60 ? "rec-hot" : "rec-high");
    history.innerHTML = rates.map((text, index) => index && text !== "—" ? `<span data-rate="${index}">${text}</span>` : "").join("") + (Number.isFinite(risk) ? `<i class="rec-pay" data-rate="4">Hits ${all}. Needs ${need.toFixed(1)}%. Risk ${risk}.</i>` : "");
    block.dataset.rates = rates.map((text) => parseFloat(text)).concat(risk).join(",");
    block.append(history);
    const seen = new Set();
    const live = (ticket) => ![ticket.kickoff, ...(ticket.legs || []).map((leg) => leg.kickoff)].some((iso) => Number.isFinite(Date.parse(iso || "")) && Date.parse(iso || "") <= now);
    archive.filter((ticket) => ticket.card === id && (!part || hitsPart(ticket) === part) && ticket.legs && ticket.legs.length && (ticket.legs || []).every((leg) => !leg.sport || OPEN_SPORTS.includes(leg.sport)) && !(window.blockCollege && blockCollege(ticket)) && (past ? (ticket.result === "won" || ticket.result === "lost") : (((!ticket.result || ticket.result === "open") && live(ticket)) || ticket.result === "won" || ticket.result === "lost")))
      .sort((a, b) => ((a.result === "won" || a.result === "lost") === (b.result === "won" || b.result === "lost") ? 0 : ((a.result === "won" || a.result === "lost") ? 1 : -1)) || ((past || a.result === "won" || a.result === "lost") ? 0 : ((b.edge === true) - (a.edge === true) || (b.why ? 1 : 0) - (a.why ? 1 : 0))) || String(((past || a.result === "won" || a.result === "lost") ? b.settledAt : b.offeredAt) || "").localeCompare(String(((past || a.result === "won" || a.result === "lost") ? a.settledAt : a.offeredAt) || "")))
      .forEach((ticket) => {
        const key = `${(past || ticket.result === "won" || ticket.result === "lost") ? ticket.settledAt : ticket.american}|${ticket.result || ""}|${ticket.legs.map((leg) => leg.label).join("|")}`;
        if (seen.has(key)) return;
        seen.add(key);
        const bet = document.createElement("div");
        const told = ticket.why && ticket.why !== "This parlay has the highest chance in this list."; bet.className = `${ticket.edge && told ? "rec-bet rec-edge" : "rec-bet"}${!past && (ticket.result === "won" || ticket.result === "lost") ? " rec-was" : ""}`; bet.dataset.key = key;
        if (ticket.result === "won" || ticket.result === "lost") bet.classList.add(ticket.result);
        bet.dataset.rec = String((window.recTickets = window.recTickets || []).push({ ticket, name, rates: block.dataset.rates }) - 1);
        const price = Number(ticket.american);
        const shown = Number.isFinite(price) ? (price > 0 ? `+${price}` : String(price)) : "";
        const pct = ticket.impliedPct != null && ticket.impliedPct !== "" ? `${ticket.impliedPct}%` : "";
        const mark = ticket.result === "won" ? "Won" : ticket.result === "lost" ? "Lost" : ticket.edge && told ? "Better" : "";
        const head = document.createElement("b");
        const betWon = Number.isFinite(price) && price ? Math.round((price < 0 ? 500 / -price : price / 20) * 100) / 100 : NaN; const cash = Number.isFinite(betWon) ? `$5 profits $${Math.abs(betWon - Math.round(betWon)) < 0.005 ? Math.round(betWon) : betWon.toFixed(2)}` : ""; const serial = window.betSerial ? betSerial(ticket) : ""; const oneGame = ((legs) => { const games = (legs || []).map((leg) => String(leg.match || leg.gameId || "")); return games.length > 1 && games.every(Boolean) && new Set(games).size === 1; })(ticket.legs); head.innerHTML = [serial && `<i class="no">${esc(serial)}</i>`, shown && `<i class="px">${esc(shown)}</i>`, pct && `<i class="pct">${esc(pct)}</i>`, cash && `<i class="pay">${esc(cash)}</i>`, oneGame && `<i class="sg">Same game</i>`, mark && `<i class="mk">${esc(mark)}</i>`].filter(Boolean).join("");
        const gist = document.createElement("p");
        gist.className = "rec-gist";
        gist.innerHTML = told ? `<em>${esc(ticket.why)}</em>` : "";
        bet.append(head); if (gist.innerHTML) bet.append(gist); const shareBtn = document.createElement("button"); shareBtn.type = "button"; shareBtn.className = "share-bet"; shareBtn.dataset.share = "rec"; shareBtn.dataset.shareId = bet.dataset.rec; shareBtn.setAttribute("aria-label", "Share this bet"); bet.append(shareBtn); (ticket.legs || []).forEach((leg) => { const odds = Number(leg.odds); const legTag = Number.isFinite(odds) ? (odds > 0 ? `+${odds}` : String(odds)) : ""; const raw = String(leg.label || "").split(/\s+—\s+/)[0].trim(); const said = recThing(raw, leg.market || ""); const stamp = leg.kickoff && typeof window.when === "function" ? `${window.when(leg.kickoff)} ET` : ""; const piece = document.createElement("div"); piece.className = "find-leg-read"; piece.dataset.who = ((player, named) => (/quarter|half|period|inning|^(?:1st|2nd|3rd|4th|first|last)\b/i.test(player) ? named : player) || named)(leg.player || "", raw.split(/\d/)[0].replace(/\s+(over|under)\b.*$/i, "").trim()); piece.dataset.raw = raw; piece.dataset.market = leg.market || ""; piece.dataset.odds = String(odds || ""); piece.dataset.sport = leg.sport || ""; const priceLine = document.createElement("p"); priceLine.className = "leg-price"; const pctBit = typeof findPct === "function" ? findPct(odds) : (leg.pct || ""); const cashBit = legTag && typeof findCash === "function" ? `$5 profits ${findCash(odds)}` : ""; priceLine.innerHTML = [legTag && `<i class="px">${esc(legTag)}</i>`, pctBit && `<i class="pct">${esc(pctBit)}</i>`, cashBit && `<i class="pay">${esc(cashBit)}</i>`].filter(Boolean).join("") + (leg.sport ? `<b class="leg-league">${esc(leg.sport)}</b>` : ""); const line = document.createElement("p"); line.className = "rec-gist"; const whoName = piece.dataset.who || ""; const prop = whoName && said.toLowerCase().startsWith(whoName.toLowerCase()) ? said.slice(whoName.length).trim() : said; const where = [leg.match, stamp].filter(Boolean).join(", "); line.innerHTML = `${whoName ? `<i class="who">${esc(whoName)}</i>` : ""}${prop && prop.toLowerCase() !== whoName.toLowerCase() ? ` <i class="prop">${esc(prop)}</i>` : ""}${where ? `<em>${esc(where)}</em>` : ""}`; piece.append(priceLine, line); bet.append(piece); });
        block.append(bet);
      });
    heading.querySelector(".rec-count").textContent = block.querySelectorAll(past ? ".rec-bet" : ".rec-bet:not(.rec-was)").length; const tally = document.createElement("span"); tally.innerHTML = `${past ? archive.filter((ticket) => ticket.card === id && (!part || hitsPart(ticket) === part) && ticket.legs && ticket.legs.length && !(window.blockCollege && blockCollege(ticket)) && (!ticket.result || ticket.result === "open") && live(ticket)).reduce((keys, ticket) => keys.add(ticket.legs.map((leg) => leg.label).join("|")), new Set()).size : block.querySelectorAll(".rec-bet:not(.rec-was)").length} live, ${recPct.n ? `<button type="button" class="rec-hist">${recPct.n} in history</button>` : "0 in history"}`; const spot = history.querySelector(".rec-pay"); if (spot) history.insertBefore(tally, spot); else history.append(tally); const pays = [...block.querySelectorAll(".rec-bet:not(.rec-was) b")].map((node) => { const hit = node.textContent.match(/\$5 profits \$([0-9.]+)/); return hit ? Number(hit[1]) : NaN; }).filter((n) => Number.isFinite(n)).sort((a, b) => a - b), mid = pays.length ? pays[pays.length >> 1] : (Number.isFinite(need) && need > 0 && need < 100 ? Math.round(5 * (100 / need - 1) * 100) / 100 : NaN), bucks = Number.isFinite(mid) ? `$${Math.abs(mid - Math.round(mid)) < 0.005 ? Math.round(mid) : mid.toFixed(2)}` : ""; if (bucks) { const line = history.querySelector(".rec-pay"); if (line) line.textContent += ` $5 profits ${bucks}.`; else history.insertAdjacentHTML("beforeend", `<i class="rec-pay">$5 profits ${bucks}.</i>`); }
    if (parked.has(part ? `${id}|${part}` : id)) shelf.push(block);
    else if (!block.querySelector(past ? ".rec-bet" : ".rec-bet:not(.rec-was)")) {
      const note = document.createElement("p");
      note.textContent = past ? "None finished yet." : "None you can place right now.";
      block.append(note);
      empty.push(block);
    } else filled.push(block);
  });
  filled.forEach((block) => board.append(block));
  empty.forEach((block) => board.append(block));
  if (window.paintRecFilters) paintRecFilters(board); const title = board.querySelector("h2"); if (title) board.prepend(title);
  if (shelf.length) {
    const aside = document.createElement("div"); aside.className = "rec-shelf"; aside.innerHTML = "<h2>Archived strategies.</h2>"; shelf.forEach((block) => aside.append(block)); board.append(aside);
  }
  const hold = document.getElementById("desk-hold"); if (hold) [...row.children].forEach((node) => hold.append(node)); row.append(board); if (window.recKeep) { const keep = window.recKeep; window.recKeep = null; board.querySelectorAll(".rec-strategy").forEach((node) => node.classList.toggle("open", keep.strategies.includes(`${node.dataset.card}|${node.dataset.part || ""}`))); board.querySelectorAll(".rec-bet").forEach((node) => node.classList.toggle("open", keep.bets.includes(node.dataset.key))); row.scrollTop = keep.scroll; } else row.scrollTop = 0; if (window.openShared) openShared(board);
}

function goFull() {
  const desk = document.getElementById("desk");
  const full = document.getElementById("desk-full");
  if (document.body.classList.contains("needs-member") && window.tvZoomOpen) { tvZoomOpen(); return; }
  if (document.body.classList.contains("tv-zoom-on") && typeof tvZoomShut === "function") tvZoomShut();
  if (desk && !desk.classList.contains("tv-full")) {
    if (window.tvPush) tvPush();
    if (window.toggleTv) toggleTv();
    else if (full) full.click();
  }
}
window.goFull = goFull;

function openRecommended(id) {
  goFull();
  window.asking = false;
  if (window.birdQuiet) birdQuiet();
  window.digOn = false;
  const desk = document.getElementById("desk");
  if (desk) desk.classList.remove("bird-on", "dug");
  const guide = document.getElementById("bird-guide");
  if (guide) guide.hidden = true;
  const head = document.getElementById("desk-head");
  if (head) head.classList.remove("bird-talk");
  const card = document.getElementById(id);
  const week = id === "week" || id === "week5" || id === "safe";
  if (typeof showTab === "function") showTab(week ? "week" : "today");
  const glass = document.getElementById("desk-glass-in");
  if (card && glass && !glass.contains(card)) glass.append(card);
  if (card) { card.hidden = false; card.scrollIntoView({ block: "start" }); }
}

window.birdMenu = birdMenu;
window.pageUrl = pageUrl;
window.pageUrlHome = pageUrlHome;

function pageFromUrl() {
  let kind = PAGE_FROM[location.pathname] || (location.pathname === "/fantasy" ? "fantasy" : "");
  if (kind === "rec" && new URLSearchParams(location.search).get("tab") === "news") kind = "news";
  if (!kind) return;
  const wait = setInterval(() => {
    if (!window.memberReady || typeof birdMenu !== "function") return;
    clearInterval(wait);
    pageOpen(kind);
    pageUrl(kind === "manage" ? "find" : kind === "news" ? "rec" : kind);
  }, 250);
}
pageFromUrl();

document.getElementById("bird-guide").addEventListener("pointerdown", (event) => {
  const star = event.target.closest("#greet-rate [data-card]"); if (star && window.openStrategy) { event.preventDefault(); openStrategy(star.dataset.card, star.dataset.part || ""); return; }   const menu = event.target.closest("[data-menu]");
  if (menu && menu.classList.contains("corner-wait")) { event.preventDefault(); return; }
  if (menu) { event.preventDefault(); window.asking = true; if (menu.dataset.menu !== "live") goFull(); birdMenu(menu.dataset.menu); return; }
  if (!event.target.closest("#bird-picks button")) return;
  const line = (document.getElementById("bird-line") || {}).textContent || "";
  const note = window.lawNote ? lawNote() : "";
  if (note && line === note) window.lawShut = window.memberState || "";
});
function paintBank() {
  const onBtn = document.getElementById("profile-bank-on"), offBtn = document.getElementById("profile-bank-off"), slate = document.getElementById("profile-slate");
  const on = window.memberBank === true;
  if (onBtn && offBtn) {
    onBtn.classList.toggle("on", on); offBtn.classList.toggle("on", !on);
    onBtn.setAttribute("aria-pressed", String(on)); offBtn.setAttribute("aria-pressed", String(!on));
  }
  if (slate) slate.hidden = !on;
}

async function saveBank(on) {
  const response = await memberFetch("/api/bankroll", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bankroll: !!on }) });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) return;
  window.memberBank = !!(payload.member && payload.member.bankroll);
  paintBank();
  if (window.memberBank && typeof slateProfile === "function") slateProfile();
  if (typeof manageRefresh === "function" && document.querySelector(".manage-board")) manageRefresh();
}

function paintListed() {
  const pub = document.getElementById("profile-public"), priv = document.getElementById("profile-private"), on = window.memberListed !== false;
  if (!pub || !priv) return;
  pub.classList.toggle("on", on); priv.classList.toggle("on", !on);
  pub.setAttribute("aria-pressed", String(on)); priv.setAttribute("aria-pressed", String(!on));
}

async function saveListed(on) {
  const response = await memberFetch("/api/listed", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ listed: on }) });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) return;
  window.memberListed = !payload.member || payload.member.listed !== false;
  paintListed();
}

document.getElementById("pane-profile").addEventListener("click", (event) => {
  if (event.target.closest("#member-out")) signOut();
  if (event.target.closest("#call-save")) saveCalledName(document.getElementById("call-name").value);
  if (event.target.closest("#book-save")) saveBook(typeof bookChecks === "function" ? bookChecks(document.getElementById("call-book")) : []);
  if (event.target.closest("#profile-public")) saveListed(true);
  if (event.target.closest("#profile-private")) saveListed(false);
  if (event.target.closest("#profile-bank-on")) saveBank(true);
  if (event.target.closest("#profile-bank-off")) saveBank(false);
});
window.birdGreet = birdGreet;
function noteTaste(kind, detail) {
  return memberFetch("/api/taste", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slot: kind, ...(detail || {}) }) }).catch(() => {});
}
window.noteTaste = noteTaste;
document.getElementById("gate-join").addEventListener("click", () => showGateMode("join"));
document.getElementById("gate-have").addEventListener("click", () => showGateMode("login"));
document.getElementById("join-signin").addEventListener("click", () => showGateMode("login"));
document.getElementById("login-join").addEventListener("click", (event) => { event.preventDefault(); showGateMode("join"); });
document.getElementById("login-forgot").addEventListener("click", (event) => { event.preventDefault(); showGateMode("forgot"); });
document.getElementById("forgot-back").addEventListener("click", (event) => { event.preventDefault(); showGateMode("login"); });
document.getElementById("reset-back").addEventListener("click", (event) => { event.preventDefault(); showGateMode("login"); });
const trialPay = document.getElementById("gate-trial-pay");
if (trialPay) trialPay.addEventListener("click", () => {
  if (window.openBilling) openBilling("/api/billing/checkout", { plan: "pro" }).catch((error) => {
    const note = document.getElementById("billing-note");
    if (note) note.textContent = error.message;
    else alert(error.message || "Billing could not open.");
  });
  else { goFull(); showTab("profile"); }
});
const trialOut = document.getElementById("gate-trial-out");
if (trialOut) trialOut.addEventListener("click", () => signOut());
function joinPassState() {
  const pass = document.getElementById("member-pass");
  const again = document.getElementById("member-pass2");
  const a = pass ? pass.value : "";
  const b = again ? again.value : "";
  return { a, b, len: a.length >= 8, match: a.length > 0 && a === b };
}

function paintJoinPass() {
  const box = document.getElementById("member-pass-check");
  const pass = document.getElementById("member-pass");
  const again = document.getElementById("member-pass2");
  if (!box || !pass || !again) return;
  const { a, b, len, match } = joinPassState();
  const on = document.activeElement === pass || document.activeElement === again || a.length > 0 || b.length > 0;
  box.hidden = !on;
  const lenRow = box.querySelector('[data-rule="len"]');
  const matchRow = box.querySelector('[data-rule="match"]');
  if (lenRow) lenRow.classList.toggle("ok", len);
  if (matchRow) {
    matchRow.hidden = !(b.length > 0 || len);
    matchRow.classList.toggle("ok", match);
  }
  box.classList.toggle("pass-ok", len && match);
  if (len && match) box.hidden = true;
}

document.getElementById("member-form").addEventListener("input", (event) => {
  if (!event.target.closest("#member-pass, #member-pass2")) return;
  paintJoinPass();
});
document.getElementById("member-form").addEventListener("focusin", (event) => {
  if (!event.target.closest("#member-pass, #member-pass2")) return;
  paintJoinPass();
});
document.getElementById("member-form").addEventListener("focusout", (event) => {
  if (!event.target.closest("#member-pass, #member-pass2")) return;
  setTimeout(paintJoinPass, 0);
});
document.getElementById("member-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  paintJoinPass();
  const { a, b, len, match } = joinPassState();
  const error = document.getElementById("member-error");
  const name = document.getElementById("member-name");
  const born = document.getElementById("member-born");
  const state = document.getElementById("member-state");
  const email = document.getElementById("member-email");
  if (name && !String(name.value || "").trim()) { if (error) error.textContent = "Enter your name."; name.focus(); return; }
  if (born && !born.value) { if (error) error.textContent = "Enter your date of birth."; born.focus(); return; }
  if (state && !state.value) { if (error) error.textContent = "Choose your state."; state.focus(); return; }
  if (email && !String(email.value || "").trim()) { if (error) error.textContent = "Enter your email."; email.focus(); return; }
  if (!a) { if (error) error.textContent = "Enter a password."; document.getElementById("member-pass").focus(); return; }
  if (!len) {
    if (error) error.textContent = "Use at least 8 characters.";
    document.getElementById("member-pass").focus();
    return;
  }
  if (!b) { if (error) error.textContent = "Confirm your password."; document.getElementById("member-pass2").focus(); return; }
  if (!match) {
    if (error) error.textContent = "Passwords must match.";
    document.getElementById("member-pass2").focus();
    return;
  }
  if (typeof form.reportValidity === "function" && !form.reportValidity()) return;
  if (error) error.textContent = "";
  sendMember("/api/join", {
    name: "member-name",
    email: "member-email",
    password: "member-pass",
    born: "member-born",
    state: "member-state",
  }, "member-error");
});
document.getElementById("login-pass-show").addEventListener("click", () => passShowToggle("login-pass", "login-pass-show"));
document.getElementById("reset-pass-show").addEventListener("click", () => passShowToggle("reset-pass", "reset-pass-show"));
const passNewShow = document.getElementById("pass-new-show");
if (passNewShow) passNewShow.addEventListener("click", () => passShowToggle("pass-new", "pass-new-show"));
document.getElementById("login-form").addEventListener("submit", (event) => {
  event.preventDefault();
  sendMember("/api/login", {
    email: "login-email",
    password: "login-pass",
  }, "login-error");
});
const passForm = document.getElementById("pass-form");
if (passForm) passForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const error = document.getElementById("pass-error");
  const a = document.getElementById("pass-new"), b = document.getElementById("pass-new2");
  if (error) error.textContent = "";
  if (!a || !a.value) { if (error) error.textContent = "Enter a password."; if (a) a.focus(); return; }
  if (a.value.length < 8) { if (error) error.textContent = "Use at least 8 characters."; a.focus(); return; }
  if (!b || a.value !== b.value) { if (error) error.textContent = "Passwords must match."; if (b) b.focus(); return; }
  const response = await memberFetch("/api/pass", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: a.value }) });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) { if (error) error.textContent = payload.error || "Could not update the password."; return; }
  if (window.state) window.state.tab = "today";
  showMember(payload);
  if (window.startDesk) window.startDesk();
  const desk = document.getElementById("desk"); const full = document.getElementById("desk-full"); if (desk && full && desk.classList.contains("tv-full")) full.click();
  if (typeof showTab === "function") showTab("today");
  const home = document.getElementById("desk-home");
  if (location.pathname === "/fantasy" && window.fantasyGo) fantasyGo();
  else if (home) home.click();
});
document.getElementById("forgot-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const error = document.getElementById("forgot-error"), ok = document.getElementById("forgot-ok"), email = document.getElementById("forgot-email");
  if (error) error.textContent = "";
  if (ok) { ok.hidden = true; ok.textContent = ""; }
  const response = await memberFetch("/api/forgot", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: email ? email.value : "" }) });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) { if (error) error.textContent = payload.error || "Could not send a reset link."; return; }
  if (ok) {
    ok.hidden = false;
    ok.textContent = payload.say || "If that email is on a membership, a reset link is on its way.";
    if (payload.link) {
      const go = document.createElement("a");
      go.href = payload.link;
      go.textContent = "Open reset link";
      go.addEventListener("click", (click) => {
        click.preventDefault();
        const token = new URL(payload.link, location.origin).searchParams.get("reset") || "";
        const field = document.getElementById("reset-token");
        if (field) field.value = token;
        showGateMode("reset");
      });
      ok.append(document.createTextNode(" "), go);
    }
  }
});
document.getElementById("reset-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const error = document.getElementById("reset-error");
  const a = document.getElementById("reset-pass"), b = document.getElementById("reset-pass2"), token = document.getElementById("reset-token");
  if (error) error.textContent = "";
  if (!a || !a.value) { if (error) error.textContent = "Enter a password."; if (a) a.focus(); return; }
  if (a.value.length < 8) { if (error) error.textContent = "Use at least 8 characters."; a.focus(); return; }
  if (!b || a.value !== b.value) { if (error) error.textContent = "Passwords must match."; if (b) b.focus(); return; }
  const response = await memberFetch("/api/reset", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: token ? token.value : "", password: a.value }) });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) { if (error) error.textContent = payload.error || "Could not update the password."; return; }
  showGateMode("login");
  const note = document.getElementById("login-error");
  if (note) note.textContent = payload.say || "Password updated. Sign in with the new one.";
});

bootMember();
