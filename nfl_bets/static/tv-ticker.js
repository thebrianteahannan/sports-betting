/** TV ticker on the member menu: the parrot's menu, meet Parlay, a golden parlay, then a golden, silver, or bronze ticket. */

const tvTick = { at: "menu", timer: 0, pick: null, parlay: null, loading: false, hold: false };
const TV_TICK_SLOTS = ["tv-tick-meet", "tv-tick-state", "tv-tick-askbook", "tv-tick-teams", "tv-tick-day", "tv-tick-pick", "tv-tick-news", "tv-tick-lazy", "tv-tick-way", "tv-tick-steady", "tv-tick-how", "tv-tick-odds", "tv-tick-book", "tv-tick-qr", "tv-tick-law", "tv-tick-risk", "tv-tick-help"];

function tvTickAsks() {
  if (!window.memberReady || document.body.classList.contains("needs-member")) return [];
  const pages = [];
  if (!window.memberState) pages.push("state");
  const books = window.booksHere ? booksHere() : [];
  const mine = typeof memberBooks === "function" ? memberBooks() : (window.memberBook ? [window.memberBook] : []);
  if (window.memberState && books.length && !mine.some((id) => books.some((book) => book.id === id))) pages.push("askbook");
  if (window.memberTeams === null) pages.push("teams");
  return pages;
}

function tvTickMember() {
  return !!(window.memberReady && !document.body.classList.contains("needs-member") && !tvTickGateOn());
}

function tvTickNews() {
  return (Array.isArray(window.beatNews) ? window.beatNews : []).filter((item) => item && !item.old);
}

function tvTickPages() {
  return [...(tvTickGateOn() ? [] : ["menu"]), "meet", ...tvTickAsks(), ...(tvTickMember() && tvTickNews().length ? ["news"] : []), ...(tvTick.parlay ? ["day"] : []), ...(tvTick.pick ? ["pick"] : []), "steady", "how", "odds", "book", "qr", "risk", "help"];
}

function tvTickPayload() {
  return tvTick.at === "day" ? tvTick.parlay : tvTick.pick;
}

function tvTickCardHtml(pick, guest) {
  const odds = Number(pick && pick.odds);
  if (!pick || !Number.isFinite(odds)) return "";
  const price = odds > 0 ? `+${odds}` : String(odds);
  const win = (odds > 0 ? (5 * odds) / 100 : (5 * 100) / Math.abs(odds)).toFixed(2);
  const when = pick.kickoff ? new Date(pick.kickoff).toLocaleTimeString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" }) + " ET" : "";
  const share = `<button type="button" class="tv-tick-share" data-tick-share>Share with a friend</button>`;
  const open = guest ? `<p class="gate-sample-more">Sign up or sign in to open the game and the rest of tonight's picks.</p><button type="button" class="tv-tick-open" data-tick-join>Start free for 7 days</button>` : `<button type="button" class="tv-tick-open" data-tick-open>Open the game &#8250;</button>`;
  const acts = guest ? `${share}${open}` : `<div class="tv-tick-acts">${share}${open}</div>`;
  const more = guest ? `<button type="button" class="tv-tick-more" data-tick-login>Sign in</button>` : `<button type="button" class="tv-tick-more" data-tick-more>View more recommended bets &#8250;</button>`;
  const betIt = guest ? "" : `<button type="button" class="tv-tick-bet" data-tick-bet>Bet it</button>`;
  const isParlay = Array.isArray(pick.bets) && pick.bets.length;
  const juiceAt = (() => {
    const rows = Array.isArray(pick.bets) ? pick.bets : [];
    const scored = rows.filter((bet) => /anytime|touchdown|goal/i.test(`${bet.rung || ""} ${bet.label || ""}`));
    const pool = scored.length ? scored : rows.filter((bet) => !/^(The over|The under|The spread|The win)$/i.test(String(bet.rung || "")));
    if (!pool.length) return -1;
    let at = 0;
    pool.forEach((bet, i) => {
      const odds = Number(bet.odds), cur = Number(pool[at].odds);
      const rank = (value) => (value > 0 ? value : 10000 / Math.abs(value || 1));
      if (rank(odds) > rank(cur)) at = i;
    });
    const hit = pool[at];
    return rows.findIndex((bet) => bet === hit || (`${bet.label}|${bet.odds}` === `${hit.label}|${hit.odds}`));
  })();
  const metal = !!pick.metal;
  const legParts = (bet, at) => {
    if (!metal) return { role: at === juiceAt || /anytime|touchdown|goal/i.test(`${bet.rung || ""} ${bet.label || ""}`) ? "Pays" : "Anchor", leg: bet.show || bet.label };
    const raw = String(bet.show || bet.label || "").replace(/\s+/g, " ").trim();
    const team = raw.match(/^(.*?)\s+(?:alternate|alt)\s+total[^:]*:\s*(over|under)\s*\(?([\d.]+)\)?/i);
    if (!team) return { role: "", leg: raw };
    const name = team[1].replace(/^[A-Z]{2,3}\s+/, "").trim();
    return { role: `${team[2]} ${team[3]}`, leg: name ? `${name} total` : team[1] };
  };
  const legs = isParlay ? `<ul class="gate-sample-legs">${pick.bets.map((bet, at) => { const part = legParts(bet, at); return `<li>${part.role ? `<span class="gate-sample-role">${esc(part.role)}</span>` : ""}<span class="gate-sample-leg">${esc(part.leg)}</span><b>${esc(Number(bet.odds) > 0 ? `+${bet.odds}` : String(bet.odds))}</b></li>`; }).join("")}</ul>` : "";
  const head = pick.ticketName || (pick.metal && pick.metalName) || (isParlay ? "Parlay of the Day" : "Today's free pick");
  const bet = metal ? `${esc(pick.metalName || "Parlay")} · ${pick.bets.length} ${pick.bets.length === 1 ? "leg" : "legs"} <b>${esc(price)}</b>` : isParlay ? `4-leg · 3 players + game bet <b>${esc(price)}</b>` : `${esc(pick.label)} <b>${esc(price)}</b>`;
  return `<div class="tv-tick-stack"><div class="tv-tick-card">${betIt}<p class="gate-sample-head">${head}</p><p class="gate-sample-bet">${bet}</p><p class="gate-sample-game">${esc([pick.match, when].filter(Boolean).join(" · "))}</p>${legs}<p class="gate-sample-why">${esc(pick.how || "")}</p><p class="gate-sample-pay">$5 profits $${win}.</p>${acts}</div>${more}</div>`;
}

