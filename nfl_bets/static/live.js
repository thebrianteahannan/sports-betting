/** Live tracker page: the games list by default. Live tracking, with box scores and a 20-second refresh, starts when that button is on. */

try { sessionStorage.setItem("fromLive", "1"); } catch (error) {}
// First open of the day shows the games. Filters from later the same day stay.
const liveToday = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
let liveSeenDay = "";
try { liveSeenDay = localStorage.getItem("liveDay") || ""; } catch (error) {}
if (liveSeenDay !== liveToday) {
  try {
    localStorage.setItem("liveDay", liveToday);
    localStorage.removeItem("liveSpan");
    localStorage.removeItem("liveOpen");
    localStorage.setItem("liveLeagues", "[]");
    localStorage.setItem("liveOnlyMine", "0");
    localStorage.removeItem("liveDivision");
    localStorage.removeItem("liveStandSort");
    localStorage.setItem("liveZoom", "0");
    localStorage.setItem("liveZoomScale", "10");
    ["court", "mine", "off"].forEach((kind) => localStorage.removeItem(`liveCard-${kind}`));
  } catch (error) {}
}
const liveOpen = new Set((() => { try { return JSON.parse(localStorage.getItem("liveOpen") || "[]"); } catch (error) { return []; } })());
const liveCard = Object.fromEntries(["court", "mine", "off"].map((kind) => [kind, new Set((() => { try { return JSON.parse(localStorage.getItem(`liveCard-${kind}`) || "[]"); } catch (error) { return []; } })())]));
const liveCardClass = { court: "live-court-only", mine: "live-mine-only", off: "live-off-only" };
const liveSlide = new Map();
let liveTrackOn = false, livePoll = null;

