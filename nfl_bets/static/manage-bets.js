/** Manage My Bets: every saved ticket, lock-as-placed, stake and line edits. */

let manageFilter = "all";
let manageEditId = "";

function manageEditSet(id) {
  manageEditId = id || "";
  window.manageEditing = manageEditId;
}
const MANAGE_ZOOM_MAX = 5;
function manageZoomStart() {
  return 0;
}
let manageZoom = manageZoomStart();
let manageZoomDrag = false;
const manageCardZoom = new Map();

function manageZoomApply(next, opts) {
  const quiet = !!(opts && opts.quiet);
  manageZoom = Math.max(0, Math.min(MANAGE_ZOOM_MAX, Math.round(Number(next) || 0)));
  const mark = (board) => { if (board) board.dataset.manageZoom = String(manageZoom); };
  document.querySelectorAll(".manage-board").forEach(mark);
  if (opts && opts.board) mark(opts.board);
  if (!(opts && opts.filling)) manageCardZoom.clear();
  document.querySelectorAll(".manage-card").forEach((card) => {
    card.dataset.manageZoom = String(manageZoom);
    const box = card.querySelector(".manage-card-range");
    if (box) {
      box.value = String(manageZoom);
      box.setAttribute("aria-valuenow", String(manageZoom));
    }
  });
  if (!quiet && !manageZoomDrag) {
    document.querySelectorAll("input.manage-zoom-range").forEach((box) => {
      box.value = String(manageZoom);
      box.setAttribute("aria-valuenow", String(manageZoom));
    });
  }
  try { localStorage.setItem("manageZoom", String(manageZoom)); } catch (error) {}
  if (!(opts && opts.filling)) { manageZoomExtras(); manageZoomPrices(); }
}

function manageZoomPrice(card) {
  if (!card || typeof manageOddsChart !== "function") return;
  const on = Number(card.dataset.manageZoom) >= MANAGE_ZOOM_MAX;
  if (!on) {
    card.querySelectorAll(".manage-price-chart[data-zoom='1']").forEach((node) => node.remove());
    return;
  }
  const host = card.querySelector(":scope > .manage-legs");
  const row = (typeof saveList === "function" ? saveList() : []).find((item) => String(item.id) === String(card.dataset.id));
  const legs = (row && row.legs) || [];
  const lines = card.classList.contains("parlay") ? [...card.querySelectorAll(":scope > .manage-legs > .find-chose")] : [];
  if (lines.length > 1 && lines.length === legs.length) {
    lines.forEach((line, i) => { if (!line.querySelector(":scope > .manage-price-chart")) manageOddsChart(line, [legs[i]], true); });
    return;
  }
  if (!host || !legs.length || host.querySelector(":scope > .manage-price-chart")) return;
  manageOddsChart(host, legs, true);
}

function manageZoomPrices() {
  document.querySelectorAll(".manage-card").forEach(manageZoomPrice);
}

function manageCardLevel(id) {
  return manageCardZoom.has(id) ? manageCardZoom.get(id) : manageZoom;
}

function manageZoomBar(card) {
  const bar = document.createElement("label");
  bar.className = card ? "manage-zoom manage-card-zoom" : "manage-zoom";
  const level = () => card ? manageCardLevel(card.dataset.id) : manageZoom;
  const less = document.createElement("span");
  less.textContent = "Less";
  const more = document.createElement("span");
  more.textContent = "More";
  const input = document.createElement("input");
  input.type = "range";
  input.className = card ? "manage-card-range" : "manage-zoom-range";
  input.min = "0";
  input.max = String(MANAGE_ZOOM_MAX);
  input.step = "any";
  input.value = String(level());
  input.setAttribute("aria-valuemin", "0");
  input.setAttribute("aria-valuemax", String(MANAGE_ZOOM_MAX));
  input.setAttribute("aria-valuenow", String(level()));
  input.setAttribute("aria-label", card ? "Show more or less on this bet" : "Show more or less on each bet");
  const end = () => {
    manageZoomDrag = false;
    const snapped = Math.max(0, Math.min(MANAGE_ZOOM_MAX, Math.round(Number(input.value) || 0)));
    input.value = String(snapped);
    input.setAttribute("aria-valuenow", String(snapped));
    if (!card) {
      window.manageEditLevel = null;
      manageZoomApply(snapped);
    } else {
      if (window.manageEditLevel && window.manageEditLevel.id === card.dataset.id) window.manageEditLevel = null;
      manageCardZoom.set(card.dataset.id, snapped);
      card.dataset.manageZoom = String(snapped);
      manageZoomPrice(card);
    }
  };
  bar.addEventListener("pointerdown", (event) => event.stopPropagation());
  input.addEventListener("pointerdown", (event) => {
    manageZoomDrag = true;
    event.stopPropagation();
    try { input.setPointerCapture(event.pointerId); } catch (error) {}
  });
  input.addEventListener("pointerup", end);
  input.addEventListener("pointercancel", end);
  input.addEventListener("lostpointercapture", end);
  input.addEventListener("input", () => {
    manageZoomDrag = true;
    const next = Math.max(0, Math.min(MANAGE_ZOOM_MAX, Math.round(Number(input.value) || 0)));
    input.setAttribute("aria-valuenow", String(next));
    if (!card) manageZoomApply(next, { quiet: true });
    else {
      manageCardZoom.set(card.dataset.id, next);
      card.dataset.manageZoom = String(next);
      manageZoomPrice(card);
    }
  });
  input.addEventListener("change", end);
  if (card) bar.append(input);
  else bar.append(less, input, more);
  if (typeof rowSlide === "function") rowSlide(input);
  return bar;
}