function tvTickBet(pick, button) {
  if (!pick || typeof startRandomAdd !== "function") return;
  const rows = (Array.isArray(pick.bets) && pick.bets.length ? pick.bets : [pick]).map((row) => ({
    label: row.label,
    odds: row.odds,
    market: row.market || "",
    match: row.match || row.game || pick.match || pick.open || "",
    who: row.who || "",
    kickoff: row.kickoff || pick.kickoff || "",
  })).filter((row) => row.label);
  if (!rows.length) return;
  const want = rows.map((row) => row.label).sort().join("~");
  const already = typeof saveList === "function" && saveList().some((row) => (row.legs || []).map((leg) => leg.label).sort().join("~") === want);
  if (already) {
    if (button) { button.textContent = "Added"; button.classList.add("on"); button.setAttribute("aria-label", "Added to My Bets"); }
    return;
  }
  const board = document.querySelector(".find-board") || { people: [] };
  const legs = rows.map((row) => (typeof recParlayHit === "function"
    ? recParlayHit(board, row)
    : { person: { key: String(row.label).toLowerCase(), name: row.who || row.label, bets: [] }, bet: row })).filter((leg) => leg && leg.bet && leg.bet.label);
  if (!legs.length) return;
  if (typeof betFromSay === "function") betFromSay(rows.length > 1 ? "Parlay of the Day" : "Today's free pick", true);
  if (!startRandomAdd(board, legs, 5, true)) return;
  if (button) { button.textContent = "Added"; button.classList.add("on"); button.setAttribute("aria-label", "Added to My Bets"); }
}

function tvTickMetKey() {
  const id = window.memberCard && window.memberCard.id;
  return id ? `pod-met-parlay:${id}` : "";
}

function tvTickMetSeen() {
  const key = tvTickMetKey();
  if (!key) return true;
  try { return localStorage.getItem(key) === "1"; } catch (error) { return true; }
}

function tvTickMetMark() {
  const key = tvTickMetKey();
  if (!key) return;
  try { localStorage.setItem(key, "1"); } catch (error) { /* ignore */ }
}

function tvTickMeetFirst() {
  if (tvTick.meeting || tvTickGateOn() || !window.memberReady || !window.memberCard || window.memberCard.board === false || tvTickMetSeen()) return;
  tvTick.meeting = true;
  let tries = 0;
  const go = () => {
    if (tvTickGateOn() || tvTickMetSeen()) { tvTick.meeting = false; return; }
    if (!tvTickOn() || !tvTickBox()) {
      if (++tries > 80) { tvTick.meeting = false; return; }
      setTimeout(go, 200);
      return;
    }
    tvTickRelease();
    if (tvTick.at !== "meet") {
      if (tvTick.at !== "menu") {
        const page = tvTickEl(tvTick.at);
        if (page && page.id !== "bird-guide") page.hidden = true;
        tvTick.at = "menu";
      }
      tvTickShow("meet", 1);
    }
    tvTick.last = "meet";
    tvTickMetMark();
    tvTick.meeting = false;
    tvTickTime();
  };
  setTimeout(go, 500);
}

function tvTickGateOn() {
  const gate = document.getElementById("gate");
  return document.body.classList.contains("needs-member") && !!(gate && gate.parentElement && gate.parentElement.id === "desk-glass-in");
}

// Logged-out TV stays on the sign-in form. The slides stay in this file for later.
function tvTickOn() { return tvTickMenuOn(); }

function tvTickLaw() { return window.lawText ? lawText() : ""; }

function tvTickLawPaint(slot) {
  const text = tvTickLaw(), cut = text.indexOf(": ");
  slot.innerHTML = `<div class="tv-how"><p class="tv-lazy-head">Betting in ${esc(cut > 0 ? text.slice(0, cut) : "your state")}</p><p class="tv-how-say">${esc(cut > 0 ? text.slice(cut + 2) : text)}</p></div>`;
}

function tvTickFind() {
  if (tvTickGateOn() || document.body.classList.contains("needs-member")) { tvTickGateGo("join"); return; }
  window.asking = true;
  if (window.goFull) goFull();
  if (window.birdMenu) birdMenu("find");
}

function tvTickFindPaint() {
  TV_TICK_SLOTS.forEach((id) => {
    const slot = document.getElementById(id);
    if (!slot) return;
    slot.querySelectorAll(".tv-tick-find").forEach((node) => node.remove());
    if (slot.querySelector("[data-tick-bet]")) return;
    const host = slot.querySelector(".tv-how, .tv-talk-box, .tv-tick-stack, .tv-lazy");
    if (!host) return;
    const go = document.createElement("button");
    go.type = "button";
    go.className = "tv-tick-find";
    go.setAttribute("data-tick-find", "");
    go.textContent = "Build a bet ›";
    host.append(go);
  });
}

function tvTickEl(id) { return document.getElementById(id === "menu" ? "bird-guide" : `tv-tick-${id}`); }

function tvTickDots() {
  const dots = document.querySelector("#tv-tick .tv-tick-dots");
  if (dots) dots.innerHTML = tvTickPages().map((id) => `<i${id === tvTick.at ? ' class="on"' : ""}></i>`).join("");
}