function liveEsc(text) {
  return String(text == null ? "" : text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function liveTime(when) {
  const at = Date.parse(when || "");
  return Number.isFinite(at) ? `${new Date(at).toLocaleTimeString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" })} ET` : "";
}

let liveLogoMap = null;
function liveSavedSrc(name) {
  const logos = liveLogoMap;
  if (!logos || !name) return "";
  if (logos[name]) return logos[name];
  const keys = Object.keys(logos).filter((key) => key && !key.includes("|"));
  const flat = (text) => String(text || "").toLowerCase().replace(/^los angeles\b/, "la").replace(/[^a-z0-9]/g, "");
  const want = flat(name);
  const hit = logos[keys.find((key) => flat(key) === want) || ""] || "";
  if (hit) return hit;
  const word = ` ${String(name).split(/\s+/).pop()}`;
  const near = keys.filter((key) => key.endsWith(word));
  return near.length === 1 ? logos[near[0]] : "";
}

function liveLogoOnDark(src) {
  const logo = String(src || "");
  return logo.includes("/500/") ? logo.replace("/500/", "/500-dark/") : logo;
}

function liveMarkHtml(team) {
  const saved = liveSavedSrc(team && team.name) || (team && String(team.logo || "").startsWith("/marks/") ? team.logo : "");
  if (!saved) return "";
  const dark = liveLogoOnDark(saved);
  const fallback = dark !== saved ? ` onerror="this.onerror=null;this.src='${liveEsc(saved)}'"` : "";
  return `<img src="${liveEsc(dark)}" alt=""${fallback}/>`;
}

function liveLogoFill(box) {
  const sides = [...box.querySelectorAll(".live-side")];
  if (!sides.length) return;
  const apply = (logos) => {
    liveLogoMap = logos;
    sides.forEach((node) => {
      const name = node.dataset.name || (node.querySelector("b") || {}).textContent || "";
      const logo = liveLogoOnDark(liveSavedSrc(name));
      if (!logo) return;
      let img = node.querySelector("img");
      if (!img) {
        img = document.createElement("img");
        img.alt = "";
        node.prepend(img);
      }
      if (img.getAttribute("src") !== logo) img.src = logo;
    });
  };
  if (liveLogoMap) { apply(liveLogoMap); return; }
  fetch("/api/logos").then((res) => res.json()).then((logos) => {
    const map = logos && !logos.error ? logos : {};
    if (!Object.keys(map).some((key) => map[key])) return;
    liveLogoMap = map;
    apply(liveLogoMap);
  }).catch(() => {});
}

function liveSide(team, lead, key, record, mark) {
  const name = team.name ? ` data-name="${liveEsc(team.name)}"` : "";
  return `<span class="live-side${lead ? " lead" : ""}${mark ? ` ${mark}` : ""}"${name}>${liveMarkHtml(team)}<b>${liveEsc(team.short || team.name)}</b>${record ? `<em class="live-record">${liveEsc(record)}</em>` : ""}<i data-k="${liveEsc(key)}">${liveEsc(team.score)}</i></span>`;
}

const LIVE_KIND = { safe: ["Safe", "Picked to hit. Judged by how often it wins."], balanced: ["Balanced", "Near even money. Judged by wins and dollars both."], payout: ["EV", "Picked for the price. Judged by the dollars it makes over many bets."] };
const LIVE_BASIS = { math: ["Math", "His record beats the price."], script: ["Script", "The game script points to it."], both: ["Math + script", "His record beats the price and the game script points to it."] };
const liveKindOf = (odds) => (Number(odds) <= -150 ? "safe" : Number(odds) <= 100 ? "balanced" : "payout");

function liveKindTag(pick) {
  const kind = LIVE_KIND[pick.kind || liveKindOf(pick.odds)], basis = LIVE_BASIS[pick.basis];
  if (pick.tier === "good") return `<i class="bet-kind k-good" title="${liveEsc(`The record clears the price, but ${pick.drop || "it misses a rule"}. It stays off the recommended record.`)}">Good bet</i>`;
  return `<i class="bet-kind k-${pick.kind || liveKindOf(pick.odds)}" title="${liveEsc(`${kind[1]}${basis ? ` ${basis[1]}` : ""}`)}">${liveEsc(`${kind[0]}${basis ? ` · ${basis[0]}` : ""}`)}</i>`;
}

function liveRoleTag(pick) {
  if (!pick || (pick.role !== "solid" && pick.role !== "thin")) return "";
  const solid = pick.role === "solid";
  const nfl = String(pick.sport || "").toUpperCase() === "NFL";
  const tip = solid ? (nfl ? "He has the job and the touches have held." : "His minutes and role look locked in.") : (nfl ? "The touches are easy to take away." : "His minutes are thin, so the opportunity can vanish.");
  return `<i class="bet-kind k-role-${solid ? "solid" : "thin"}" title="${liveEsc(tip)}">${solid ? "Steady role" : "Thin role"}</i>`;
}

function liveCushionTag(pick) {
  if (!pick || !pick.cushion) return "";
  const n1 = (value) => {
    const n = Number(value);
    if (!Number.isFinite(n)) return "";
    return Math.abs(n - Math.round(n)) < 0.05 ? String(Math.round(n)) : n.toFixed(1).replace(/\.0$/, "");
  };
  const avg = Number(pick.avg), line = Number(pick.reach), room = Number(pick.cushionRoom), pct = Number(pick.cushionPct);
  const tip = [avg, line, room, pct].every(Number.isFinite)
    ? `Cushion: averages ${n1(avg)} vs line ${n1(line)} (+${n1(room)}, ${Math.round(pct * 100)}%). Soft night can still cash.`
    : "Cushion: he has room above the line, so a soft night can still cash.";
  return `<i class="bet-kind k-cushion" title="${liveEsc(tip)}">Cushion</i>`;
}

function liveTicketTag(pick) {
  const metal = pick.golden ? "golden" : pick.silver ? "silver" : pick.bronze ? "bronze" : "";
  if (!metal) return "";
  const say = { golden: ["Golden Ticket", "Golden Ticket: −120 to +120, and it has hit 60% or more."], silver: ["Silver Ticket", "Silver Ticket: −150 to +150, and it has hit 55% or more."], bronze: ["Bronze Ticket", "Bronze Ticket: −200 to +200, and it has hit 50% or more."] }[metal];
  return `<i class="bet-kind k-${metal}" title="${liveEsc(say[1])}">${say[0]}</i>`;
}

function liveTags(pick) {
  if (!pick) return "";
  return `${liveTicketTag(pick)}${liveKindTag(pick)}${liveRoleTag(pick)}${liveCushionTag(pick)}`;
}

function liveRecTwin(game, pick) {
  const rows = liveMine(game, liveRecs);
  return rows.find((row) => row.label === pick.label && String(row.market || "") === String(pick.market || ""))
    || rows.find((row) => liveFold(row.who) === liveFold(pick.who) && row.text === pick.text)
    || null;
}

function liveRoot(game, picks, rec, show) {
  if (!picks.length) return "";
  const one = (pick) => {
    const price = pick.odds ? ` ${pick.odds > 0 ? `+${pick.odds}` : pick.odds}` : "";
    const { state, say, level, tip } = liveLegState(game, pick);
    const twin = rec ? pick : liveRecTwin(game, pick);
    const tagged = twin && (twin.golden || twin.silver || twin.bronze) ? twin : { ...(twin || {}), ...pick, golden: !!(pick.golden || (twin && twin.golden)), silver: !!(pick.silver || (twin && twin.silver)), bronze: !!(pick.bronze || (twin && twin.bronze)) };
    const purse = !rec && pick.locked && pick.parlay ? livePurse.get(pick.parlay) : null;
    const won = purse && state === "hit" && !(pick.size > 1) ? liveWonCash(purse.stake, purse.odds || pick.odds) : "";
    const bet = purse && !won && !(pick.size > 1) ? liveStakeCash(purse.stake) : "";
    const inner = `<i class="who">${liveEsc(pick.who)}</i><i class="prop">${liveEsc(pick.text)}${liveEsc(price)}</i>${liveTags(tagged)}${say ? `<i class="now${level ? ` pace-${level}` : ""}"${tip ? ` title="${liveEsc(tip)}"` : ""} data-k="${liveEsc(`${game.id}|${rec ? "rec" : "mine"}|${pick.who}|${pick.text}`)}">${liveEsc(say)}</i>` : ""}${won ? `<i class="won">${liveEsc(won)}</i>` : bet ? `<i class="staked">${liveEsc(bet)}</i>` : ""}`;
    const href = `/?${new URLSearchParams({ game: pick.match, ...(pick.parlay ? { bet: pick.parlay } : {}), label: pick.label, market: pick.market, from: "live" })}`;
    const metal = !!(pick.golden || pick.silver || pick.bronze);
    const best = rec && !metal && pick.tier !== "good" && pick.role !== "thin";
    return `<a class="live-mine-leg ${state}${rec || pick.locked ? "" : " live-open"}${best ? " live-rec-best" : ""}${rec && !metal && !best ? " live-rec-more" : ""}${!rec && !metal ? " live-plain" : ""}" href="${liveEsc(href)}" title="${rec ? "Add to My Bets" : "Open this bet in Build a bet"}">${inner}</a>`;
  };
  const groups = [];
  picks.forEach((pick) => { const group = !rec && pick.parlay && groups.find((row) => row.id === pick.parlay); if (group) group.picks.push(pick); else groups.push({ id: pick.parlay, picks: [pick] }); });
  const body = groups.map((group) => {
    if (group.picks.length < 2) return one(group.picks[0]);
    const head = liveParlayHead(group.id, group.picks[0].size);
    const open = !rec && group.picks.every((pick) => !pick.locked);
    const tally = !rec && liveParlays.get(group.id);
    const purse = tally && livePurse.get(group.id);
    const won = purse && group.picks[0].locked && tally.total > 1 && tally.hit === tally.total && !tally.lost ? liveWonCash(purse.stake, purse.odds) : "";
    const bet = purse && !won && group.picks[0].locked ? liveStakeCash(purse.stake) : "";
    return `<span class="live-parlay${open ? " live-open" : ""}${head.level ? ` pace-${head.level}` : ""}"><em>${liveEsc(head.text)}</em>${won ? `<i class="won">${liveEsc(won)}</i>` : bet ? `<i class="staked">${liveEsc(bet)}</i>` : ""}${group.picks.map(one).join("")}</span>`;
  }).join("");
  return `<span class="live-mine${rec ? " live-rec" : ""}${show ? " live-rec-show" : ""}"><b>${rec ? "Recommended" : "My Bets"}</b>${body}</span>`;
}

function liveHurt(game) {
  const hurt = game.hurt || [];
  if (!hurt.length) return "";
  const starters = new Set((game.teams || []).flatMap((team) => team.groups.flatMap((group) => group.rows.filter((row) => row.starter).map((row) => liveFold(row.name)))));
  return `<span class="live-hurt"><b>Injured</b>${hurt.map((one) => `<i title="${liveEsc(one.head)}"><em>${liveEsc(one.name)}</em> ${liveEsc([one.team, starters.has(liveFold(one.name)) ? "starter" : "", one.part.toLowerCase(), one.out ? "ruled out" : one.status].filter(Boolean).join(" · "))}</i>`).join("")}</span>`;
}

let liveTopKeys = null;

function liveRecKey(pick) {
  return `${pick && pick.label}|${(pick && pick.market) || ""}|${pick && pick.match}`;
}

function liveRecUp(pick) {
  if (typeof tagStackPays !== "function") return true;
  if (tagStackPays(pick)) return true;
  return typeof edgeStyleMatch === "function" && !!edgeStyleMatch(pick);
}

function liveRecShow(pick) {
  if (liveTopKeys && !liveTopKeys.has(liveRecKey(pick))) return false;
  if (typeof recHitFloor === "number" && recHitFloor > 0 && typeof recStyleBand === "function") return recStyleBand(pick) >= recHitFloor;
  return true;
}

function liveRecKept() {
  return liveRecs.filter(liveRecShow);
}

function liveRecPicks(game, picks) {
  const mine = new Set(picks.map((pick) => `${liveFold(pick.who)}|${pick.text}`));
  return liveMine(game, liveRecKept()).filter((pick) => !mine.has(`${liveFold(pick.who)}|${pick.text}`));
}

function liveRecRow(game, picks, show) {
  return liveRoot(game, liveRecPicks(game, picks), true, show);
}

function liveOff(name) {
  return /passing|rushing|receiving/i.test(name);
}

function liveGroup(group, key, many, mine, recs, known) {
  const head = `<tr><th>${liveEsc(many ? group.name : "Player")}</th>${group.labels.map((label) => `<th>${liveEsc(label)}</th>`).join("")}</tr>`;
  const rows = group.rows.map((row) => { const bet = mine.has(liveFold(row.name)), star = bet ? `<svg class="live-star" viewBox="0 0 16 16" width="8" height="8" aria-label="In my bets"><path fill="#e7c15a" d="M8 1.2 9.8 4.9l4.1.6-3 2.9.7 4.1L8 10.6 4.4 12.5l.7-4.1-3-2.9 4.1-.6z"/></svg>` : ""; return `<tr class="${row.on ? "on" : known ? "" : "all"}${row.starter ? " start" : ""}${bet ? " mine" : recs.has(liveFold(row.name)) ? " rec" : ""}"><td><button type="button" class="live-name" data-who="${liveEsc(row.name)}">${liveEsc(row.name)}</button>${row.pos ? `<span class="live-pos">${liveEsc(row.pos)}</span>` : ""}${star}</td>${row.stats.map((stat, at) => `<td data-k="${liveEsc(`${key}|${row.name}|${group.labels[at] || at}`)}">${liveEsc(stat)}</td>`).join("")}</tr>`; }).join("");
  return `<div class="live-table" data-slide="${liveEsc(key)}"${liveOff(group.name) ? ` data-side="off"` : ""}><table>${head}${rows}</table></div>`;
}

function liveScoreCard(game, focus) {
  focus = focus && typeof focus === "object" ? focus : null;
  const away = Number(game.away && game.away.score), home = Number(game.home && game.home.score);
  const like = { id: game.id, away: game.away, home: game.home, when: game.when }, picks = liveMine(like), recs = liveRecPicks(like, picks).length, open = liveRecOpen.has(like.id);
  const id = focus ? `${like.id}|${focus.short}` : like.id;
  const rec = (side) => (focus && focus.side === side ? focus.record : "");
  const mark = (side) => (focus ? (focus.side === side ? "live-focus" : "live-other") : "");
  const tag = recs ? `<button type="button" class="live-rec-tag${open ? " on" : ""}" data-rec-open="${liveEsc(like.id)}" aria-label="${recs} recommended" title="${recs} recommended"><img src="/scene/parrot-head-tight.webp?v=1" alt=""><b>${recs}</b></button><button type="button" class="live-rec-jump" data-rec-jump="${liveEsc(like.id)}">View recommended</button>` : "";
  const match = (liveMine(like, liveRecs)[0] || {}).match || `${(game.away && game.away.name) || ""} @ ${(game.home && game.home.name) || ""}`;
  const page = `/?${new URLSearchParams({ game: match, sport: game.sport, from: "live", ...(game.when ? { kick: game.when } : {}), ...(game.id ? { espn: game.id } : {}) })}`;
  return `<div class="live-game live-soon${focus ? " live-team-card" : ""}${game.final ? " live-final" : ""}${picks.length ? " has-mine" : ""}" data-id="${liveEsc(id)}"><div class="live-head"><span class="live-sport">${liveEsc(game.sport)}</span>${liveSide(game.away, away > home, `${id}|away`, rec("away"), mark("away"))}<span class="live-at-sign">@</span>${liveSide(game.home, home > away, `${id}|home`, rec("home"), mark("home"))}<span class="live-clock">${liveEsc(game.clock)}</span>${game.last ? `<span class="live-last">${liveEsc(game.last)}</span>` : ""}${tag}${liveRoot(like, picks)}${liveRecRow(like, picks, open)}${liveCardSlider(!!(picks.length || recs))}<a class="live-open" href="${liveEsc(page)}">Open Game Page</a></div></div>`;
}

function liveGame(game, focus) {
  if (!liveTrackOn) return liveScoreCard(game, focus);
  focus = focus && typeof focus === "object" ? focus : null;
  const away = Number(game.away.score), home = Number(game.home.score), picks = liveMine(game), mine = new Set(picks.map((pick) => liveFold(pick.who))), recs = new Set(liveMine(game, liveRecKept()).map((pick) => liveFold(pick.who)));
  const known = !game.final && (game.teams || []).some((team) => team.groups.some((group) => group.rows.some((row) => row.on)));
  const teams = (game.teams || []).map((team) => {
    const side = [game.away, game.home].find((row) => row.short === team.short) || {};
    const many = team.groups.length > 1;
    return `<section class="live-team" style="border-left-color: ${liveEsc(side.color || "#3dff6e")}"><h3>${liveEsc(team.name)}</h3>${team.groups.map((group, at) => liveGroup(group, `${game.id}|${team.short}|${at}`, many, mine, recs, known)).join("")}</section>`;
  }).join("");
  const groups = (game.teams || []).flatMap((team) => team.groups || []);
  const split = groups.some((group) => liveOff(group.name)) && groups.some((group) => !liveOff(group.name));
  const box = (kind, say) => `<label class="live-court"><input type="checkbox" data-card="${kind}"${liveCard[kind].has(game.id) ? " checked" : ""}/> ${say}</label>`;
  const bar = teams && (known || picks.length || split) ? `<p class="live-card-bar">${known ? box("court", "In play") : ""}${picks.length ? box("mine", "Only players in my bets") : ""}${split ? box("off", "Offense only") : ""}</p>` : "";
  const body = teams ? `${bar}${teams}` : `<p class="live-note">ESPN has not posted player stats for this game yet.</p>`;
  const match = (liveMine(game, liveRecs)[0] || {}).match || `${game.away.name} @ ${game.home.name}`;
  const page = `/?${new URLSearchParams({ game: match, sport: game.sport, from: "live", ...(game.when ? { kick: game.when } : {}), ...(game.id ? { espn: game.id } : {}) })}`;
  const more = !!(picks.length || recs.size);
  const id = focus ? `${game.id}|${focus.short}` : game.id;
  const rec = (side) => (focus && focus.side === side ? focus.record : "");
  const mark = (side) => (focus ? (focus.side === side ? "live-focus" : "live-other") : "");
  return `<details class="live-game${focus ? " live-team-card" : ""}${picks.length ? " has-mine" : ""}${game.final ? " live-final" : ""}${known && liveCard.court.has(game.id) ? " live-court-only" : ""}${picks.length && liveCard.mine.has(game.id) ? " live-mine-only" : ""}${split && liveCard.off.has(game.id) ? " live-off-only" : ""}" data-id="${liveEsc(id)}" data-sport="${liveEsc(game.sport)}" data-match="${liveEsc(match)}"${liveZoom > 1 && liveOpen.has(game.id) ? " open" : ""}><summary><span class="live-sport">${liveEsc(game.sport)}</span>${liveSide(game.away, away > home, `${id}|away`, rec("away"), mark("away"))}<span class="live-at-sign">@</span>${liveSide(game.home, home > away, `${id}|home`, rec("home"), mark("home"))}<span class="live-clock">${liveEsc(game.clock)}</span>${game.last ? `<span class="live-last" data-k="${liveEsc(`${id}|last`)}">${liveEsc(game.last)}</span>` : ""}${liveHurt(game)}${liveRoot(game, picks)}${liveRecRow(game, picks)}<a class="live-open" href="${liveEsc(page)}">Open Game Page</a><button type="button" class="live-stats" aria-label="Live stats"></button>${liveCardSlider(more)}</summary>${body}</details>`;
}

function liveNext(next) {
  if (!next.length) return "";
  return `<h2>Up next today</h2><ul class="live-next">${next.map((game) => `<li class="${liveHasMine(game) ? "has-mine" : ""}"><span class="live-sport">${liveEsc(game.sport)}</span><b>${liveEsc(game.away.short)} @ ${liveEsc(game.home.short)}</b><i>${liveEsc(liveTime(game.when))}</i>${liveRoot(game, liveMine(game))}${liveRecRow(game, liveMine(game))}</li>`).join("")}</ul>`;
}

function liveHistLabel(pick) {
  const label = String(pick.label || "").replace(/\s+-\s+/, " "), market = String(pick.market || ""), stat = (market.match(/\s-\s(?:Alt\s+)?(.+)$/) || [])[1];
  if (!/\d/.test(label)) return `${label} ${market}`;
  if (/\b(Over|Under)\s+[\d.]+$/i.test(label) && stat) return `${label} ${stat}`;
  return label;
}

function liveHistory(rows, today) {
  const keep = rows || [];
  if (!keep.length) return "";
  const picks = keep.flatMap((row) => row.picks || []), won = picks.filter((pick) => pick.result === "won").length, lost = picks.filter((pick) => pick.result === "lost").length;
  const pay = (odds) => (odds > 0 ? odds / 100 : 100 / Math.abs(odds)) * 5;
  const net = picks.reduce((sum, pick) => sum + (pick.result === "won" ? pay(Number(pick.odds)) : pick.result === "lost" ? -5 : 0), 0);
  const price = (odds) => (Number(odds) > 0 ? `+${Number(odds)}` : String(odds));
  const mark = { won: "✓", lost: "✗", void: "–" };
  const games = keep.map((row) => {
    const day = new Date(Date.parse(row.kickoff)).toLocaleDateString("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric" });
    const tally = (row.picks || []).filter((pick) => pick.result === "won").length, done = (row.picks || []).filter((pick) => pick.result !== "void").length;
    const review = row.review, open = (key) => (liveHistOpen.has(key) ? " open" : ""), check = { held: "✓", miss: "✗", odd: "!" };
    const told = review && (review.script || review.checks) ? `<details class="live-hist-review" data-hk="r:${liveEsc(row.id)}"${open(`r:${row.id}`)}><summary>${liveEsc(review.verdict || "Game script vs what happened")}</summary>${(review.script || []).length ? `<p class="live-hist-sub">The script going in</p><p>${liveEsc(review.script.join(" "))}</p>` : ""}${(review.checks || []).length ? `<p class="live-hist-sub">What happened</p><ul>${review.checks.map((one) => `<li class="${liveEsc(one.kind)}"><b>${check[one.kind] || ""}</b><span>${liveEsc(one.text)}</span></li>`).join("")}</ul>` : ""}${(review.went || []).length ? `<p class="live-hist-sub">The box score</p><ul>${review.went.map((line) => `<li><span>${liveEsc(line)}</span></li>`).join("")}</ul>` : ""}</details>` : "";
    const line = (pick) => `<b>${mark[pick.result] || ""}</b><span>${liveEsc(liveHistLabel(pick))}</span><i>${liveEsc(price(pick.odds))}</i>${Number.isFinite(pick.got) ? `<em>had ${liveEsc(pick.got)}${Number.isFinite(pick.bar) ? `, needed ${liveEsc(pick.bar)}${pick.under ? " or fewer" : ""}` : ""}</em>` : ""}${pick.close ? `<span class="live-close">${liveEsc(pick.short)} short</span>` : ""}`;
    const rows = (row.picks || []).map((pick) => { const key = `p:${row.id}|${pick.label}|${pick.market}`; return `<li class="${liveEsc(pick.result || "")}${pick.close ? " close" : ""}">${pick.why ? `<details data-hk="${liveEsc(key)}"${open(key)}><summary>${line(pick)}</summary><p class="live-hist-why">${liveEsc(pick.why)}</p></details>` : line(pick)}</li>`; }).join("");
    return `<div class="live-hist"><h3><span>${liveEsc(day)}</span> ${liveEsc(row.match)}${review && review.final ? `<em>${liveEsc(review.final)}</em>` : ""}<b>${tally} of ${done}</b></h3>${told}<ul>${rows}</ul></div>`;
  }).join("");
  const near = picks.filter((pick) => pick.close).length;
  const body = `<p class="live-note">$5 on every one: ${net < 0 ? "-" : "+"}$${Math.abs(net).toFixed(2)}.${near ? ` ${near} of the ${lost} losses came up 1 or 2 short. A lower line on those would have hit.` : ""}</p>${games}`;
  if (today) return `<details class="live-today-box" data-hk="today"${liveHistOpen.has("today") ? " open" : ""}><summary><h2>Today's recommended bets, ${won} of ${won + lost} won</h2><span class="live-today-hint">Tap to see the game recaps</span></summary>${body}</details>`;
  return `<h2 id="live-history">Recommended bets, ${won} of ${won + lost} won</h2>${body}`;
}

const liveLeagues = new Set((() => { try { return JSON.parse(localStorage.getItem("liveLeagues") || "[]"); } catch (error) { return []; } })());
const LIVE_WHEN = [["done", "Finished Today"], ["live", "Live"], ["next", "Upcoming Today"], ["tomorrow", "Tomorrow"], ["week", "This Week"]];
const liveAsked = new URLSearchParams(location.search).get("span");
const liveSaved = (() => { try { return localStorage.getItem("liveSpan") || ""; } catch (error) { return ""; } })();
const liveSpanAlias = { past: "done", today: "", week: "week" };
let liveLast = null, liveSpan = LIVE_WHEN.some(([id]) => id === (liveAsked || liveSaved)) ? (liveAsked || liveSaved) : (liveSpanAlias[liveAsked || liveSaved] || ""), liveSpanHeld = Boolean(liveSpan), liveSpanChosen = liveSpanHeld, liveSpanPinned = false, liveFiltersOpen = false;
if (liveAsked && !new URLSearchParams(location.search).get("game")) history.replaceState(null, "", location.pathname);
const liveRecOpen = new Set(), liveHistOpen = new Set();
document.addEventListener("toggle", (event) => { const key = event.target.dataset && event.target.dataset.hk; if (key) { if (event.target.open) liveHistOpen.add(key); else liveHistOpen.delete(key); } }, true);

function liveLeagueBar(data, count) {
  const order = ["NBA", "NFL", "NHL", "MLB", "WNBA"].concat(typeof GOLF_ON !== "undefined" && GOLF_ON ? ["PGA"] : []), have = new Set([...(data.live || []), ...(data.done || []), ...(data.next || []), ...(data.week || [])].map((game) => game.sport).filter((sport) => typeof GOLF_ON !== "undefined" && GOLF_ON || sport !== "PGA"));
  const leagues = order.filter((sport) => have.has(sport) || liveLeagues.has(sport));
  const chips = leagues.length < 2 && !liveLeagues.size ? "" : `<button type="button" data-league="" class="${liveLeagues.size ? "" : "on"}">All</button>${leagues.map((sport) => `<button type="button" data-league="${liveEsc(sport)}" class="${liveLeagues.has(sport) ? "on" : ""}">${liveEsc(sport)}</button>`).join("")}`;
  const games = (n) => `${n} ${n === 1 ? "game" : "games"}`;
  const go = LIVE_WHEN.map(([key, label]) => `<button type="button" class="${liveSpan === key ? " on" : ""}" data-week="${key}">${label}, ${games(count[key] || 0)}</button>`).join("");
  return chips || go ? `<div class="live-leagues">${chips}${go}</div>` : "";
}

const LIVE_ZOOM_MAX = 4, LIVE_ZOOM_DEFAULT = LIVE_ZOOM_MAX;
let liveZoom = (() => {
  try {
    const n = Number(localStorage.getItem("liveZoom"));
    if (!Number.isFinite(n)) return LIVE_ZOOM_DEFAULT;
    const scale = localStorage.getItem("liveZoomScale");
    let next = Math.round(n);
    if (scale !== "10") {
      next = Math.max(0, Math.min(7, next));
      // Old 0–7: keep the first two, fold locked/every → 2, gold/best → 3, tickets/all → 4.
      next = next <= 1 ? next : next <= 3 ? 2 : next <= 5 ? 3 : 4;
      localStorage.setItem("liveZoomScale", "10");
      localStorage.setItem("liveZoom", String(next));
    }
    return Math.max(0, Math.min(LIVE_ZOOM_MAX, next));
  } catch (error) {}
  return LIVE_ZOOM_DEFAULT;
})();

let liveZoomDrag = false;

function livePack(html) {
  return html ? `<div class="live-pack">${html}</div>` : "";
}

function liveZoomApply(next, opts) {
  const quiet = !!(opts && opts.quiet);
  liveZoom = Math.max(0, Math.min(LIVE_ZOOM_MAX, Math.round(Number(next) || 0)));
  document.body.dataset.liveZoom = String(liveZoom);
  const board = liveZoom === LIVE_ZOOM_MAX;
  const flipped = board !== liveBoardOn;
  liveBoardOn = board;
  // 0 score · 1 buttons · 2 locked (medium). 3 and 4 keep that card: best recommended, then my bets.
  const mine = liveZoom >= 2, all = liveZoom >= 4, recs = liveZoom === 3, best = liveZoom === 3, every = false;
  document.body.classList.toggle("live-mine-off", !mine);
  document.body.classList.toggle("live-all-bets", all);
  document.body.classList.toggle("live-recs-on", recs);
  document.body.classList.toggle("live-recs-best", best);
  document.body.classList.toggle("live-recs-all", every);
  document.body.classList.toggle("live-my-board", board);
  document.body.classList.toggle("live-tickets", false);
  if (opts && opts.master) {
    liveCardZoom.clear();
    document.querySelectorAll(".live-game[data-card-zoom]").forEach((game) => { delete game.dataset.cardZoom; });
  }
  if (liveZoom <= 1) {
    document.querySelectorAll(".live-game[open]").forEach((game) => {
      game.open = false;
      if (game.dataset.id) liveOpen.delete(game.dataset.id);
    });
    try { localStorage.setItem("liveOpen", JSON.stringify([...liveOpen].slice(-40))); } catch (error) {}
  }
  // While dragging, leave the thumb where the finger is — rewriting value makes it choppy.
  if (!quiet && !liveZoomDrag) {
    document.querySelectorAll("input.live-zoom-range").forEach((box) => { box.value = String(liveZoom); });
  }
  liveFilterSaySync();
  try {
    localStorage.setItem("liveZoom", String(liveZoom));
    localStorage.setItem("liveRecs", recs ? "1" : "0");
  } catch (error) { console.log("[live] could not keep the detail slider", error); }
  if (flipped && liveLast && !(opts && opts.fromPaint)) livePaint(liveLast, true);
}

let liveBoardOn = false;

let liveOnlyMine = false, liveStandSort = "", liveStandPick = "", liveStandScroll = false;
try { liveOnlyMine = localStorage.getItem("liveOnlyMine") === "1"; } catch (error) {}
try {
  liveStandSort = localStorage.getItem("liveStandSort") || "";
  if (!liveStandSort && localStorage.getItem("liveDivision") === "1") liveStandSort = "division";
} catch (error) {}

function liveCardSlider(more) {
  if (!more) return "";
  return `<label class="live-zoom live-card-zoom"><span>Less</span><input type="range" class="live-card-range" min="0" max="${LIVE_ZOOM_MAX}" step="any" value="${liveZoom}" aria-valuemin="0" aria-valuemax="${LIVE_ZOOM_MAX}" aria-valuenow="${liveZoom}" aria-label="Show more or less on this game"/><span>More</span></label>`;
}

function liveZoomSay(level) {
  return ["Just the score", "Score and the buttons", "Locked bets", "Locked bets and the best recommended", "My bets"][level] || "";
}

function liveFilterBits() {
  const names = [...liveLeagues];
  const bits = [];
  if (names.length === 1 && liveSpan === "live") bits.push(`Live ${names[0]}`);
  else if (names.length === 1 && liveSpan === "next") bits.push(`Upcoming ${names[0]} today`);
  else if (names.length === 1 && liveSpan === "tomorrow") bits.push(`${names[0]} tomorrow`);
  else if (names.length === 1 && liveSpan === "week") bits.push(`${names[0]} this week`);
  else if (names.length === 1 && liveSpan === "done") bits.push(`${names[0]} that finished today`);
  else {
    if (liveSpan === "live") bits.push("Live");
    else if (liveSpan === "tomorrow") bits.push("Tomorrow");
    else if (liveSpan === "week") bits.push("This week");
    else if (liveSpan === "done") bits.push("Finished today");
    else bits.push("Upcoming today");
    if (names.length > 1) bits.push(names.join(" and "));
    else if (!names.length) bits.push("All leagues");
  }
  bits.push(liveOnlyMine ? "Only your bets" : "All games");
  if (liveStandSort === "division" && names.length === 1) bits.push("By division");
  else if (liveStandSort === "conference" && names.length === 1) bits.push("By conference");
  const zoom = liveZoomSay(liveZoom);
  if (zoom) bits.push(zoom);
  if (liveOnlyId) bits.push("Just this game");
  return bits;
}

let liveBetN = 0;
function liveNav() {
  return `<nav class="live-nav"><a href="/bets">The Bets${liveBetN ? ` <b>${liveBetN}</b>` : ""}</a><a href="/recommended">Parlay's Picks</a><a href="/recommended?tab=news">News</a></nav>`;
}
function liveBetBadge() {
  const link = document.querySelector('.live-nav a[href="/bets"]');
  if (link) link.innerHTML = `The Bets${liveBetN ? ` <b>${liveBetN}</b>` : ""}`;
}
fetch("/api/parlays", { credentials: "same-origin" }).then((res) => res.ok ? res.json() : null).then((data) => {
  liveBetN = data && Array.isArray(data.parlays) ? data.parlays.length : 0;
  liveBetBadge();
}).catch(() => {});

function liveFiltersDirty() {
  return !!(liveLeagues.size || liveOnlyMine || liveStandSort || liveSpanChosen || liveOnlyId || liveZoom > 0);
}

function liveFilterSaySync() {
  const say = document.querySelector(".live-filter-say");
  if (!say) return;
  if (say.firstChild) say.firstChild.textContent = `${liveFilterBits().join(". ")}.`;
  let clear = say.querySelector("[data-live-clear]");
  if (!liveFiltersDirty()) { if (clear) clear.remove(); return; }
  if (clear) return;
  clear = document.createElement("button");
  clear.type = "button";
  clear.setAttribute("data-live-clear", "");
  clear.textContent = "Clear";
  say.append(clear);
}

function liveFilterBar(bar, filters, liveN) {
  const bits = liveFilterBits();
  const clear = liveFiltersDirty() ? ` <button type="button" data-live-clear>Clear</button>` : "";
  const say = `<p class="live-filter-say">${liveEsc(bits.join(". "))}.${clear}</p>`;
  const liveGo = liveN && liveSpan !== "live" ? `<p class="live-now-go"><button type="button" data-week="live">${liveN} ${liveN === 1 ? "game is" : "games are"} live</button></p>` : "";
  return `${say}${liveGo}<div class="live-filter-row"><details class="live-filter-fold"${liveFiltersOpen ? " open" : ""}><summary>Filters</summary>${bar}${filters}</details><div class="live-zoom-side"><button type="button" class="live-cast${liveTrackOn ? " on" : ""}" data-live-cast>${liveTrackOn ? "Live tracking on" : "Live tracking"}</button><button type="button" class="live-track" data-live-track title="Paste a screenshot of a bet" aria-label="Paste a screenshot of a bet"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5" fill="none" stroke="currentColor" stroke-width="2"/></svg><span>Paste a bet</span></button>${liveZoomBar()}</div></div>`;
}

function liveFiltersClear() {
  liveLeagues.clear();
  liveOnlyMine = false;
  liveStandSort = "";
  liveOnlyId = "";
  liveSpan = "";
  liveSpanHeld = false;
  liveSpanChosen = false;
  liveSpanPinned = false;
  try {
    localStorage.removeItem("liveSpan");
    localStorage.setItem("liveLeagues", "[]");
    localStorage.setItem("liveOnlyMine", "0");
    localStorage.removeItem("liveDivision");
    localStorage.removeItem("liveStandSort");
  } catch (error) {}
  liveZoomApply(0, { master: true });
  if (liveLast) livePaint(liveLast, true);
}

function liveZoomBar() {
  return `<p class="live-filters live-zoom-bar"><label class="live-zoom"><span>Less</span><input type="range" class="live-zoom-range" min="0" max="${LIVE_ZOOM_MAX}" step="any" value="${liveZoom}" aria-valuemin="0" aria-valuemax="${LIVE_ZOOM_MAX}" aria-valuenow="${liveZoom}" aria-label="Show more or less on each game"/><span>More</span></label></p>`;
}

function liveFilters() {
  const mine = liveOnlyMine ? " checked" : "";
  const stand = (id, label) => liveLeagues.size === 1 ? `<label class="live-court"><input type="checkbox" class="live-stand-box" data-stand="${id}"${liveStandSort === id ? " checked" : ""}/> ${label}</label>` : "";
  const division = `${stand("conference", "Sort by conference")}${stand("division", "Sort by division")}`;
  return `<p class="live-filters">${division}<label class="live-court"><input type="checkbox" class="live-mine-box"${mine}/> Show only my bets</label></p>`;
}

const liveDayKey = (when) => new Date(when).toLocaleDateString("en-CA", { timeZone: "America/New_York" });

function liveSoonCard(game, focus) {
  focus = focus && typeof focus === "object" ? focus : null;
  const kick = Date.parse(game.kickoff), liveNow = game.sport === "PGA" && Number.isFinite(kick) && kick <= Date.now();
  const day = liveNow ? "Live" : `${new Date(kick).toLocaleString("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} ET`;
  const like = { id: `${game.match}|${game.kickoff}`, away: game.away || { name: game.awayName }, home: game.home || { name: game.homeName }, when: game.kickoff }, picks = liveMine(like), recs = liveRecPicks(like, picks).length, open = liveRecOpen.has(like.id);
  const id = focus ? `${like.id}|${focus.short}` : like.id;
  const rec = (side) => (focus && focus.side === side ? focus.record : "");
  const mark = (side) => (focus ? (focus.side === side ? "live-focus" : "live-other") : "");
  const tag = recs ? `<button type="button" class="live-rec-tag${open ? " on" : ""}" data-rec-open="${liveEsc(like.id)}" aria-label="${recs} recommended" title="${recs} recommended"><img src="/scene/parrot-head-tight.webp?v=1" alt=""><b>${recs}</b></button><button type="button" class="live-rec-jump" data-rec-jump="${liveEsc(like.id)}">View recommended</button>` : "";
  const until = liveNow ? "" : (typeof gameUntilText === "function" ? gameUntilText(game.kickoff) : "");
  const meta = `<span class="live-meta">${game.total ? `<span class="live-total">O/U ${liveEsc(game.total)}</span>` : ""}${until ? `<span class="find-until live-until" data-kick="${liveEsc(game.kickoff)}">${liveEsc(until)}</span>` : ""}${game.lines ? `<span class="live-lines">${liveEsc(game.lines)}</span>` : ""}<a class="live-week-game" href="/?${liveEsc(new URLSearchParams({ game: game.match, from: "live" }).toString())}" title="Open this game in Build a bet">Build a bet ›</a></span>`;
  const sides = game.sport === "PGA" ? `<span class="live-side"><b>${liveEsc(game.match || "")}</b></span>` : `${liveSide(like.away, false, `${id}|away`, rec("away"), mark("away"))}<span class="live-at-sign">@</span>${liveSide(like.home, false, `${id}|home`, rec("home"), mark("home"))}`;
  return `<div class="live-game live-soon${focus ? " live-team-card" : ""}${liveNow ? " live-pga-on" : ""}${picks.length ? " has-mine" : ""}" data-id="${liveEsc(id)}"><div class="live-head"><span class="live-sport">${liveEsc(game.sport)}</span>${sides}<span class="live-clock live-when">${liveEsc(day)}</span>${tag}${meta}${liveRoot(like, picks)}${liveRecRow(like, picks, open)}${liveCardSlider(!!(picks.length || recs))}</div></div>`;
}

const liveTables = new Map(), liveTableWait = new Set();

function liveDivisionLoad(sport) {
  if (!sport || liveTables.has(sport) || liveTableWait.has(sport)) return;
  liveTableWait.add(sport);
  fetch(`/api/standings?sport=${encodeURIComponent(sport)}`, { credentials: "same-origin" }).then((res) => (res.ok ? res.json() : null)).then((data) => {
    liveTableWait.delete(sport);
    if (!data || !(data.teams || []).length) return;
    liveTables.set(sport, data.teams);
    if (liveStandSort && liveLast) livePaint(liveLast, true);
  }).catch(() => liveTableWait.delete(sport));
}

const LIVE_NFL_SPLIT = {
  BUF: ["AFC", "East", 0, 0], MIA: ["AFC", "East", 0, 0], NE: ["AFC", "East", 0, 0], NYJ: ["AFC", "East", 0, 0],
  BAL: ["AFC", "North", 0, 1], CIN: ["AFC", "North", 0, 1], CLE: ["AFC", "North", 0, 1], PIT: ["AFC", "North", 0, 1],
  HOU: ["AFC", "South", 0, 2], IND: ["AFC", "South", 0, 2], JAX: ["AFC", "South", 0, 2], TEN: ["AFC", "South", 0, 2],
  DEN: ["AFC", "West", 0, 3], KC: ["AFC", "West", 0, 3], LV: ["AFC", "West", 0, 3], LAC: ["AFC", "West", 0, 3],
  DAL: ["NFC", "East", 1, 0], NYG: ["NFC", "East", 1, 0], PHI: ["NFC", "East", 1, 0], WSH: ["NFC", "East", 1, 0], WAS: ["NFC", "East", 1, 0],
  CHI: ["NFC", "North", 1, 1], DET: ["NFC", "North", 1, 1], GB: ["NFC", "North", 1, 1], MIN: ["NFC", "North", 1, 1],
  ATL: ["NFC", "South", 1, 2], CAR: ["NFC", "South", 1, 2], NO: ["NFC", "South", 1, 2], TB: ["NFC", "South", 1, 2],
  ARI: ["NFC", "West", 1, 3], LAR: ["NFC", "West", 1, 3], LA: ["NFC", "West", 1, 3], SF: ["NFC", "West", 1, 3], SEA: ["NFC", "West", 1, 3]
};

function liveStandFill(sport, team, found) {
  const short = String((team && team.short) || (found && found.short) || "").toUpperCase();
  const known = sport === "NFL" ? LIVE_NFL_SPLIT[short] : null;
  const row = found || { confOrder: 99, divOrder: 99, rank: -1, conference: "Other", conferenceName: "Other", division: "", short, record: "" };
  if (!known || row.division) return row;
  return { ...row, conference: row.conference && row.conference !== "Other" ? row.conference : known[0], conferenceName: row.conferenceName || known[0], division: `${known[0]} ${known[1]}`, confOrder: row.confOrder === 99 ? known[2] : row.confOrder, divOrder: known[3], short: row.short || short };
}

function liveTeamRow(sport, team) {
  const rows = liveTables.get(sport) || [];
  const short = String((team && team.short) || "").toUpperCase();
  if (short) {
    const hit = rows.find((row) => row.short === short);
    if (hit) return hit;
  }
  const name = String((team && team.name) || "").toLowerCase();
  if (!name) return null;
  return rows.find((row) => row.name.toLowerCase() === name) || null;
}

function liveStandKeep(have, next) {
  if (!have) return next;
  const now = Date.now();
  const rank = (item) => {
    if (item.game.clock && !item.game.final) return 0;
    if (item.game.final) return 2;
    return item.kick >= now - 3 * 3600000 ? 1 : 3;
  };
  const left = rank(have), right = rank(next);
  if (left !== right) return left < right ? have : next;
  if (left === 2) return have.kick > next.kick ? have : next;
  return have.kick < next.kick ? have : next;
}

function liveAddDays(key, days) {
  const [year, month, day] = key.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + days));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-${String(next.getUTCDate()).padStart(2, "0")}`;
}

function liveMondayKey(key) {
  const [year, month, day] = key.split("-").map(Number);
  const until = (1 - new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 7) % 7;
  return liveAddDays(key, until);
}

function liveStandWhen(game) {
  if (game.clock && !game.final) return { text: game.clock };
  if (game.final) return { text: "Final" };
  const kick = Date.parse(game.kickoff || game.when);
  if (!Number.isFinite(kick)) return { text: "" };
  const text = new Date(kick).toLocaleString("en-US", { timeZone: "America/New_York", weekday: "short", hour: "numeric", minute: "2-digit" });
  const day = liveDayKey(kick);
  const end = liveMondayKey(liveDayKey(Date.now()));
  if (day <= end) return { text };
  if (day <= liveAddDays(end, 7)) return { text, later: "Next week" };
  return { text: new Date(kick).toLocaleString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) };
}

function liveStandLike(item) {
  const game = item.game || {};
  const away = game.away && game.away.name ? game.away : { name: game.awayName || "" };
  const home = game.home && game.home.name ? game.home : { name: game.homeName || "" };
  return { ...game, id: game.id || `${game.match || ""}|${game.kickoff || game.when || ""}`, away, home, when: game.when || game.kickoff };
}

function liveStandMore(item) {
  const game = liveStandLike(item);
  if (!game.away.name || !game.home.name) return "";
  const picks = liveMine(game);
  const bits = [];
  const total = game.total && typeof game.total === "object" ? game.total.line : game.total;
  if (total) bits.push(`<span class="live-total">O/U ${liveEsc(total)}</span>`);
  if (typeof gameUntilText === "function" && game.kickoff && !(game.clock && !game.final)) {
    const until = gameUntilText(game.kickoff);
    if (until) bits.push(`<span class="find-until live-until" data-kick="${liveEsc(game.kickoff)}">${liveEsc(until)}</span>`);
  }
  if (game.lines) bits.push(`<span class="live-lines">${liveEsc(game.lines)}</span>`);
  const meta = bits.length ? `<span class="live-meta">${bits.join("")}</span>` : "";
  const last = game.last ? `<span class="live-last">${liveEsc(game.last)}</span>` : "";
  return `${meta}${last}${liveHurt(game)}${liveRoot(game, picks)}${liveRecRow(game, picks)}`;
}

function liveStandKey(item) {
  const game = item.game || {};
  const short = String((item.team && item.team.short) || (item.row && item.row.short) || "").toUpperCase();
  return `${game.sport || ""}|${short}`;
}

function liveStandCard(item) {
  const game = item.game || {};
  const focus = { side: item.side, short: (item.team && item.team.short) || (item.row && item.row.short) || "", record: (item.row && item.row.record) || "" };
  if (game.clock || game.final || (game.teams && game.teams.length)) return liveGame(game, focus);
  return liveSoonCard(game, focus);
}

function liveStandRow(item, place) {
  const team = item.team || {};
  const foe = item.side === "away" ? (item.game.home || {}) : (item.game.away || {});
  const mark = item.side === "away" ? "@" : "vs";
  const foeName = foe.short || String(foe.name || item.game[item.side === "away" ? "homeName" : "awayName"] || "").split(/\s+/).pop();
  const logo = liveMarkHtml(team);
  const when = liveStandWhen(item.game);
  const whenHtml = `${when.later ? `<em>${liveEsc(when.later)}</em>` : ""}${liveEsc(when.text)}`;
  const key = liveStandKey(item);
  const open = liveStandPick === key;
  const more = open ? "" : liveStandMore(item);
  const card = open ? `<div class="live-stand-card">${liveStandCard(item)}</div>` : "";
  const teamName = team.name ? ` data-name="${liveEsc(team.name)}"` : "";
  return `<div class="live-stand-row${open ? " is-open" : ""}"><button type="button" class="live-stand-line" data-stand="${liveEsc(key)}" aria-expanded="${open ? "true" : "false"}"><span class="seed">${place}</span><span class="live-side"${teamName}>${logo}<b>${liveEsc(team.short || item.row.short || team.name || "")}</b></span><span class="rec">${liveEsc(item.row.record || "")}</span><span class="opp">${liveEsc(`${mark} ${foeName}`)}</span><span class="when">${whenHtml}</span></button>${more ? `<div class="live-stand-more">${more}</div>` : ""}${card}</div>`;
}

function liveDivisionCards(list, sport) {
  const blank = { confOrder: 99, divOrder: 99, rank: -1, conference: "Other", conferenceName: "Other", division: "", short: "", record: "" };
  const byTeam = new Map();
  (list || []).forEach((game) => {
    if (game.sport === "PGA") return;
    const kick = Date.parse(game.kickoff || game.when) || 0;
    ["away", "home"].forEach((side) => {
      const team = game[side] || { name: game[`${side}Name`] || "" };
      const row = liveStandFill(sport, team, liveTeamRow(sport, team)) || { ...blank, short: team.short || "", conferenceName: "Other" };
      const key = String(row.short || team.short || team.name || side).toUpperCase();
      const next = { game, side, team: { ...team, short: team.short || row.short }, row, kick };
      byTeam.set(key, liveStandKeep(byTeam.get(key), next));
    });
  });
  const byDivision = liveStandSort === "division";
  const rows = [...byTeam.values()].sort((a, b) => {
    const ar = a.row || blank, br = b.row || blank;
    return ar.confOrder - br.confOrder || (byDivision ? ar.divOrder - br.divOrder : 0) || br.rank - ar.rank || String(ar.short || "").localeCompare(String(br.short || ""));
  });
  const blocks = [];
  rows.forEach((item) => {
    const row = item.row || blank;
    const conf = row.conference || "Other";
    let block = blocks[blocks.length - 1];
    if (!block || block.conf !== conf) {
      const name = row.conference === "AFC" || row.conference === "NFC" ? row.conference : (row.conferenceName || conf);
      block = { conf, name, divs: [] };
      blocks.push(block);
    }
    const title = byDivision ? String(row.division || "").replace(/\s+Division$/, "") : "";
    const shortTitle = byDivision && block.name && title.toLowerCase().startsWith(`${String(block.name).toLowerCase()} `) ? title.slice(block.name.length).trim() : title;
    let group = block.divs[block.divs.length - 1];
    if (!group || group.name !== shortTitle) { group = { name: shortTitle, rows: [] }; block.divs.push(group); }
    group.rows.push(item);
  });
  const grid = (divs) => `<div class="live-stand-grid">${divs.map((group) => `<section class="live-div">${group.name ? `<h3>${liveEsc(group.name)}</h3>` : ""}${group.rows.map((item, index) => liveStandRow(item, index + 1)).join("")}</section>`).join("")}</div>`;
  return `<div class="live-stand">${blocks.map((block) => `<section class="live-conf"><h2>${liveEsc(block.name)}</h2>${grid(block.divs)}</section>`).join("")}</div>`;
}

function liveGrouped(title, list) {
  const sport = liveLeagues.size === 1 ? [...liveLeagues][0] : "";
  if (!(liveStandSort && sport) || !(list || []).length) return "";
  if (!liveTables.has(sport)) { liveDivisionLoad(sport); return ""; }
  return `${title}${liveDivisionCards(list, sport)}`;
}

function liveWeekList(week) {
  if (liveSpan !== "week" || !week.length) return "";
  return `<h2>This week, ${week.length} ${week.length === 1 ? "game" : "games"}</h2>${livePack(week.map(liveSoonCard).join(""))}`;
}

function liveHasMine(game) {
  const like = {
    id: game.id || `${game.match || ""}|${game.kickoff || game.when || ""}`,
    away: game.away || { name: game.awayName },
    home: game.home || { name: game.homeName },
    when: game.when || game.kickoff,
  };
  return liveMine(like).length > 0;
}

function liveOnly(list) {
  return liveOnlyMine ? (list || []).filter(liveHasMine) : (list || []);
}

let livePaintHeld = false;

function livePaintFlush() {
  if (!livePaintHeld || !liveLast || document.querySelector("#live .holding")) return;
  livePaint(liveLast, true);
}

function livePaint(data, quiet) {
  liveLast = data;
  const box = document.getElementById("live");
  // Rebuilding the page drops the finger off the slider. Wait until the drag ends.
  if (box && box.querySelector(".holding")) { livePaintHeld = true; return; }
  livePaintHeld = false;
  liveParlayTally([...(data.live || []), ...(data.done || [])]);
  box.querySelectorAll(".live-table[data-slide]").forEach((node) => liveSlide.set(node.dataset.slide, node.scrollLeft));
  const was = new Map([...box.querySelectorAll("[data-k]")].map((node) => [node.dataset.k, node.textContent])), games = new Set([...box.querySelectorAll(".live-game[data-id]")].map((node) => node.dataset.id)), first = quiet || !box.querySelector(".live-game, h2");
  const keep = (game) => !liveLeagues.size || liveLeagues.has(game.sport);
  const liveAll = (data.live || []).filter(keep), doneAll = (data.done || []).filter(keep);
  const board = (data.week || []).filter(keep), today = liveDayKey(Date.now()), tomorrowKey = liveDayKey(Date.now() + 24 * 60 * 60 * 1000);
  const pgaOn = (game) => typeof GOLF_ON !== "undefined" && GOLF_ON && game.sport === "PGA" && Date.parse(game.kickoff) <= Date.now();
  const pgaAll = board.filter((game) => pgaOn(game) && liveDayKey(game.kickoff) === today);
  const soonAll = board.filter((game) => liveDayKey(game.kickoff) === today && Date.parse(game.kickoff) > Date.now());
  const nextAll = (data.week || []).length ? [] : (data.next || []).filter(keep);
  const endedAll = doneAll.filter((game) => liveDayKey(game.when) === today);
  const tomorrowAll = board.filter((game) => !pgaOn(game) && liveDayKey(game.kickoff) === tomorrowKey);
  const laterAll = board.filter((game) => !pgaOn(game) && liveDayKey(game.kickoff) > tomorrowKey);
  const soon = liveOnly(soonAll), ended = liveOnly(endedAll), tomorrow = liveOnly(tomorrowAll), later = liveOnly(laterAll);
  const upcoming = (data.week || []).length ? soon : liveOnly(nextAll);
  const none = `<p class="live-note">None of these games are in your bets.</p>`;
  const say = (n) => `${n} ${n === 1 ? "game" : "games"}`;
  const empty = (mine, all, text) => (mine && all.length ? none : `<p class="live-note">${text}</p>`);
  const final = (day, list) => list.length ? `<h2>Finished ${day}, ${say(list.length)}</h2>${livePack(list.map(liveGame).join(""))}` : "";
  const hist = ((data.tally || {}).history || []);
  if (!liveSpanHeld) {
    const liveN = liveAll.length + pgaAll.length, nextN = (data.week || []).length ? soonAll.length : nextAll.length;
    liveSpan = nextN ? "next" : liveN ? "live" : endedAll.length ? "done" : tomorrowAll.length ? "tomorrow" : "week";
    liveSpanHeld = true;
  }
  liveZoomApply(liveZoom, { quiet: true, fromPaint: true });
  const mineBoard = !liveOnlyId && liveZoom === LIVE_ZOOM_MAX;
  const just = (list) => (list || []).filter((game) => String(game.id) === liveOnlyId);
  const live = liveOnlyId ? just(liveAll) : (mineBoard ? liveAll.filter(liveHasMine) : liveOnly(liveAll));
  const pgaLive = liveOnlyId ? just(pgaAll) : (mineBoard ? pgaAll.filter(liveHasMine) : liveOnly(pgaAll));
  const liveCount = live.length + pgaLive.length;
  if (!liveSpanPinned && (liveAll.length + pgaAll.length)) { liveSpan = "live"; liveSpanHeld = true; }
  if (!liveOnlyId && liveSpan === "live" && !(liveAll.length + pgaAll.length)) {
    const fall = upcoming.length ? "next" : tomorrow.length ? "tomorrow" : later.length ? "week" : "";
    if (fall) liveSpan = fall;
  }
  const bar = liveLeagueBar(data, { done: endedAll.length, live: liveAll.length + pgaAll.length, next: (data.week || []).length ? soonAll.length : nextAll.length, tomorrow: tomorrowAll.length, week: laterAll.length });
  const filters = liveFilters();
  const recap = liveOnlyMine ? "" : `<div class="live-today-recap">${liveHistory(hist.filter((row) => liveDayKey(row.kickoff) === today), true)}</div>`;
  if (liveLeagues.size === 1) liveDivisionLoad([...liveLeagues][0]);
  const liveBody = liveGrouped(`<h2>Live now, ${say(liveCount)}</h2>`, live.concat(pgaLive)) || (liveCount ? `<h2>Live now, ${say(liveCount)}</h2>${livePack(live.map(liveGame).join("") + pgaLive.map(liveSoonCard).join(""))}` : empty(liveOnlyMine || mineBoard, liveAll.concat(pgaAll), "No games are live right now."));
  const nextBody = liveGrouped(`<h2>Upcoming today, ${say(upcoming.length)}</h2>`, upcoming) || (upcoming.length ? `<h2>Upcoming today, ${say(upcoming.length)}</h2>${livePack(upcoming.map(liveSoonCard).join(""))}` : empty(liveOnlyMine, (data.week || []).length ? soonAll : nextAll, "No games left today."));
  const doneBody = `${liveGrouped(ended.length ? `<h2>Finished today, ${say(ended.length)}</h2>` : "", ended) || final("today", ended)}${recap}` || empty(liveOnlyMine, endedAll, "No games have finished today.");
  const tomorrowBody = liveGrouped(`<h2>Tomorrow, ${say(tomorrow.length)}</h2>`, tomorrow) || (tomorrow.length ? `<h2>Tomorrow, ${say(tomorrow.length)}</h2>${livePack(tomorrow.map(liveSoonCard).join(""))}` : empty(liveOnlyMine, tomorrowAll, "No games tomorrow."));
  const weekBody = liveGrouped(`<h2>This week, ${say(later.length)}</h2>`, later) || (later.length ? `<h2>This week, ${say(later.length)}</h2>${livePack(later.map(liveSoonCard).join(""))}` : empty(liveOnlyMine, laterAll, "No games the rest of this week."));
  const body = { done: doneBody, live: liveBody, next: nextBody, tomorrow: tomorrowBody, week: weekBody }[liveSpan] || liveBody;
  box.innerHTML = `${liveFilterBar(bar, filters, liveAll.length + pgaAll.length)}${body}`;
  liveLogoFill(box);
  box.querySelectorAll("input.live-zoom-range, input.live-card-range").forEach((node) => { if (typeof rowSlide === "function") rowSlide(node); });
  box.querySelectorAll(".live-table[data-slide]").forEach((node) => { const left = liveSlide.get(node.dataset.slide); if (left) node.scrollLeft = left; });
  if (!first) {
    box.querySelectorAll("[data-k]").forEach((node) => { if (was.has(node.dataset.k) && was.get(node.dataset.k) !== node.textContent) node.classList.add("live-flash"); });
    box.querySelectorAll(".live-game[data-id]:not(.live-final)").forEach((node) => { if (!games.has(node.dataset.id)) node.classList.add("live-flash"); });
  }
  box.querySelectorAll(".live-game[data-id]").forEach((node) => {
    const level = liveCardZoom.get(node.dataset.id);
    if (level == null) return;
    node.dataset.cardZoom = String(level);
    const range = node.querySelector("input.live-card-range");
    if (range) { range.value = String(level); range.setAttribute("aria-valuenow", String(level)); }
  });
  liveWhoPlace();
  if (liveStandScroll && liveStandPick) {
    liveStandScroll = false;
    const row = box.querySelector(".live-stand-row.is-open");
    if (row) row.scrollIntoView({ block: "nearest" });
  }
}

const liveCardZoom = new Map();

function liveZoomLift(game) {
  const id = game && game.dataset.id;
  if (!id) return;
  if (liveCardZoom.has(id)) { liveCardZoom.delete(id); delete game.dataset.cardZoom; return; }
  const level = LIVE_ZOOM_MAX;
  if (level === liveZoom) return;
  liveCardZoom.set(id, level);
  game.dataset.cardZoom = String(level);
  const range = game.querySelector("input.live-card-range");
  if (range) { range.value = String(level); range.setAttribute("aria-valuenow", String(level)); }
}

function liveCardMove(game, box) {
  if (!game || !box) return;
  const level = Math.max(0, Math.min(LIVE_ZOOM_MAX, Math.round(Number(box.value) || 0)));
  box.setAttribute("aria-valuenow", String(level));
  game.dataset.cardZoom = String(level);
  if (game.dataset.id) liveCardZoom.set(game.dataset.id, level);
}

function liveCardSnap(game, box) {
  if (!game || !box) return;
  const level = Math.max(0, Math.min(LIVE_ZOOM_MAX, Math.round(Number(box.value) || 0)));
  box.value = String(level);
  box.setAttribute("aria-valuenow", String(level));
  if (level === liveZoom) { if (game.dataset.id) liveCardZoom.delete(game.dataset.id); delete game.dataset.cardZoom; return; }
  if (game.dataset.id) liveCardZoom.set(game.dataset.id, level);
  game.dataset.cardZoom = String(level);
}

const liveWhoOpen = new Set();
const liveWhoCache = new Map();

function liveWhoId(game, name) {
  return `${game}|${liveFold(name)}`;
}

function liveWhoHtml(data) {
  if (!data || (!data.line && !(data.stats || []).length && !data.span)) return `<p class="span">No history for this player yet.</p>`;
  const stats = (data.stats || []).map((stat) => `<span><b>${liveEsc(stat.label)}</b>${liveEsc(stat.value || "")}</span>`).join("");
  return `${data.line ? `<p>${liveEsc(data.line)}</p>` : ""}${data.span ? `<p class="span">${liveEsc(data.span)}</p>` : ""}${stats ? `<div class="log">${stats}</div>` : ""}`;
}

function liveWhoShow(button) {
  const game = button.closest(".live-game");
  const row = button.closest("tr");
  if (!game || !row || row.nextElementSibling && row.nextElementSibling.classList.contains("live-player-row")) return;
  const key = `${game.dataset.sport}|${liveFold(button.dataset.who)}`;
  const hold = document.createElement("tr");
  hold.className = `${row.className} live-player-row`.trim();
  const cell = document.createElement("td");
  cell.colSpan = row.children.length;
  const box = document.createElement("div");
  box.className = "live-player-hist";
  box.innerHTML = liveWhoCache.has(key) ? liveWhoHtml(liveWhoCache.get(key)) : `<p class="span">Reading the history.</p>`;
  cell.append(box);
  hold.append(cell);
  row.classList.add("live-open");
  row.after(hold);
  if (liveWhoCache.has(key) || liveWhoCache.has(`${key}|wait`)) return;
  liveWhoCache.set(`${key}|wait`, 1);
  fetch("/api/choose", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ list: "card", name: button.dataset.who, sport: game.dataset.sport }) }).then((res) => res.json()).then((data) => {
    liveWhoCache.set(key, data || {});
    liveWhoCache.delete(`${key}|wait`);
    document.querySelectorAll("button.live-name").forEach((node) => {
      const card = node.closest(".live-game");
      if (!card || `${card.dataset.sport}|${liveFold(node.dataset.who)}` !== key) return;
      const next = node.closest("tr") && node.closest("tr").nextElementSibling;
      const hist = next && next.querySelector(".live-player-hist");
      if (hist) hist.innerHTML = liveWhoHtml(data);
    });
  }).catch(() => { liveWhoCache.delete(`${key}|wait`); if (box.isConnected) box.innerHTML = `<p class="span">The history did not load.</p>`; });
}

function liveWhoPlace() {
  document.querySelectorAll("button.live-name").forEach((button) => {
    const game = button.closest(".live-game");
    if (game && liveWhoOpen.has(liveWhoId(game.dataset.id, button.dataset.who))) liveWhoShow(button);
  });
}

let liveFocusId = new URLSearchParams(location.search).get("game") || "";
let liveOnlyId = new URLSearchParams(location.search).get("only") === "1" ? liveFocusId : "";
let liveOnlyPinned = false;

function liveFocus(data) {
  if (!liveFocusId) return;
  const id = liveFocusId, find = () => document.querySelector(`.live-game[data-id="${CSS.escape(id)}"]`);
  liveFocusId = "";
  history.replaceState(null, "", location.pathname);
  if (!find() && !liveOnlyId) { liveSpanHeld = true; ["live", "next", "done", "tomorrow", "week"].some((span) => { if (liveSpan === span) return false; liveSpan = span; livePaint(data, true); return find(); }); }
  if (!find() && liveLeagues.size) { liveLeagues.clear(); livePaint(data, true); }
  const game = find();
  if (!game) return;
  game.open = true;
  game.scrollIntoView({ block: "start", behavior: "smooth" });
}

let liveLoading = null;

const livePurse = new Map();

function liveStakeCash(stake) {
  const bet = Math.round(Number(stake) * 100) / 100;
  if (!(bet > 0)) return "";
  const cash = Math.abs(bet - Math.round(bet)) < 0.005 ? String(Math.round(bet)) : bet.toFixed(2);
  return `Bet $${cash}`;
}

function liveWonCash(stake, odds) {
  const n = Number(String(odds || "").replace(/[−–]/g, "-").replace(/[+$,\s]/g, ""));
  const bet = Number(stake);
  if (!n || !(bet > 0)) return "";
  const won = Math.round(bet * (n < 0 ? 100 / -n : n / 100) * 100) / 100;
  const cash = Math.abs(won - Math.round(won)) < 0.005 ? String(Math.round(won)) : won.toFixed(2);
  return `Won $${cash}`;
}

let liveBook = [], liveBookReady = false;

function liveLegsFrom(mine) {
  liveBookReady = true;
  liveBook = Array.isArray(mine.parlays) ? mine.parlays : [];
  livePurse.clear();
  liveBook.forEach((row) => { if (row && row.id) livePurse.set(row.id, { stake: Number(row.stake) || 0, odds: row.lockedOdds || "" }); });
  liveLegs = liveBook.flatMap((row) => (row.legs || []).map((leg) => ({ ...leg, parlay: row.id, parlaySize: (row.legs || []).length, locked: !!row.locked })));
}

async function liveRecTake(anchor) {
  if (!anchor || anchor.dataset.taking) return;
  const url = new URL(anchor.href, location.origin);
  const label = url.searchParams.get("label") || "", market = url.searchParams.get("market") || "", match = url.searchParams.get("game") || "";
  const rec = liveRecs.find((row) => row.label === label && String(row.market || "") === market && row.match === match);
  if (!rec) return;
  anchor.dataset.taking = "1";
  try {
    if (!liveBookReady) {
      const got = await fetch("/api/parlays", { credentials: "same-origin" }).then((res) => res.ok ? res.json() : null).catch(() => null);
      if (!got) return;
      liveLegsFrom(got);
    }
    const same = (leg) => leg && leg.label === rec.label && String(leg.market || "") === String(rec.market || "") && leg.match === rec.match;
    if (liveBook.some((row) => (row.legs || []).some(same))) return;
    const leg = { label: rec.label, odds: rec.odds, match: rec.match, kickoff: rec.kickoff || "", market: rec.market || "" };
    const list = [{ id: `p${Date.now()}`, at: Date.now(), stake: 5, legs: [leg], picks: [] }, ...liveBook].slice(0, 20);
    const res = await fetch("/api/parlays", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ parlays: list }) });
    if (!res.ok) return;
    const data = await res.json().catch(() => null);
    const saved = data && Array.isArray(data.parlays) ? data.parlays : list;
    liveLegsFrom({ parlays: saved });
    try { localStorage.setItem("pod-saved-parlays", JSON.stringify(saved.slice(0, 20))); } catch (error) {}
    liveBetN = saved.length;
    liveBetBadge();
    if (liveLast) livePaint(liveLast, true);
  } finally {
    if (anchor.isConnected) delete anchor.dataset.taking;
  }
}

async function liveLoad() {
  if (liveLoading) return liveLoading;
  liveLoading = liveFetch().finally(() => { liveLoading = null; });
  return liveLoading;
}

function liveTrackPoll() {
  if (livePoll) { clearInterval(livePoll); livePoll = null; }
  if (liveTrackOn) livePoll = setInterval(() => { if (document.visibilityState === "visible") liveLoad(); }, 20000);
}

function liveTrackSet(on) {
  liveTrackOn = !!on;
  liveTrackPoll();
  Promise.resolve(liveLoading).finally(() => liveLoad());
}

let liveParlayAt = 0;
let liveParlayBusy = false;

function liveParlayJob() {
  if (liveParlayBusy) return null;
  if (liveBookReady && Date.now() - liveParlayAt < 3 * 60 * 1000) return null;
  liveParlayBusy = true;
  const job = fetch("/api/parlays", { credentials: "same-origin", signal: AbortSignal.timeout(8000) }).then((reply) => (reply.ok ? reply.json() : null)).catch(() => null);
  job.then((mine) => { if (mine) liveParlayAt = Date.now(); }).finally(() => { liveParlayBusy = false; });
  return job;
}

let liveMiss = 0;
async function liveFetch(again) {
  const legsJob = liveParlayJob();
  if (legsJob) legsJob.then((mine) => { if (mine) { liveLegsFrom(mine); if (liveLast) livePaint(liveLast, true); } });
  const topJob = fetch("/api/top-picks", { credentials: "same-origin", signal: AbortSignal.timeout(8000) }).then((reply) => (reply.ok ? reply.json() : null)).catch(() => null);
  try {
    const track = liveTrackOn;
    const res = await fetch(track ? "/api/live?all=1" : "/api/live?all=1&list=1", { credentials: "same-origin", signal: AbortSignal.timeout(track ? 25000 : 12000) });
    if (res.status === 401) { document.getElementById("live").innerHTML = `<p class="live-note">Sign in on <a href="/">Parlay of the Day</a> to see live games.</p>`; return; }
    if (!res.ok) throw new Error(`live ${res.status}`);
    const data = await res.json();
    const mine = await Promise.race([legsJob, new Promise((resolve) => setTimeout(() => resolve(null), 200))]);
    if (mine) liveLegsFrom(mine);
    const top = await topJob;
    if (top && Array.isArray(top.picks)) {
      liveTopKeys = new Set(top.picks.map(liveRecKey));
      ["golden", "silver", "bronze"].forEach((spot) => { if (top[spot]) liveTopKeys.add(liveRecKey(top[spot])); });
    }
    liveTickets = data.tickets || {};
    if (typeof tagStackPayReady === "function" && !tagStackPayReady() && typeof tagStackPayFill === "function") {
      const history = (data.tally && data.tally.history) || [];
      tagStackPayFill(history);
      if (typeof edgeStyleFill === "function") edgeStyleFill(history);
    }
    liveRecs = data.recs || [];
    if (liveOnlyId) {
      liveSpan = "live";
      liveSpanHeld = true;
      liveSpanChosen = true;
      if (!liveOnlyPinned) { liveZoom = LIVE_ZOOM_MAX; liveOnlyPinned = true; }
    }
    if (track !== liveTrackOn) return liveFetch(again);
    livePaint(data);
    liveFocus(data);
    liveMiss = 0;
    if (!mine) legsJob.then((got) => { if (!got || !liveLast) return; liveLegsFrom(got); livePaint(liveLast, true); });
  } catch (error) {
    if (!again) return liveFetch(true);
    liveMiss += 1;
    console.log("[live] could not load", error);
    if (!liveLast && liveMiss < 4) { setTimeout(() => { if (!liveLast) liveLoad(); }, 3000); return; }
    if (!liveLast) document.getElementById("live").innerHTML = `<p class="live-note">Could not reach the live feed. Trying again.</p>`;
  }
}

document.addEventListener("toggle", (event) => {
  const game = event.target.closest && event.target.closest(".live-game");
  if (!game) return;
  if (game.open) liveOpen.add(game.dataset.id); else liveOpen.delete(game.dataset.id);
  try { localStorage.setItem("liveOpen", JSON.stringify([...liveOpen].slice(-40))); } catch (error) { console.log("[live] could not keep open games", error); }
}, true);

document.getElementById("live").addEventListener("change", (event) => {
  const kind = event.target.dataset && event.target.dataset.card, game = kind && event.target.closest(".live-game");
  if (!game) return;
  if (event.target.checked) liveCard[kind].add(game.dataset.id); else liveCard[kind].delete(game.dataset.id);
  if (!liveCardClass[kind]) return;
  game.classList.toggle(liveCardClass[kind], event.target.checked);
  try { localStorage.setItem(`liveCard-${kind}`, JSON.stringify([...liveCard[kind]].slice(-40))); } catch (error) { console.log("[live] could not keep the card filter", kind, error); }
});

document.body.classList.remove("live-mine-games");
liveZoomApply(liveZoom);
document.getElementById("live").addEventListener("pointerdown", (event) => {
  const zoom = event.target.closest && event.target.closest(".live-zoom");
  if (!zoom || zoom.classList.contains("live-card-zoom")) return;
  liveZoomDrag = true;
});
const liveZoomEnd = (event) => {
  const cardRange = event.target && event.target.matches && event.target.matches("input.live-card-range");
  if (cardRange) { liveCardSnap(cardRange.closest(".live-game"), cardRange); return; }
  const fromTop = event.target && event.target.matches && event.target.matches("input.live-zoom-range");
  if (!fromTop && !liveZoomDrag) return;
  const box = fromTop ? event.target : document.querySelector("#live input.live-zoom-range");
  liveZoomDrag = false;
  if (!box) return;
  const snapped = Math.max(0, Math.min(LIVE_ZOOM_MAX, Math.round(Number(box.value) || 0)));
  box.value = String(snapped);
  box.setAttribute("aria-valuenow", String(snapped));
  liveZoomApply(snapped, { master: true });
};
const liveDragStop = (event) => { liveZoomEnd(event); livePaintFlush(); };
document.getElementById("live").addEventListener("pointerup", liveDragStop);
document.getElementById("live").addEventListener("pointercancel", liveDragStop);
document.getElementById("live").addEventListener("lostpointercapture", liveDragStop);
document.getElementById("live").addEventListener("input", (event) => {
  if (event.target.matches("input.live-card-range")) { liveCardMove(event.target.closest(".live-game"), event.target); return; }
  if (!event.target.matches("input.live-zoom-range")) return;
  liveZoomDrag = true;
  const level = Math.max(0, Math.min(LIVE_ZOOM_MAX, Math.round(Number(event.target.value) || 0)));
  event.target.setAttribute("aria-valuenow", String(level));
  liveZoomApply(level, { quiet: true, master: true });
});
document.getElementById("live").addEventListener("change", (event) => {
  if (event.target.matches("input.live-card-range")) { liveCardSnap(event.target.closest(".live-game"), event.target); return; }
  if (event.target.matches("input.live-zoom-range")) {
    liveZoomEnd(event);
    return;
  }
  if (event.target.matches("input.live-stand-box")) {
    liveStandSort = event.target.checked ? (event.target.dataset.stand || "") : "";
    try {
      if (liveStandSort) localStorage.setItem("liveStandSort", liveStandSort);
      else localStorage.removeItem("liveStandSort");
      localStorage.removeItem("liveDivision");
    } catch (error) {}
    if (liveLast) livePaint(liveLast, true);
    return;
  }
  if (!event.target.matches("input.live-mine-box")) return;
  liveOnlyMine = event.target.checked;
  try { localStorage.setItem("liveOnlyMine", liveOnlyMine ? "1" : "0"); } catch (error) {}
  if (liveLast) livePaint(liveLast, true);
});

document.getElementById("live").addEventListener("toggle", (event) => {
  if (event.target.classList && event.target.classList.contains("live-filter-fold")) liveFiltersOpen = event.target.open;
}, true);

document.getElementById("live").addEventListener("click", (event) => {
  if (event.target.closest("[data-live-cast]")) { event.preventDefault(); liveTrackSet(!liveTrackOn); return; }
  if (event.target.closest("[data-live-track]")) { event.preventDefault(); if (window.liveShotOpen) liveShotOpen(); return; }
  const standLine = event.target.closest(".live-stand-line");
  if (standLine) {
    event.preventDefault();
    const key = standLine.dataset.stand || "";
    liveStandPick = liveStandPick === key ? "" : key;
    liveStandScroll = !!liveStandPick;
    if (liveLast) livePaint(liveLast, true);
    return;
  }
  const recLeg = event.target.closest(".live-mine.live-rec a.live-mine-leg");
  if (recLeg) { event.preventDefault(); liveRecTake(recLeg); return; }
  if (event.target.closest("[data-live-clear]")) { liveFiltersClear(); return; }
  if (event.target.closest(".live-card-zoom")) { event.preventDefault(); event.stopPropagation(); return; }
  const who = event.target.closest("button.live-name");
  if (who) {
    const game = who.closest(".live-game"), row = who.closest("tr"), id = game && liveWhoId(game.dataset.id, who.dataset.who);
    const next = row && row.nextElementSibling;
    if (next && next.classList.contains("live-player-row")) { next.remove(); if (row) row.classList.remove("live-open"); liveWhoOpen.delete(id); return; }
    if (id) liveWhoOpen.add(id);
    liveWhoShow(who);
    return;
  }
  const recJump = event.target.closest("[data-rec-jump]");
  if (recJump) {
    event.preventDefault();
    const game = recJump.closest(".live-game");
    if (!game || !game.dataset.id) return;
    const now = liveCardZoom.has(game.dataset.id) ? liveCardZoom.get(game.dataset.id) : liveZoom;
    const level = Math.min(LIVE_ZOOM_MAX, Math.max(now + 1, 3));
    liveCardZoom.set(game.dataset.id, level);
    game.dataset.cardZoom = String(level);
    const range = game.querySelector("input.live-card-range");
    if (range) { range.value = String(level); range.setAttribute("aria-valuenow", String(level)); }
    return;
  }
  const recTag = event.target.closest("[data-rec-open]");
  if (recTag) {
    const id = recTag.dataset.recOpen;
    if (liveRecOpen.has(id)) liveRecOpen.delete(id); else liveRecOpen.add(id);
    if (liveLast) livePaint(liveLast, true);
    return;
  }
  const lifted = liveZoom === 0 && event.target.closest(".live-game");
  if (lifted && !event.target.closest("a, button, input, label")) {
    event.preventDefault();
    liveZoomLift(lifted);
    return;
  }
  const span = event.target.closest("[data-week]");
  if (span) {
    liveOnlyId = "";
    liveSpan = span.dataset.week;
    liveSpanHeld = true;
    liveSpanChosen = true;
    liveSpanPinned = true;
    try { localStorage.setItem("liveSpan", liveSpan); } catch (error) { console.log("[live] could not keep this week", error); }
    if (liveLast) livePaint(liveLast, true);
    return;
  }
  const card = event.target.closest(".live-soon"), go = card && !card.closest(".live-stand-row") && !event.target.closest("a, button, .live-card-zoom") && card.querySelector("a.live-week-game");
  if (go) { window.location.href = go.href; return; }
  const page = event.target.closest("a.live-open");
  if (page) { event.preventDefault(); window.location.href = page.href; return; }
  const stats = event.target.closest(".live-game > summary .live-stats");
  if (stats) { event.preventDefault(); stats.closest(".live-game").open = !stats.closest(".live-game").open; return; }
  const chip = event.target.closest("[data-league]");
  if (!chip) return;
  const sport = chip.dataset.league;
  if (!sport) liveLeagues.clear(); else if (liveLeagues.has(sport)) liveLeagues.delete(sport); else liveLeagues.add(sport);
  try { localStorage.setItem("liveLeagues", JSON.stringify([...liveLeagues])); } catch (error) { console.log("[live] could not keep leagues", error); }
  if (liveLast) livePaint(liveLast, true);
});
fetch("/api/me", { credentials: "same-origin" }).then((res) => (res.ok ? res.json() : null)).then((me) => { const name = me && me.member && me.member.name; if (name) document.getElementById("live-profile").dataset.name = name; }).catch((error) => console.log("[live] could not load profile name", error));
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") liveLoad(); });
liveLoad();