function manageCash(stake, legs) {
  const dec = (legs || []).reduce((p, leg) => p * (1 + (typeof findRank === "function" ? findRank(leg.odds) : 0)), 1);
  if (!(dec > 1) || !(stake > 0)) return 0;
  return Math.round(stake * (dec - 1) * 100) / 100;
}

function manageOddsSaid(row) {
  if (row.locked && row.lockedOdds) return row.lockedOdds;
  if (row.slipOdds) return row.slipOdds;
  return typeof savePrice === "function" ? savePrice(row.legs || []) : "";
}

function manageMoney(n) {
  return typeof saveMoneySaid === "function" ? saveMoneySaid(n) : String(Math.round((Number(n) || 0) * 100) / 100);
}

function manageStakePay(row, stake, cash) {
  return `<button type="button" class="manage-stake" data-id="${esc(row.id)}">$${esc(manageMoney(stake))}</button> profits ${esc(cash)}`;
}

function manageStakeApply(id, amount, menu) {
  const stake = Number.isFinite(amount) && amount > 0 ? Math.round(Math.min(amount, 100000) * 100) / 100 : 5;
  if (typeof savePatch === "function") savePatch(id, { stake, stakeTyped: true });
  if (id === window.parlayOpenId && typeof parlayStakeSet === "function") parlayStakeSet(stake, true);
  if (menu) menu.remove();
  manageRefresh();
  if (typeof paintParlay === "function") paintParlay();
}

function manageStakeMenu(button) {
  const open = document.querySelector(".manage-stake-menu");
  if (open) open.remove();
  if (open && open.dataset.for === button.dataset.id) return;
  const menu = document.createElement("div");
  menu.className = "manage-stake-menu";
  menu.dataset.for = button.dataset.id;
  menu.addEventListener("click", (event) => event.stopPropagation());
  const now = button.textContent.replace(/[^0-9.]/g, "");
  [1, 2, 5, 10, 20, 25, 50, 100].forEach((amount) => {
    const pick = document.createElement("button");
    pick.type = "button";
    pick.textContent = `$${amount}`;
    if (now === String(amount)) pick.className = "on";
    pick.addEventListener("click", () => manageStakeApply(button.dataset.id, amount, menu));
    menu.append(pick);
  });
  const custom = document.createElement("input");
  custom.type = "number";
  custom.min = "1";
  custom.step = "1";
  custom.placeholder = "Other";
  custom.setAttribute("aria-label", "Other amount");
  custom.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    manageStakeApply(button.dataset.id, Number(custom.value), menu);
  });
  menu.append(custom);
  const pay = button.closest("i.pay") || button.parentElement;
  pay.append(menu);
  const close = (event) => {
    if (menu.contains(event.target) || event.target === button) return;
    menu.remove();
    document.removeEventListener("click", close, true);
  };
  setTimeout(() => document.addEventListener("click", close, true), 0);
}

function manageKick(row) {
  const kicks = (row.legs || []).map((leg) => leg.kickoff).filter(Boolean).sort();
  if (!kicks.length) return "";
  return typeof window.when === "function" ? `${window.when(kicks[0])} ET` : kicks[0];
}

function manageNextLine(rows) {
  const line = document.createElement("p");
  line.className = "manage-next";
  const settled = (typeof bankBook !== "undefined" && bankBook.settled) || {};
  const now = Date.now();
  let best = null;
  (rows || []).forEach((row) => {
    if (!row || settled[row.id]) return;
    (row.legs || []).forEach((leg) => {
      const at = Date.parse(leg.kickoff || "");
      if (!(at > now)) return;
      const game = typeof gameShort === "function" && leg.match ? gameShort(leg.match) : "";
      if (!game) return;
      if (!best || at < best.at) best = { at, kick: leg.kickoff, games: new Set([game]) };
      else if (at === best.at) best.games.add(game);
    });
  });
  if (!best) { line.hidden = true; return line; }
  const games = document.createElement("b");
  games.textContent = [...best.games].join(" · ");
  line.append(games);
  const until = document.createElement("span");
  until.className = "find-until";
  until.dataset.kick = best.kick;
  if (typeof gameUntilPaint === "function") gameUntilPaint(until);
  line.append(until);
  const when = typeof window.when === "function" ? window.when(best.kick) : "";
  if (when) line.title = `${when} ET`;
  return line;
}

function manageBankFold(line) {
  const span = typeof manageWhen === "string" && manageWhen === "week" ? "week" : "today";
  const label = span === "week" ? "This week" : "Today";
  const roll = typeof manageBankRoll === "function" ? manageBankRoll(span) : 0;
  const money = typeof bankMoney === "function" ? bankMoney(roll) : String(Math.round(Number(roll) || 0));
  const fold = document.createElement("details");
  fold.className = "manage-filter-fold manage-bank-fold";
  if (window.manageBankOpen) fold.open = true;
  fold.addEventListener("toggle", () => { window.manageBankOpen = fold.open; });
  const summary = document.createElement("summary");
  summary.textContent = `${label} $${money}`;
  fold.append(summary, line);
  return fold;
}