function tvTickMenuOn() {
  const desk = document.getElementById("desk"), guide = document.getElementById("bird-guide");
  return !!(desk && guide && desk.classList.contains("bird-on") && !guide.hidden && guide.querySelector("#bird-picks button[data-menu]") && !document.body.classList.contains("needs-member"));
}

function tvTickBox() {
  let box = document.getElementById("tv-tick");
  if (box) return box;
  const glass = document.getElementById("desk-glass");
  if (!glass) return null;
  box = document.createElement("div");
  box.id = "tv-tick";
  box.innerHTML = `<div id="tv-tick-meet" hidden><div class="tv-talk"><div class="tv-talk-box"><a class="tv-talk-name" href="/guide" data-tick-help><span class="tv-meet-go" aria-hidden="true"><i></i><i></i></span><span class="tv-talk-name-say">Learn How It Works</span><span class="tv-meet-go" aria-hidden="true"><i></i><i></i></span></a><div class="tv-talk-lines"><p class="tv-talk-line" data-say="Howdy! I&apos;m Parlay the Parrot."></p><p class="tv-talk-line" data-say="I run this desk. Tonight&apos;s picks, Build a bet, live counts while the games are on, and a full record of what hit and what missed."></p><p class="tv-talk-line" data-say="Stick with me and I&apos;ll walk you through better tickets — the price, the chance, and the read — so you get sharper every night."></p><p class="tv-talk-line" data-say="Need me later? Tap my face up top. I&apos;m right there whenever you want help."></p></div><span class="tv-talk-acts" hidden><a class="tv-talk-go" href="/guide" data-tick-help>Show me</a><button type="button" class="tv-talk-go" data-tick-start>Get Started</button></span><span class="tv-talk-next" aria-hidden="true">▼</span></div></div></div><div id="tv-tick-state" hidden></div><div id="tv-tick-askbook" hidden></div><div id="tv-tick-teams" hidden></div><div id="tv-tick-day" hidden></div><div id="tv-tick-pick" hidden></div><div id="tv-tick-news" hidden></div><div id="tv-tick-lazy" hidden></div><div id="tv-tick-way" hidden><div class="tv-how"><p class="tv-lazy-head">Parlay's Way</p><p class="tv-how-say">Cash out when the book pays more than you put in.</p><p class="tv-how-say">$5 in, $8 back — take the $3 and walk. That last leg never has to hit.</p><p class="tv-how-say tv-how-strong">Past the buy-in, take the money.</p></div></div><div id="tv-tick-steady" hidden><div class="tv-how"><p class="tv-lazy-head">$20 a day adds up</p><p class="tv-steady-row"><span><b>$140</b>a week</span><span><b>$600</b>a month</span><span><b>$7,300</b>a year</span></p><p class="tv-how-say">No lottery tickets. Short prices that cash, one night at a time, and a real number at the end of the year.</p><button type="button" class="tv-how-go" data-tick-more>Find today's $20 &#8250;</button></div></div><div id="tv-tick-how" hidden><div class="tv-how"><p class="tv-lazy-head">This site does a lot</p><p class="tv-how-say">Game scripts. Player trends. Swaps for a leg you don't like. Saved bets. Bets you send a friend. Every pick graded by morning.</p><p class="tv-how-say">Two minutes in the guide and you'll know where all of it is.</p><a class="tv-how-go" href="/guide">How It Works</a></div></div><div id="tv-tick-odds" hidden><div class="tv-how"><p class="tv-lazy-head">Where the odds come from</p><p class="tv-how-say">Every price on this site comes from <span class="tv-how-strong">FanDuel</span>. We check it every 10 minutes, so the numbers are tonight's.</p><p class="tv-how-say">Other sportsbooks post prices that are usually close to FanDuel's, but they might not be the same. Check the number in your own app before you place the bet.</p></div></div><div id="tv-tick-book" hidden><div class="tv-how tv-how-alert"><p class="tv-lazy-head">Not a sportsbook</p><p class="tv-how-say tv-how-strong">Stop. We do not place a bet, and we never take your money.</p><p class="tv-how-say">We analyze the bets. You read the pick here. Your own app is where it gets placed.</p></div></div><div id="tv-tick-qr" hidden><div class="tv-how"><p class="tv-lazy-head">Send it to a friend</p><img src="/scene/site-qr.svg?v=1" alt="QR code for parlayoftheday.com"><p class="tv-how-say">Double-click the parrot in the top right any time. Your friend scans this and they're in.</p></div></div><div id="tv-tick-law" hidden></div><div id="tv-tick-risk" hidden><div class="tv-how tv-how-alert"><p class="tv-lazy-head">Your call, your risk</p><p class="tv-how-say">We give advice and analytics. That is the service. You choose the bet and you place it.</p><p class="tv-how-say tv-how-strong">We are not responsible or liable for any bet you make. You proceed at your own risk.</p></div></div><div id="tv-tick-help" hidden><div class="tv-how"><p class="tv-lazy-head">When it stops being fun</p><p class="tv-how-say">Gambling can take a paycheck, a week, and the people around you with it. A loss does not get paid back by the next bet. Chasing it is how a small night turns into a problem.</p><p class="tv-how-say">If you or someone you know has a problem, call the gambling hotline. It's free and confidential, any hour.</p><a class="tv-how-go" href="tel:18004262537">Call 1-800-GAMBLER</a></div></div><div class="tv-tick-nav"><button type="button" class="tv-tick-go" data-step="-1" aria-label="Back">&#8249;</button><p class="tv-tick-dots"></p><button type="button" class="tv-tick-go" data-step="1" aria-label="Next">&#8250;</button></div>`;
  box.hidden = true;
  glass.append(box);
  tvTickFindPaint();
  box.addEventListener("click", (event) => {
    const go = event.target.closest(".tv-tick-go");
    if (go) { event.stopPropagation(); if (tvTick.typed) return; tvTick.hold = false; tvTickStep(Number(go.dataset.step)); return; }
    if (event.target.closest("[data-tick-join]")) { event.stopPropagation(); tvTickGateGo("join"); return; }
    if (event.target.closest("[data-tick-login]")) { event.stopPropagation(); tvTickGateGo("login"); return; }
    if (event.target.closest("[data-tick-more]")) { event.stopPropagation(); if (tvTickGateOn()) { tvTickGateGo("login"); return; } if (window.recPageOpen) recPageOpen(); return; }
    if (event.target.closest("[data-tick-news]")) { event.stopPropagation(); if (window.birdMenu) birdMenu("news"); return; }
    const share = event.target.closest("[data-tick-share]");
    const payload = tvTickPayload();
    if (share && payload && window.sampleShare) {
      event.stopPropagation();
      sampleShare(payload).then((state) => { if (window.sampleShareMark) sampleShareMark(share, state); });
      return;
    }
    const bet = event.target.closest("[data-tick-bet]");
    if (bet && payload) { event.stopPropagation(); tvTickBet(payload, bet); return; }
    if (event.target.closest("[data-tick-find]")) { event.stopPropagation(); tvTickFind(); return; }
    const open = event.target.closest("[data-tick-open]");
    if (open && payload) { event.stopPropagation(); tvTickOpen(payload); return; }
    if (event.target.closest("[data-tick-state]")) { event.stopPropagation(); const code = (document.getElementById("tv-tick-state-pick") || {}).value; if (code && window.saveState) saveState(code); return; }
    if (event.target.closest("[data-tick-book]")) { event.stopPropagation(); const picked = typeof bookChecks === "function" ? bookChecks(document.getElementById("tv-tick-book-pick")) : []; if (picked.length && window.saveBook) saveBook(picked); return; }
    if (event.target.closest("[data-tick-help]")) { event.stopPropagation(); tvTickHelpPoint(); return; }
    if (event.target.closest("[data-tick-start]")) { event.stopPropagation(); tvTick.enter = true; if (window.deskWarmReady) tvTickStartDesk(); else { const start = event.target.closest("[data-tick-start]"); if (start) start.textContent = "One second."; } return; }
    if (event.target.closest("[data-tick-teams]")) { event.stopPropagation(); if (typeof favTeamsOpen === "function") favTeamsOpen(() => {}); return; }
    if (event.target.closest("[data-tick-teams-skip]")) { event.stopPropagation(); if (typeof favTeamsSave === "function") favTeamsSave([]); return; }
  });
  return box;
}

function tvTickOpen(pick) {
  const legs = (Array.isArray(pick.bets) && pick.bets.length ? pick.bets : [pick]).map((bet) => `${bet.label || ""}|${bet.market || ""}`).filter((key) => !key.startsWith("|"));
  const game = pick.open || pick.match || "";
  window.asking = true;
  if (window.goFull) goFull();
  if (window.birdMenu) birdMenu("find");
  let tries = 0, opened = false, parked = false;
  const wait = setInterval(() => {
    if (++tries > 80) { clearInterval(wait); if (!opened) console.log("[tv-ticker] could not open the pick", game); return; }
    const board = document.querySelector("#desk-glass-in .find-board");
    if (!board) return;
    if (!opened) {
      const hit = [...board.querySelectorAll(".find-games button")].find((node) => game && node.textContent.startsWith(game));
      if (!hit) return;
      opened = true;
      hit.click();
    }
    const match = board.querySelector(".find-teams .find-match");
    if (!match) return;
    if (!parked) {
      parked = true;
      match.style.scrollMarginTop = "5.5rem";
      if (typeof gameScrollTo === "function") gameScrollTo(match); else match.scrollIntoView({ block: "start" });
    }
    const box = match.querySelector(":scope > .find-bets");
    if (!box) return;
    clearInterval(wait);
    if (typeof scriptRecJump === "function") scriptRecJump(match, (info) => legs.some((leg) => String(info.legs || "").split("||").includes(leg)));
    else { box.open = true; box.style.scrollMarginTop = "5.5rem"; if (typeof gameScrollTo === "function") gameScrollTo(box); }
  }, 150);
}

function tvTickIsGuest() {
  // Signed-in members with board access never get the gate CTAs, even if the
  // sample cards loaded while body still had needs-member.
  if (document.getElementById("member-profile") && !document.body.classList.contains("needs-member")) return false;
  return document.body.classList.contains("needs-member") || tvTickGateOn();
}

function tvTickPaintCards(force) {
  if (tvTickMember()) {
    if (tvTick.parlay && tvTick.parlay.metal !== "golden") tvTick.parlay = null;
    if (tvTick.pick && !tvTick.pick.ticket) tvTick.pick = null;
  }
  const day = document.getElementById("tv-tick-day");
  const slot = document.getElementById("tv-tick-pick");
  if (!day && !slot) return;
  if (!tvTick.parlay && !tvTick.pick) {
    if (day) day.innerHTML = "";
    if (slot) slot.innerHTML = "";
    tvTick.cardsOn = false;
    if (tvTick.at === "day" || tvTick.at === "pick" || tvTick.at === "lazy" || tvTick.at === "way") tvTickShow("menu", -1);
    else tvTickDots();
    return;
  }
  const guest = tvTickIsGuest();
  const stale = !guest && !!(document.querySelector("#tv-tick-day [data-tick-join], #tv-tick-pick [data-tick-join]"));
  if (!force && !stale && tvTick.guest === guest && tvTick.cardsOn) return;
  tvTick.guest = guest;
  tvTick.cardsOn = true;
  if (day) day.innerHTML = tvTick.parlay ? tvTickCardHtml(tvTick.parlay, guest) : "";
  if (slot) slot.innerHTML = tvTick.pick ? tvTickCardHtml(tvTick.pick, guest) : "";
  tvTickFindPaint();
  tvTickDots();
}