function manageWhoOpen(name) {
  const person = typeof legSeekPerson === "function" ? legSeekPerson(name) : null;
  if (!person || typeof openPlayerPop !== "function") return false;
  const board = document.querySelector(".find-board");
  const list = board && board.querySelector(".find-list");
  return !!openPlayerPop(person, list);
}

function manageWhoPop(name) {
  if (manageWhoOpen(name)) return;
  const board = document.querySelector(".find-board");
  if (!board || (board.people || []).length) return;
  let tries = 0;
  const wait = setInterval(() => {
    if (manageWhoOpen(name) || (board.people || []).length || ++tries > 40 || !board.isConnected) clearInterval(wait);
  }, 150);
}

function manageGames(row) {
  return typeof gameShortList === "function" ? gameShortList(row.legs || []) : [...new Set((row.legs || []).map((leg) => leg.match).filter(Boolean))].join(" · ");
}

function manageTitle(row) {
  return typeof saveChipSaid === "function" ? saveChipSaid(row) : `${(row.legs || []).length}-leg`;
}

function manageParseOdds(text) {
  const raw = String(text || "").trim().replace(/^\+/, "");
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

function manageRefresh() {
  document.querySelectorAll(".find-saved .manage-pick").forEach((host) => manageFill(host));
  if (typeof manageTurnMount === "function") manageTurnMount();
}

function manageAmerican(odds) {
  const n = Number(odds);
  if (!Number.isFinite(n) || !n) return "";
  return n > 0 ? `+${n}` : String(n);
}

function manageName(text) {
  const raw = String(text || "").trim();
  if (!raw || raw !== raw.toUpperCase() || !/[A-Z]/.test(raw)) return raw;
  return raw.toLowerCase().replace(/(^|[\s'’-])([a-z])/g, (_, lead, letter) => lead + letter.toUpperCase());
}

function manageOddsMove(leg) {
  const locked = Number(leg && leg.lockedOdds), live = Number(leg && leg.nowOdds);
  const now = locked && live ? live : Number(leg && leg.odds);
  let was = locked && live ? locked : Number(leg && leg.addedOdds);
  if (!(locked && live) && typeof saveSeenOdds === "function" && typeof saveList === "function" && typeof saveLegMark === "function") {
    const seen = saveSeenOdds(saveList()).get(saveLegMark(leg));
    if (seen) was = seen;
  }
  if (!now || !was || now === was || typeof findRank !== "function") return "";
  const up = findRank(now) > findRank(was);
  const delta = now - was;
  const amount = delta > 0 ? `+${delta}` : String(delta);
  const said = was > 0 ? `+${was}` : String(was);
  return `<i class="mv ${up ? "up" : "down"}" title="${locked ? "Locked" : "Was"} ${esc(said)}">${up ? "↑" : "↓"} ${esc(amount)}</i>`;
}

function manageLockSaid(leg) {
  const locked = Number(leg && leg.lockedOdds), live = Number(leg && leg.nowOdds);
  if (!locked || !live || locked === live) return "";
  return `<i class="lk">${esc(`locked ${locked > 0 ? `+${locked}` : locked}`)}</i>`;
}

function manageLiveSaid(row) {
  if (!row || !row.locked || typeof savePrice !== "function") return "";
  const legs = row.legs || [];
  if (!legs.some((leg) => Number(leg.nowOdds) && Number(leg.nowOdds) !== Number(leg.lockedOdds || leg.odds))) return "";
  const live = savePrice(legs.map((leg) => ({ ...leg, odds: Number(leg.nowOdds) || Number(leg.odds) })));
  const locked = row.lockedOdds || savePrice(legs);
  if (!live || live === locked) return "";
  const liveNum = manageParseOdds(live), lockNum = manageParseOdds(locked);
  const up = typeof findRank === "function" && liveNum != null && lockNum != null && findRank(liveNum) > findRank(lockNum);
  const delta = liveNum != null && lockNum != null ? liveNum - lockNum : 0;
  const amount = delta > 0 ? `+${delta}` : String(delta);
  return `<i class="now">now ${esc(live)}</i><i class="mv ${up ? "up" : "down"}">${up ? "↑" : "↓"}${delta ? ` ${esc(amount)}` : ""}</i>`;
}

function manageLegRead(leg) {
  const raw = String(leg.label || "").split(/\s+—\s+/)[0].trim();
  const cut = raw.match(/^(.*?)\s+((?:any\s*time|anytime|first)\s+(?:touchdown|td)|over\b.*|under\b.*|\d+\+.*)$/i);
  const whoRaw = String(leg.player || "").trim() || (cut ? cut[1] : raw.split(/\d/)[0].replace(/\s+(over|under)\b.*$/i, "")).trim();
  let prop = cut ? cut[2].trim() : raw;
  if (whoRaw && prop.toLowerCase().startsWith(whoRaw.toLowerCase())) prop = prop.slice(whoRaw.length).trim();
  let who = manageName(whoRaw);
  if (prop.toLowerCase() === who.toLowerCase()) prop = "";
  if (!prop || /^(over|under)(\s+[\d.]+)?$/i.test(prop)) {
    const unit = String(leg.market || "").replace(who, "").replace(/^\s*-\s*/, "").replace(/^(alt(?:ernate)?|total|player)\s+/i, "").replace(/^\d+\+\s*/, "").trim().toLowerCase();
    if (unit && unit !== who.toLowerCase() && !prop.toLowerCase().includes(unit)) prop = [prop, unit].filter(Boolean).join(" ");
  }
  if (/any\s*time\s*touchdown/i.test(prop)) prop = "Anytime TD";
  if (/^(moneyline|to win)$/i.test(leg.market) || /^(moneyline|to win)$/i.test(prop)) { prop = "to win"; who = who.replace(/\s+to win$/i, ""); }
  const game = typeof gameShort === "function" && leg.match ? gameShort(leg.match) : String(leg.match || "");
  if (/^(over|under)$/i.test(who) && /^[\d.]+$/.test(prop)) {
    prop = `${who} ${prop}${/total/i.test(leg.market || "") ? " total" : ""}`;
    who = game || "";
  }
  const when = leg.kickoff && typeof window.when === "function" ? `${window.when(leg.kickoff)} ET` : "";
  return {
    who,
    prop,
    game,
    when,
    odds: manageAmerican(Number(leg.lockedOdds) && Number(leg.nowOdds) ? leg.nowOdds : leg.odds),
    pct: typeof findPct === "function" ? findPct(Number(leg.lockedOdds) && Number(leg.nowOdds) ? leg.nowOdds : leg.odds) : "",
  };
}

function managePickOf(leg) {
  if (!leg || typeof homeRecs === "undefined" || !homeRecs) return null;
  const picks = [homeRecs.golden, homeRecs.silver, homeRecs.bronze, ...(homeRecs.picks || [])].filter(Boolean);
  const label = String(leg.label || ""), market = String(leg.market || ""), match = String(leg.match || "");
  const game = (pick) => !match || !pick.match || pick.match === match;
  const hit = picks.find((pick) => pick.label === label && String(pick.market || "") === market && game(pick)) || picks.find((pick) => pick.label === label && game(pick));
  if (hit) return hit;
  const fold = (text) => String(text || "").toLowerCase().replace(/\btouchdowns\b/g, "tds").replace(/\btouchdown\b/g, "td").replace(/\byards\b/g, "yds").replace(/[^a-z0-9.]+/g, " ").replace(/\s+/g, " ").trim();
  const want = fold(`${label} ${market}`).split(" ").filter((word) => word.length > 1 && !/^(over|under|alt|player)$/.test(word));
  return want.length ? picks.find((pick) => game(pick) && want.every((word) => fold(`${pick.label} ${pick.market}`).includes(word))) || null : null;
}

function manageTags(legs) {
  const box = document.createElement("div");
  box.className = "manage-tags";
  const seen = new Set();
  (legs || []).forEach((leg) => {
    const pick = managePickOf(leg);
    if (!pick || seen.has(`${pick.label}|${pick.market}|${pick.match}`)) return;
    seen.add(`${pick.label}|${pick.market}|${pick.match}`);
    const row = document.createElement("p");
    row.className = "manage-tag-row";
    const tags = typeof scriptPickTags === "function" ? scriptPickTags(pick) : "";
    const how = (typeof edgeHow === "function" ? edgeHow(pick) : String(pick.how || "")).trim();
    const rec = pick.tier === "good" ? "" : `<i class="manage-rec">Recommended</i>`;
    const edge = typeof manageEdgeTag === "function" ? manageEdgeTag(pick) : "";
    row.innerHTML = `${rec}${tags}${edge}${how ? `<span class="manage-how story-line">${typeof storyMark === "function" ? storyMark(how) : esc(how)}</span>` : ""}`;
    if (row.textContent.trim()) box.append(row);
    if (typeof recMoreAttach === "function") recMoreAttach(pick, box);
  });
  if (!box.childElementCount) box.hidden = true;
  box.addEventListener("click", (event) => event.stopPropagation());
  return box;
}

function manageTagsWait(board) {
  if (!board || board.dataset.tagsWait) return;
  if (typeof homeRecs !== "undefined" && homeRecs && !homeRecs.loading) return;
  board.dataset.tagsWait = "1";
  if (typeof homeRecsLoad === "function") homeRecsLoad("auto");
  let tries = 0;
  const wait = setInterval(() => {
    const ready = typeof homeRecs !== "undefined" && homeRecs && !homeRecs.loading;
    if (!board.isConnected || ready || ++tries > 20) {
      clearInterval(wait);
      if (board.isConnected && ready) { manageFill(board); if (typeof manageTurnMount === "function") manageTurnMount(); }
    }
  }, 300);
}

function manageReadLine(bits, pay, mark) {
  const line = document.createElement("p");
  line.className = "manage-read";
  line.innerHTML = [
    bits.odds && `<i class="px">${esc(bits.odds)}</i>`,
    bits.pct && `<i class="pct">${esc(bits.pct)}</i>`,
    bits.who && `<i class="who">${esc(bits.who)}</i>`,
    bits.prop && `<i class="prop">${esc(bits.prop)}</i>`,
    bits.game && `<em class="game">${esc(bits.game)}</em>`,
    bits.when && `<em class="when">${esc(bits.when)}</em>`,
    pay && `<i class="pay">${esc(pay)}</i>`,
    mark && `<i class="mk">${esc(mark)}</i>`,
  ].filter(Boolean).join("");
  return line;
}

function manageSlipGame(legs) {
  const games = typeof trayLive !== "undefined" && trayLive.games ? trayLive.games : [];
  return games.find((game) => typeof liveMine === "function" && liveMine(game, legs).length) || null;
}

function manageSlipLive(legs) {
  const game = manageSlipGame(legs);
  if (!game) return "";
  const text = game.final ? "Final" : `Live · ${game.clock || ""}`.trim();
  return `<i class="tray-live${game.final ? " done" : ""}">${esc(text)}</i>`;
}

function manageSlipPace(leg) {
  const game = manageSlipGame([leg]);
  if (!game || game.final || typeof liveLegRead !== "function" || typeof liveLegState !== "function") return "";
  const read = liveLegState(game, liveLegRead(leg));
  if (!read || !read.say || !game.id) return "";
  const pace = read.state || (read.level ? `pace-${read.level}` : "");
  return `<a class="manage-pace ${esc(pace)}" href="${esc(`/live?${new URLSearchParams({ game: game.id, only: "1" })}`)}"${read.tip ? ` title="${esc(read.tip)}"` : ""}>${esc(read.say)}</a>`;
}

function manageSlipRec(legs) {
  const pick = (legs || []).map(managePickOf).find(Boolean);
  if (!pick) return "";
  if (typeof recDialHot === "function" && recDialHot(pick)) return pick.tier === "good" ? "" : `<i class="rc">Recommended</i>`;
  if (pick.golden) return `<i class="rc">Golden Ticket</i>`;
  if (pick.silver) return `<i class="rc">Silver Ticket</i>`;
  if (pick.bronze) return `<i class="rc">Bronze Ticket</i>`;
  if (pick.tier !== "good") return `<i class="rc">Recommended</i>`;
  return "";
}

function manageSpot(who) {
  if (!who || typeof plainName !== "function" || typeof clubOf === "undefined") return "";
  const bare = plainName(who).replace(/ (jr|sr|ii|iii|iv|v)$/i, "");
  const side = clubOf.get(bare) || "";
  const pos = typeof clubSpot !== "undefined" ? (clubSpot.get(bare) || "") : "";
  const nick = side && typeof clubNick === "function" ? clubNick("", side) : "";
  return [pos, nick].filter(Boolean).join(" · ");
}

function managePriceCall(leg) {
  const line = document.createElement("p");
  line.className = "manage-price-call";
  line.hidden = true;
  if (typeof priceTrendCall !== "function" || typeof priceTrendLoad !== "function") return line;
  priceTrendLoad().then((data) => {
    if (!line.isConnected) return;
    const call = priceTrendCall(leg, data);
    if (!call) return;
    line.hidden = false;
    line.dataset.call = call.kind;
    line.textContent = call.say;
  });
  return line;
}

function manageLegPerson(who) {
  const name = String(who || "").trim();
  const fold = (text) => String(text || "").toLowerCase();
  const hit = name && typeof saveList === "function"
    ? saveList().flatMap((row) => row.picks || []).find((person) => person && fold(person.name) === fold(name))
    : null;
  return { name, kind: "player", team: (hit && hit.team) || "", pos: (hit && hit.pos) || "", key: (hit && hit.key) || "" };
}

function manageLegTeam(leg, who) {
  const sides = String((leg && leg.match) || "").split(/\s+@\s+/).map((side) => side.trim()).filter(Boolean);
  const person = manageLegPerson(who);
  const pick = managePickOf(leg);
  if (pick && pick.team && !person.team) person.team = pick.team;
  const game = { match: (leg && leg.match) || "", kickoff: (leg && leg.kickoff) || "", sport: (leg && leg.sport) || "" };
  if (typeof quickAddResolveSide === "function") {
    const people = ((document.querySelector(".find-board") || {}).people) || [];
    const side = quickAddResolveSide(person, game, game.sport, people);
    if (side) return side;
  }
  const known = (name) => {
    const want = String(name || "").trim();
    if (!want) return "";
    const side = sides.find((item) => item.toLowerCase() === want.toLowerCase() || item.toLowerCase().endsWith(` ${want.toLowerCase()}`) || (typeof quickAddClubMatch === "function" && quickAddClubMatch(item, want)));
    if (side) return side;
    return typeof homeLogoSrc === "function" && homeLogoSrc(want) ? want : "";
  };
  const fromPick = pick && known(pick.team);
  if (fromPick) return fromPick;
  if (who && typeof plainName === "function" && typeof clubOf !== "undefined") {
    const side = clubOf.get(plainName(who).replace(/ (jr|sr|ii|iii|iv|v)$/i, ""));
    if (side) return known(side) || side;
  }
  if (person.team) {
    const side = known(person.team);
    if (side) return side;
  }
  return known(who);
}

function manageMatchLogos(match) {
  const sides = String(match || "").split(/\s+@\s+/);
  if (sides.length !== 2 || typeof quickAddLogoImg !== "function") return "";
  return sides.map((side) => quickAddLogoImg(side.trim())).join("");
}

function manageLegLogo(leg, who) {
  if (typeof homeLogosLoad === "function") homeLogosLoad();
  const team = manageLegTeam(leg, who);
  if (!team) return "";
  if (typeof quickAddLogoImg === "function") {
    const img = quickAddLogoImg(team);
    if (img) return img;
  }
  if (typeof homeLogoSrc !== "function") return "";
  const logo = homeLogoSrc(team);
  if (!logo) return "";
  const dark = String(logo).replace("/500/", "/500-dark/");
  return `<img class="desk-team-logo" src="${esc(dark)}" alt="" loading="lazy"${dark !== logo ? ` onerror="this.onerror=null;this.src='${esc(logo)}'"` : ""}>`;
}

function manageLegLine(leg, legs, own, stake) {
  const bits = manageLegRead(leg);
  const pick = managePickOf(leg);
  const spot = manageSpot(bits.who);
  const line = document.createElement("div");
  line.className = "find-chose";
  const said = document.createElement("span");
  const gameName = bits.who && bits.who === bits.game;
  said.innerHTML = [
    bits.who && `<i class="who">${gameName ? manageMatchLogos(leg.match) : manageLegLogo(leg, bits.who)}${esc(bits.who)}</i>`,
    !gameName && spot && `<i class="spot">${esc(spot)}</i>`,
    bits.game && bits.game !== bits.who && `<i class="game">${esc(bits.game)}</i>`,
    bits.prop && `<i class="prop">${esc(bits.prop)}</i>`,
    bits.odds && `<i class="px">${esc(bits.odds)}</i>`,
    typeof manageRockBit === "function" ? manageRockBit(leg, stake) : "",
    bits.pct && `<i class="pct">${esc(bits.pct)}</i>`,
    manageOddsMove(leg),
    manageLockSaid(leg),
    pick && ((typeof scriptGoldenTag === "function" && scriptGoldenTag(pick)) || (pick.tier !== "good" ? `<i class="manage-rec">Recommended</i>` : "")),
    manageSlipPace(leg),
  ].filter(Boolean).join("");
  line.append(said, managePriceCall(leg));
  const who = said.querySelector("i.who");
  if (who && (legs || []).length > 1) {
    const num = document.createElement("b");
    num.className = "manage-leg-n";
    num.textContent = String(legs.indexOf(leg) + 1);
    num.dataset.leg = String(legs.indexOf(leg));
    who.prepend(num);
  }
  if (who && bits.who && !gameName) {
    who.classList.add("manage-who");
    who.tabIndex = 0;
    who.setAttribute("role", "button");
    who.title = bits.who;
    const go = (event) => {
      if (event.target.closest(".manage-leg-n")) return;
      event.preventDefault();
      event.stopPropagation();
      manageWhoPop(bits.who);
    };
    who.addEventListener("click", go);
    who.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      go(event);
    });
  }
  if (typeof manageOddsBind === "function") manageOddsBind(said.querySelector(".px"), [leg], line);
  if (typeof manageLegEdit === "function") manageLegEdit(line, said, leg, legs.indexOf(leg), legs.length);
  const note = typeof manageLegNote === "function" ? manageLegNote(leg) : null;
  if (note) line.append(note);
  if (own) { const tags = manageTags([leg]); if (!tags.hidden) line.append(tags); }
  return line;
}

function manageStrategyOf(row) {
  if (!row) return null;
  if (row.strategyRead) return { code: row.strategyCode || "", read: row.strategyRead };
  if (typeof strategyLiveRows !== "function") return null;
  const key = (row.legs || []).map((leg) => String(leg.label || "").toLowerCase()).sort().join("~");
  if (!key) return null;
  const hit = strategyLiveRows().find((item) => (item.legs || []).map((leg) => String(leg.pick.label || "").toLowerCase()).sort().join("~") === key);
  if (!hit || !hit.read) return null;
  const found = { code: hit.strategyCode || "", read: hit.read, name: hit.strategy || "" };
  if (row.id && typeof savePatch === "function") savePatch(row.id, { strategy: found.name, strategyCode: found.code, strategyRead: found.read });
  row.strategy = found.name;
  row.strategyCode = found.code;
  row.strategyRead = found.read;
  return found;
}

function manageStrategyLine(row) {
  const hit = manageStrategyOf(row);
  if (!hit || !hit.read) return null;
  const line = document.createElement("p");
  line.className = "manage-strategy";
  line.textContent = hit.code ? `${hit.code} ${hit.read}` : hit.read;
  return line;
}

function manageFold(legs, odds, pct, pay, stake) {
  const fold = document.createElement("div");
  fold.className = "manage-fold";
  const top = document.createElement("div");
  top.className = "manage-fold-line";
  const price = document.createElement("span");
  price.className = "manage-bet-price";
  price.innerHTML = [odds && `<i class="px">${esc(odds)}</i>`, pct && `<i class="pct">${esc(pct)}</i>`, manageLiveSaid({ locked: legs.some((leg) => Number(leg.lockedOdds)), lockedOdds: odds, legs }), pay && `<i class="pay">${pay}</i>`, typeof manageRockParlay === "function" ? manageRockParlay(legs, stake, odds) : ""].filter(Boolean).join("");
  if (typeof manageOddsBind === "function") manageOddsBind(price.querySelector(".px"), legs, top);
  top.append(price);
  const legsLine = document.createElement("div");
  legsLine.className = "manage-fold-legs";
  legs.forEach((leg) => legsLine.append(manageLegLine(leg, legs, false, stake)));
  if (typeof manageAddLeg === "function") manageAddLeg(legsLine);
  fold.append(top, legsLine);
  return fold;
}

function manageStrategyMount(row, fold, legsBox, slip) {
  const line = manageStrategyLine(row);
  if (!line) return;
  if (fold) fold.insertBefore(line, fold.querySelector(".manage-fold-legs"));
  const open = line.cloneNode(true);
  const price = legsBox && legsBox.querySelector(":scope > .manage-bet-price");
  if (price) price.after(open);
  else if (legsBox) legsBox.prepend(open);
}

function manageSlip(row) {
  const slip = document.createElement("div");
  slip.className = "manage-slip";
  const legs = row.legs || [];
  const stake = Number(row.stake) > 0 ? Number(row.stake) : 5;
  const odds = manageOddsSaid(row);
  const oddsNum = manageParseOdds(odds);
  const pct = oddsNum != null && typeof findPct === "function" ? findPct(oddsNum) : "";
  const cash = oddsNum != null && typeof findCash === "function" ? findCash(oddsNum, stake) : "";
  const games = typeof gameShortList === "function" ? gameShortList(legs).split(", ").filter(Boolean) : [];
  const head = document.createElement("b");
  head.className = "manage-slip-head";
  head.innerHTML = [
    odds && `<i class="px">${esc(odds)}</i>`,
    pct && `<i class="pct">${esc(pct)}</i>`,
    manageLiveSaid(row),
    cash && `<i class="pay">${manageStakePay(row, stake, cash)}</i>`,
    typeof manageRockParlay === "function" ? manageRockParlay(legs, stake, odds) : "",
    games.map((game) => `<i class="gm">${esc(game)}</i>`).join(""),
    manageSlipLive(legs),
    manageSlipRec(legs),
  ].filter(Boolean).join("");
  slip.append(head);
  legs.forEach((leg) => slip.append(manageLegLine(leg, legs, false, stake)));
  if (typeof manageAddLeg === "function") manageAddLeg(slip);
  return slip;
}

function manageCard(row, n) {
  const want = window.manageEditLevel;
  if (want && want.id === row.id) manageCardZoom.set(row.id, want.level);
  const card = document.createElement("article");
  card.className = `manage-card${(row.legs || []).length > 1 ? " parlay" : ""}${row.locked ? " locked" : ""}${row.id === window.parlayOpenId ? " on" : ""}${manageEditId === row.id ? " editing" : ""}`;
  card.dataset.id = row.id;
  card.dataset.manageZoom = String(manageCardLevel(row.id));
  const legs = row.legs || [];
  const stake = Number(row.stake) > 0 ? Number(row.stake) : 5;
  const odds = manageOddsSaid(row);
  const oddsNum = manageParseOdds(odds);
  const pct = oddsNum != null && typeof findPct === "function" ? findPct(oddsNum) : "";
  const cash = oddsNum != null && typeof findCash === "function" ? findCash(oddsNum, stake) : "";
  const pay = cash ? manageStakePay(row, stake, cash) : "";
  const legsBox = document.createElement("div");
  legsBox.className = "manage-legs";
  if (odds || pct || pay) {
    const head = document.createElement("p");
    head.className = "manage-bet-price";
    head.innerHTML = [odds && `<i class="px">${esc(odds)}</i>`, pct && `<i class="pct">${esc(pct)}</i>`, manageLiveSaid(row), pay && `<i class="pay">${pay}</i>`, typeof manageRockParlay === "function" ? manageRockParlay(legs, stake, odds) : ""].filter(Boolean).join("");
    if (typeof manageOddsBind === "function") manageOddsBind(head.querySelector(".px"), legs, head);
    legsBox.append(head);
  }
  legs.forEach((leg) => legsBox.append(manageLegLine(leg, legs, legs.length > 1, stake)));
  if (typeof manageAddLeg === "function") manageAddLeg(legsBox);
  if (legs.length < 2) legsBox.append(manageTags(legs));
  const fold = legs.length > 1 ? manageFold(legs, odds, pct, pay, stake) : null;
  const open = document.createElement("button");
  open.type = "button";
  open.className = "manage-open";
  open.textContent = manageEditId === row.id ? "Done" : "Edit";
  open.setAttribute("aria-label", open.textContent);
  open.title = open.textContent;
  const drop = document.createElement("button");
  drop.type = "button";
  drop.className = "manage-drop";
  drop.textContent = "×";
  drop.setAttribute("aria-label", "Delete");
  drop.addEventListener("click", (event) => {
    event.stopPropagation();
    if (typeof saveDrop === "function") saveDrop(row.id);
  });
  const acts = document.createElement("span");
  acts.className = "manage-card-acts";
  acts.append(manageZoomBar(card), open, typeof manageLockBtn === "function" ? manageLockBtn(row) : "", drop);
  const num = document.createElement("b");
  num.className = "manage-n";
  num.textContent = String(n);
  card.append(num, legsBox, acts, manageSlip(row));
  if (legs.length < 2) {
    const indent = document.createElement("span");
    indent.className = "manage-indent";
    indent.setAttribute("aria-hidden", "true");
    card.append(indent);
  }
  if (fold) card.insertBefore(fold, acts);
  manageStrategyMount(row, fold, legsBox, card.querySelector(".manage-slip"));
  if (typeof bankCard === "function") bankCard(card, row);
  const openBet = () => {
    if (manageEditId && manageEditId !== row.id) {
      manageEditSet("");
      if (typeof legSwapOpen !== "undefined") legSwapOpen.clear();
    }
    if (typeof saveOpen === "function" && row.id !== window.parlayOpenId) saveOpen(row.id);
  };
  card.tabIndex = 0;
  card.setAttribute("role", "button");
  card.title = "View bet";
  open.addEventListener("click", (event) => {
    event.stopPropagation();
    if (manageEditId === row.id) {
      manageEditSet("");
      if (typeof legSwapOpen !== "undefined") legSwapOpen.clear();
      manageRefresh();
      return;
    }
    manageEditSet(row.id);
    if (typeof betCurrentMark === "function") betCurrentMark(row.id);
    if (typeof legSwapOpen !== "undefined") legSwapOpen.clear();
    if (typeof saveOpen === "function" && row.id !== window.parlayOpenId) saveOpen(row.id);
    else manageRefresh();
  });
  card.addEventListener("click", (event) => {
    if (event.target.closest("button, a, input, form, .manage-who, .find-tray-swap, .manage-card-zoom, .manage-odds, .manage-price-chart, .manage-add, .manage-stake-menu")) return;
    if (window.manageCombining && typeof manageCombineFlip === "function") { manageCombineFlip(row.id); return; }
    openBet();
  });
  card.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    if (event.target !== card) return;
    event.preventDefault();
    if (window.manageCombining && typeof manageCombineFlip === "function") { manageCombineFlip(row.id); return; }
    openBet();
  });
  return card;
}