function tvTickMetalRow() {
  if (typeof recParlayBuild !== "function") return null;
  let built = null;
  try { built = recParlayBuild({ people: [] }); } catch (error) { return null; }
  const rows = (built && built.rows) || [];
  return rows.find((row) => row.place === "golden") || null;
}

function tvTickFromMetal(row) {
  const names = { golden: "Golden parlay", silver: "Silver parlay", bronze: "Bronze parlay" };
  const games = [...new Set(row.legs.map((leg) => String((leg.pick && leg.pick.match) || "")).filter(Boolean))];
  const kicks = row.legs.map((leg) => Date.parse((leg.pick && leg.pick.kickoff) || "")).filter(Number.isFinite).sort((a, b) => a - b);
  const gap = Number(row.gap);
  const need = row.need == null ? "" : `${(row.need * 100).toFixed(1)}%`;
  const ours = row.ours == null ? "" : `${(row.ours * 100).toFixed(1)}%`;
  const how = Number.isFinite(gap) && need && ours
    ? `We have it at ${ours}, ${Math.abs(gap).toFixed(1)} points ${gap > 0 ? "over" : "short of"} the ${need} this price has to hit.`
    : (row.read || "");
  return {
    metal: row.place,
    metalName: names[row.place] || "Parlay",
    match: games.length === 1 ? games[0] : (typeof gameShortList === "function" ? gameShortList(games.map((match) => ({ match }))) : games.join(", ")),
    open: games[0] || "",
    kickoff: kicks.length ? new Date(kicks[0]).toISOString() : "",
    odds: row.price,
    how,
    bets: row.legs.map((leg) => ({
      label: leg.pick.label,
      show: typeof homeRecTitle === "function" ? homeRecTitle(leg.pick) : (leg.pick.label || ""),
      who: leg.pick.who || "",
      text: leg.pick.text || "",
      odds: leg.pick.odds,
      market: leg.pick.market || "",
      match: leg.pick.match || "",
    })),
  };
}

function tvTickMetalWatch() {
  if (tvTick.metalWatch) return;
  tvTick.metalWatch = true;
  let tries = 0;
  let stratsReady = false;
  const step = async () => {
    if (++tries > 40) return;
    if (!(typeof homeRecs !== "undefined" && homeRecs && (homeRecs.picks || []).length) && typeof homeRecsLoad === "function") { try { homeRecsLoad(); } catch (error) {} }
    if (!stratsReady && typeof gameStackData === "function" && typeof recParlayStrategies === "function") {
      try {
        const data = await gameStackData();
        if (data && data.found) recParlayStrats = recParlayStrategies(data);
      } catch (error) { /* the player parlays still count */ }
      stratsReady = true;
    }
    const picks = typeof homeRecs !== "undefined" && homeRecs && Array.isArray(homeRecs.picks) ? homeRecs.picks : [];
    const ready = picks.length && !homeRecs.loading;
    const row = ready && tvTickMember() ? tvTickMetalRow() : null;
    let changed = false;
    if (row) {
      const card = tvTickFromMetal(row);
      const key = card && `${card.metal}|${card.bets.map((bet) => bet.label).join("~")}`;
      if (card && key && tvTick.metalKey !== key && Number.isFinite(Number(card.odds))) {
        tvTick.metalKey = key;
        tvTick.parlay = card;
        changed = true;
      }
    } else if (ready && stratsReady && tvTickMember() && tvTick.parlay) {
      tvTick.parlay = null;
      tvTick.metalKey = "";
      changed = true;
    }
    const ticket = ready && tvTickMember() ? tvTickTicketPick() : null;
    if (ticket) {
      const card = tvTickFromTicket(ticket);
      const key = `${card.ticket}|${card.label}|${card.match}`;
      if (key && tvTick.ticketKey !== key && Number.isFinite(Number(card.odds))) {
        tvTick.ticketKey = key;
        tvTick.pick = card;
        changed = true;
      }
    } else if (ready && tvTickMember() && tvTick.pick) {
      tvTick.pick = null;
      tvTick.ticketKey = "";
      changed = true;
    }
    if (changed) { tvTick.cardsOn = false; tvTickPaintCards(true); }
    if (ready && stratsReady) return;
    setTimeout(step, 600);
  };
  step();
}

function tvTickTicketPick() {
  if (typeof homeRecs === "undefined" || !homeRecs) return null;
  const now = Date.now();
  return [homeRecs.golden, homeRecs.silver, homeRecs.bronze].find((pick) => pick && Number.isFinite(Number(pick.odds)) && (!pick.kickoff || Date.parse(pick.kickoff) > now)) || null;
}

function tvTickFromTicket(pick) {
  const place = pick.golden ? "golden" : pick.silver ? "silver" : "bronze";
  const names = { golden: "Golden Ticket", silver: "Silver Ticket", bronze: "Bronze Ticket" };
  return {
    ticket: place,
    ticketName: names[place] || "Ticket",
    label: typeof homeRecTitle === "function" ? homeRecTitle(pick) : (pick.label || ""),
    match: pick.match || "",
    kickoff: pick.kickoff || "",
    odds: pick.odds,
    how: pick.how || pick.text || "",
    who: pick.who || "",
    market: pick.market || "",
  };
}

function tvTickNewsPaint() {
  const slot = document.getElementById("tv-tick-news");
  if (!slot) return;
  const items = tvTickNews().slice(0, 3);
  if (!items.length) { slot.innerHTML = ""; return; }
  const lines = items.map((item) => `<p class="tv-how-say">${esc(typeof newsSay === "function" ? newsSay(item) : (item.title || ""))}</p>`).join("");
  slot.innerHTML = `<div class="tv-how"><p class="tv-lazy-head">Breaking</p>${lines}<button type="button" class="tv-how-go" data-tick-news>The News &#8250;</button></div>`;
}