document.addEventListener("click", (event) => {
  const button = event.target.closest("button.manage-stake");
  if (!button) return;
  event.preventDefault();
  event.stopPropagation();
  manageStakeMenu(button);
});

function manageFill(board) {
  const page = board.closest(".find-board");
  const kept = page && page.querySelector(".manage-search-keep");
  if (kept) { const hits = page.querySelector(":scope > .find-hits:not(.find-tray)"); if (kept.dataset.from === "search" && hits) hits.after(kept); else page.append(kept); }
  const list = typeof saveList === "function" ? saveList() : [];
  if (typeof saveOrderList === "function" && saveOrderList(list) && typeof saveStore === "function") saveStore(list);
  if (typeof manageClubs === "function") manageClubs(list);
  if (typeof manageLand === "function") manageLand(list);
  const shown = list.filter((item) => typeof manageShown === "function" ? manageShown(item) : true);
  board.classList.add("manage-board");
  board.replaceChildren();
  const filters = document.createElement("div");
  filters.className = "manage-filters";
  if (typeof manageFilterSay === "function") filters.append(manageFilterSay(list, shown));
  if (typeof manageFilters === "function") manageFilters(filters);
  const next = manageNextLine(shown);
  if (!next.hidden) filters.append(next);
  if (typeof bankBar === "function") {
    const bar = bankBar();
    const span = typeof manageWhen === "string" ? manageWhen : "";
    if (window.memberBank === true && !bar.hidden && (span === "today" || span === "week")) filters.append(manageBankFold(bar));
    else if (window.memberBank === true && !bar.hidden) board.append(bar);
  }
  board.append(filters);
  manageZoomApply(manageZoom, { quiet: true, board, filling: true });
  if (!shown.length) {
    const none = document.createElement("div");
    none.className = "manage-empty";
    const main = document.createElement("div");
    main.className = "manage-empty-main";
    const say = document.createElement("p");
    say.textContent = list.length ? "Nothing in this filter." : "No bets saved yet.";
    main.append(say);
    if (!list.length) {
      const start = document.createElement("button");
      start.type = "button";
      start.className = "manage-start";
      start.textContent = "Start a new bet";
      start.addEventListener("click", () => { if (typeof quickAddOpen === "function") quickAddOpen({ flash: true }); });
      main.append(start);
      const picks = document.createElement("button");
      picks.type = "button";
      picks.className = "manage-empty-picks";
      const bird = document.createElement("img");
      bird.src = "/scene/parrot.webp?v=1";
      bird.alt = "";
      const line = document.createElement("span");
      line.textContent = "Look at Parlay's Picks.";
      picks.append(bird, line);
      picks.addEventListener("click", () => { if (typeof birdMenu === "function") birdMenu("rec"); });
      none.append(picks);
    }
    none.prepend(main);
    board.append(none);
    manageZoomExtra(board);
    return;
  }
  const bag = document.createElement("div");
  bag.className = "manage-list";
  shown.forEach((item, at) => bag.append(manageCard(item, at + 1)));
  board.append(bag);
  manageTagsWait(board);
  if (typeof trayLive !== "undefined" && trayLive.at) board.dataset.liveAt = String(trayLive.at);
  if (typeof trayLiveLoad === "function") trayLiveLoad();
  manageZoomExtra(board);
  manageZoomPrices();
}