function tvTickNewsWatch() {
  if (tvTick.newsWatch || typeof newsLoad !== "function") return;
  tvTick.newsWatch = true;
  const pull = () => newsLoad(true).then(() => {
    const had = tvTick.newsOn;
    tvTick.newsOn = tvTickNews().length > 0;
    tvTickNewsPaint();
    tvTickDots();
    if (had && !tvTick.newsOn && tvTick.at === "news") tvTickShow("menu", -1);
  }).catch(() => {});
  pull();
  tvTick.newsTimer = setInterval(pull, 60000);
}

async function tvTickLoad() {
  if (tvTick.loading) return;
  if (tvTickMember()) { tvTickMetalWatch(); tvTickNewsWatch(); tvTickPaintCards(true); return; }
  if (tvTick.pick || tvTick.parlay) { tvTickPaintCards(); tvTickMetalWatch(); return; }
  tvTick.loading = true;
  try {
    const res = await fetch("/api/sample", { cache: "no-store" });
    const data = res.ok ? await res.json() : null;
    const parlay = data && data.parlay, single = data && data.pick;
    tvTick.parlay = parlay && Array.isArray(parlay.bets) && parlay.bets.length && Number.isFinite(Number(parlay.odds)) ? parlay : null;
    tvTick.pick = single && Number.isFinite(Number(single.odds)) ? single : null;
    if (!tvTick.parlay && !tvTick.pick) { tvTickMetalWatch(); return; }
    tvTick.cardsOn = false;
    tvTickPaintCards(true);
    tvTickMetalWatch();
  } catch (error) { console.log("[tv-ticker] could not load tonight's pick", error); } finally { tvTick.loading = false; }
}

function tvTickTalkStop() {
  if (tvTick.talkTimer) clearInterval(tvTick.talkTimer);
  tvTick.talkTimer = 0;
  tvTick.talking = false;
}

function tvTickMeetClear() {
  clearTimeout(tvTick.meetTimer);
  tvTick.meetTimer = 0;
}

function tvTickMeetHold() {
  tvTickMeetClear();
  tvTick.hold = true;
}

function tvTickMeetRead() {
  tvTickMeetClear();
  tvTick.hold = true;
  tvTick.meetTimer = setTimeout(() => {
    if (tvTick.at !== "meet" || tvTickFormOn()) return;
    tvTick.hold = false;
    tvTickTime();
  }, 18000);
}

function tvTickHelpPoint() {
  location.href = "/guide";
}

function tvTickStartDesk() {
  tvTickMeetClear();
  tvTickTalkStop();
  tvTick.hold = false;
  if (tvTick.at !== "menu") tvTickShow("menu", -1);
  tvTickTime();
}

function tvTickTalkDone(box) {
  const tip = box && box.querySelector(".tv-talk-next");
  const acts = box && box.querySelector(".tv-talk-acts");
  box.classList.add("tv-talk-done");
  if (tip) tip.classList.add("on");
  if (acts) acts.hidden = false;
  tvTickMeetRead();
  if (window.deskWarmReady || tvTick.enter) tvTickStartDesk();
  else {
    const start = box && box.querySelector("[data-tick-start]");
    if (start) start.textContent = "One second.";
  }
}

function tvTickWarmGo() {
  if (!window.deskWarmReady || tvTick.at !== "meet") return;
  const done = document.querySelector("#tv-tick-meet .tv-talk.tv-talk-done");
  if (!done && !tvTick.enter) return;
  tvTick.enter = false;
  tvTickStartDesk();
}

function tvTickTalk(slot) {
  const box = slot && slot.querySelector(".tv-talk");
  if (!box) return;
  const lines = [...box.querySelectorAll(".tv-talk-line")];
  const tip = box.querySelector(".tv-talk-next");
  const acts = box.querySelector(".tv-talk-acts");
  tvTickTalkStop();
  tvTickMeetHold();
  lines.forEach((line) => { line.textContent = ""; line.classList.remove("on", "done"); });
  if (tip) tip.classList.remove("on");
  if (acts) acts.hidden = true;
  box.classList.remove("tv-talk-done");
  let at = 0, i = 0;
  const say = () => {
    if (at >= lines.length) {
      tvTickTalkStop();
      tvTickTalkDone(box);
      return;
    }
    const line = lines[at];
    const full = String(line.dataset.say || "");
    line.classList.add("on");
    if (i <= full.length) {
      line.textContent = full.slice(0, i);
      i += 1;
      return;
    }
    line.classList.add("done");
    at += 1;
    i = 0;
  };
  tvTick.talking = true;
  tvTick.talkTimer = setInterval(say, 28);
  say();
  box.onclick = (event) => {
    if (event.target.closest("[data-tick-help], [data-tick-start]")) return;
    if (!tvTick.talking) return;
    tvTickTalkStop();
    lines.forEach((line) => {
      line.textContent = String(line.dataset.say || "");
      line.classList.add("on", "done");
    });
    tvTickTalkDone(box);
  };
}

function tvTickAskPaint(slot, id) {
  if (!slot || slot.dataset.ready === id) return;
  slot.dataset.ready = id;
  if (id === "state") {
    slot.innerHTML = `<div class="tv-how"><p class="tv-lazy-head">Which state are you in?</p><p class="tv-how-say">We need it so the site only shows bets you are allowed to place there.</p><select id="tv-tick-state-pick"></select><button type="button" class="tv-how-go" data-tick-state>That's my state</button></div>`;
    if (window.fillStateSelect) fillStateSelect(slot.querySelector("select"));
  } else if (id === "askbook") {
    const place = window.stateName ? stateName() : "your state";
    slot.innerHTML = `<div class="tv-how"><p class="tv-lazy-head">Which sportsbooks?</p><p class="tv-how-say">Which sportsbooks are you using in ${esc(place)}? The prices on this desk are FanDuel's.</p><div id="tv-tick-book-pick" class="book-picks"></div><button type="button" class="tv-how-go" data-tick-book>Those are my sportsbooks</button></div>`;
    if (window.fillBookChecks) fillBookChecks(document.getElementById("tv-tick-book-pick"));
  } else if (id === "teams") {
    slot.innerHTML = `<div class="tv-how"><p class="tv-lazy-head">Who do you root for?</p><p class="tv-how-say">Pick your teams and I'll keep their picks ready.</p><button type="button" class="tv-how-go" data-tick-teams>Pick my teams</button><button type="button" class="tv-how-skip" data-tick-teams-skip>Skip</button></div>`;
  }
}

function tvTickHideOthers(keep) {
  const keepSet = new Set((Array.isArray(keep) ? keep : [keep]).filter(Boolean));
  TV_TICK_SLOTS.forEach((id) => {
    const slot = document.getElementById(id);
    if (!slot || keepSet.has(slot)) return;
    slot.getAnimations().forEach((anim) => anim.cancel());
    slot.hidden = true;
    slot.style.transform = "";
  });
}

function tvTickMenuOpen() {
  const desk = document.getElementById("desk"), guide = document.getElementById("bird-guide");
  if (!desk || !guide || document.body.classList.contains("needs-member")) return;
  // Clear every ticker slide so Build A Bet / The Games on bird-guide are visible again.
  tvTickHideOthers([]);
  guide.getAnimations().forEach((anim) => anim.cancel());
  guide.style.transform = "";
  // Guide above glass content; #tv-tick stays above the guide (CSS) so .tv-tick-nav
  // still paints. pointer-events:none on #tv-tick lets the menu buttons click through.
  guide.style.zIndex = "8";
  desk.classList.add("bird-on");
  guide.hidden = false;
  const box = document.getElementById("tv-tick");
  if (box && !tvTick.hold) {
    box.classList.remove("tv-tick-quiet");
    box.hidden = false;
  }
  if (!guide.querySelector("#bird-picks button[data-menu]") && typeof birdGreet === "function") birdGreet();
}

function tvTickMenuLeave() {
  const guide = document.getElementById("bird-guide");
  if (!guide) return;
  guide.getAnimations().forEach((anim) => anim.cancel());
  guide.style.transform = "";
  guide.style.zIndex = "";
}

function tvTickShow(next, dir) {
  // Logged-out TV has no parrot menu. Going to "menu" used to blank every slide
  // and leave a clear pane over the gate sample cards — keep sliding instead.
  if (tvTickGateOn() && next === "menu") {
    const pages = tvTickPages().filter((id) => id !== "menu");
    const at = pages.indexOf(tvTick.at);
    const go = pages[(at + (dir > 0 ? 1 : pages.length - 1)) % Math.max(pages.length, 1)] || pages[0];
    if (!go || go === tvTick.at) return;
    return tvTickShow(go, dir);
  }
  const inEl = tvTickEl(next), outEl = tvTickEl(tvTick.at);
  if (!inEl || !outEl || next === tvTick.at) return;
  const ms = 600, ease = "cubic-bezier(0.45, 0, 0.2, 1)";
  if (tvTick.at === "meet" && next !== "meet") {
    tvTickMeetClear();
    if (!tvTickFormOn()) tvTick.hold = false;
  }
  if (next === "lazy" && window.tvLazyPaint) tvLazyPaint();
  if (next === "law") tvTickLawPaint(inEl);
  if (next === "state" || next === "askbook" || next === "teams") tvTickAskPaint(inEl, next);
  if (next === "day" || next === "pick") tvTickPaintCards(true);
  if (next === "news") tvTickNewsPaint();
  if (next === "meet") tvTickTalk(inEl);
  // Guest TV sits over the gate. Never leave two slides open or a clear pane,
  // or the membership sample cards show through the carousel.
  if (tvTickGateOn()) {
    tvTickHideOthers([inEl]);
    if (next !== "menu") { inEl.hidden = false; inEl.style.transform = ""; }
    tvTick.at = next;
    if (next !== "menu") tvTick.last = next;
    if (next === "meet") tvTickMetMark();
    tvTickDots();
    tvTickFindPaint();
    return;
  }
  if (next === "menu") {
    tvTickMenuOpen();
    tvTick.at = "menu";
    tvTickDots();
    tvTickFindPaint();
    return;
  }
  const fromMenu = tvTick.at === "menu";
  if (fromMenu) tvTickMenuLeave();
  // Never slide bird-guide itself — that left it translated off-screen when
  // the carousel came back to the menu. Keep the outgoing tick pane visible
  // so it can slide away; from menu there is no outgoing tick pane.
  tvTickHideOthers(fromMenu || outEl.id === "bird-guide" ? [inEl] : [inEl, outEl]);
  inEl.hidden = false;
  inEl.style.transform = "";
  inEl.animate([{ transform: `translateX(${dir * 100}%)` }, { transform: "none" }], { duration: ms, easing: ease });
  if (!fromMenu && outEl.id !== "bird-guide") {
    outEl.animate([{ transform: "none" }, { transform: `translateX(${-dir * 100}%)` }], { duration: ms, easing: ease }).finished.then(() => {
      if (outEl === tvTickEl(tvTick.at)) return;
      outEl.getAnimations().forEach((anim) => anim.cancel());
      outEl.hidden = true;
      outEl.style.transform = "";
    }).catch(() => {});
  }
  tvTick.at = next;
  tvTick.last = next;
  if (next === "meet") tvTickMetMark();
  tvTickDots();
  tvTickFindPaint();
}

function tvTickAuto(dir = 1) {
  if (tvTick.typed) return;
  const pages = tvTickPages().filter((id) => id !== "menu");
  if (!pages.length) return;
  if (tvTick.at !== "menu" && !tvTickGateOn()) {
    const from = pages.indexOf(tvTick.at);
    tvTickShow("menu", dir);
    if (dir < 0) tvTick.last = pages[(from - 1 + pages.length) % pages.length];
    return;
  }
  if (tvTickGateOn() && tvTick.at !== "menu") {
    const at = pages.indexOf(tvTick.at);
    tvTickShow(dir > 0 ? pages[(at + 1) % pages.length] : pages[(at - 1 + pages.length) % pages.length], dir);
    return;
  }
  const at = pages.indexOf(tvTick.last);
  tvTickShow(dir > 0 ? pages[(at + 1) % pages.length] : pages[at < 0 ? pages.length - 1 : at], dir);
}

function tvTickStep(dir) {
  // Same path as the timer: the three-button menu between every content slide.
  if (tvTick.typed) return;
  tvTickAuto(dir);
  tvTickTime();
}

function tvTickTime() {
  clearInterval(tvTick.timer);
  const ms = tvTick.at === "meet" ? 28000 : 12000;
  tvTick.timer = setInterval(() => { if (tvTickOn() && !tvTick.hold && !tvTick.talking && document.visibilityState === "visible") tvTickAuto(); }, ms);
}

function tvTickWatch() {
  const box = tvTickBox();
  if (!box) return;
  const on = tvTickOn();
  if (on) tvTickLoad();
  // Always heal stale guest CTAs once the member profile is up, even between slides.
  tvTickPaintCards();
  if (on && tvTickFormOn()) { if (!tvTick.hold) tvTickStay(); }
  else if (on && tvTick.hold) tvTickRelease();
  // Menu slide can lose bird-on / the Build A Bet buttons after other tick pages.
  // Only heal while the ticker pane is up — not after Build A Bet / My Bets left
  // for the full TV (find board, strategy board, etc.).
  if (!tvTickGateOn() && tvTick.at === "menu" && !tvTickMenuOn() && !box.hidden) {
    const desk = document.getElementById("desk");
    const leftMenu = desk && desk.classList.contains("tv-full") && !desk.classList.contains("bird-on");
    const board = document.querySelector("#desk-glass-in .find-board, #desk-glass-in .rec-board");
    if (!leftMenu && !board) tvTickMenuOpen();
  }
  const pages = tvTickPages().join(",");
  if (pages !== tvTick.pages) {
    const prev = tvTick.pages;
    tvTick.pages = pages;
    if (prev && tvTick.at !== "menu" && !tvTickPages().includes(tvTick.at)) {
      if (tvTickGateOn()) {
        const first = tvTickPages()[0] || "meet";
        const out = tvTickEl(tvTick.at), inn = tvTickEl(first);
        if (out) out.hidden = true;
        if (inn) {
          inn.hidden = false;
          tvTick.at = first;
          tvTick.last = first;
          if (first === "meet") tvTickTalk(inn);
        }
        tvTickDots();
        tvTickFindPaint();
      } else tvTickShow("menu", -1);
    } else tvTickDots();
  }
  if (on && tvTickFormOn()) box.hidden = true;
  else if (on && box.hidden) {
    box.hidden = false;
    if (!tvTick.hold) box.classList.remove("tv-tick-quiet");
    if (tvTickGateOn() && tvTick.at === "menu") {
      const first = tvTickPages()[0] || "meet";
      const el = tvTickEl(first);
      if (el) {
        el.hidden = false;
        tvTick.at = first;
        tvTick.last = first;
        if (first === "meet") tvTickTalk(el);
      }
    }
    tvTickDots();
    tvTickFindPaint();
    tvTickTime();
  }
  if (!on && !box.hidden) {
    box.hidden = true; clearInterval(tvTick.timer);
    TV_TICK_SLOTS.forEach((id) => { const slot = document.getElementById(id); if (slot) slot.hidden = true; });
    tvTickTalkStop();
    tvTickMeetClear();
    tvTick.at = "menu"; tvTick.hold = false; tvTick.typed = false;
    box.classList.remove("tv-tick-quiet");
    tvTickDots();
  }
}

function tvTickGateGo(mode) {
  tvTickStay();
  if (window.goFull) goFull();
  if (window.showGateMode) showGateMode(mode);
}

function tvTickRest() {
  TV_TICK_SLOTS.forEach((id) => { const slot = document.getElementById(id); if (slot) slot.hidden = true; });
  tvTickTalkStop();
  tvTickMeetClear();
  tvTick.at = "menu";
  tvTickDots();
}

function tvTickFormOn() {
  if (!tvTickGateOn()) return false;
  if (typeof gateFormOpen === "function") return gateFormOpen();
  const login = document.getElementById("login-form"), join = document.getElementById("member-form");
  return (login && !login.hidden) || (join && !join.hidden);
}

function tvTickRelease() {
  tvTick.hold = false;
  tvTick.typed = false;
  const box = document.getElementById("tv-tick");
  if (box) { box.classList.remove("tv-tick-quiet"); if (tvTickOn() && !tvTickFormOn()) box.hidden = false; }
  if (tvTickOn() && !tvTickFormOn()) tvTickTime();
}

function tvTickStay() {
  tvTick.typed = true;
  tvTick.hold = true;
  document.querySelectorAll("#tv-tick [id^='tv-tick-']").forEach((slot) => slot.getAnimations().forEach((anim) => anim.cancel()));
  tvTickRest();
  const box = document.getElementById("tv-tick");
  if (box) { box.classList.add("tv-tick-quiet"); box.hidden = true; }
}

window.tvTickRest = tvTickRest;
window.tvTickStay = tvTickStay;
window.tvTickRelease = tvTickRelease;
window.tvTickMeetFirst = tvTickMeetFirst;
window.tvTickWarmGo = tvTickWarmGo;
window.tvTickPaintCards = tvTickPaintCards;

document.addEventListener("input", (event) => {
  const field = event.target.closest && event.target.closest("#login-form input, #member-form input, #member-form select, #forgot-form input, #reset-form input");
  if (!field || !String(field.value || "").length || !tvTickGateOn() || tvTick.hold) return;
  tvTickStay();
});

setInterval(tvTickWatch, 500);
