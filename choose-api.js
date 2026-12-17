/** Build a bet on the website. Same rules as the local desk. */

const { spawn } = require("child_process");
const { addSway } = require("./sway-api"); const { onePick, markPlayer, whyPlayer } = require("./single-find"); const { onesList } = require("./ones-find"); const { playerNames, nameBook, playerClub, teamRoster, outList } = require("./who-api"); const { gameRead } = require("./game-read");
const fewMemo = new Map();
const FEW_MEMO_MAX = 40;
const LAST_PROPS_MAX = 80;

function trimMap(map, max, ttlMs) {
  const now = Date.now();
  if (ttlMs) {
    for (const [key, row] of map) {
      if (row && row.at != null && now - row.at > ttlMs) map.delete(key);
    }
  }
  while (map.size > max) {
    const first = map.keys().next().value;
    if (first == null) break;
    map.delete(first);
  }
}

function cacheStats() {
  return { fewMemo: fewMemo.size, lastProps: lastProps.size };
}

function tdLockList(body) {
  const rows = Array.isArray(body.rows) ? body.rows.slice(0, 80) : [];
  const roll = Math.round(Number(body.roll) * 100) / 100;
  const bank = Number.isFinite(roll) && roll > 0 && roll <= 1000000 ? roll : 100;
  const key = `edge|${bank}|` + rows.map((row) => `${row && row.name}|${row && row.odds}|${(row && row.match) || ""}`).join("~");
  const hit = fewMemo.get(key);
  if (hit && Date.now() - hit.at < 10 * 60 * 1000) {
    require("./td-log").noteParlays(hit.data).catch(() => {});
    return Promise.resolve(hit.data);
  }
  return new Promise((resolve) => {
    const child = spawn("python3", ["-m", "nfl_bets.td_lock"], { cwd: __dirname });
    let out = "";
    const timer = setTimeout(() => child.kill(), 90000);
    child.stdout.on("data", (buf) => { out += buf; });
    child.on("close", () => {
      clearTimeout(timer);
      try {
        const data = JSON.parse(out);
        if (!data.miss) {
          fewMemo.set(key, { at: Date.now(), data });
          trimMap(fewMemo, FEW_MEMO_MAX, 15 * 60 * 1000);
        }
        require("./td-log").noteParlays(data).catch((error) => console.error("td parlay note failed:", error));
        resolve(data);
      } catch (parseError) { resolve({ roll: bank, twos: [], threes: [] }); }
    });
    child.stdin.write(JSON.stringify({ rows, roll: bank }));
    child.stdin.end();
  });
}

function fewList(body) {
  const rows = Array.isArray(body.rows) ? body.rows.slice(0, 80) : [];
  const key = `edge|` + rows.map((row) => `${row && row.name}|${row && row.odds}|${(row && row.match) || ""}`).join("~");
  const hit = fewMemo.get(key);
  if (hit && Date.now() - hit.at < 10 * 60 * 1000) {
    require("./td-log").noteSingles(hit.data && hit.data.picks).catch(() => {});
    return Promise.resolve(hit.data);
  }
  return new Promise((resolve) => {
    const child = spawn("python3", ["-m", "nfl_bets.td_few"], { cwd: __dirname });
    let out = "";
    const timer = setTimeout(() => child.kill(), 90000);
    child.stdout.on("data", (buf) => { out += buf; });
    child.on("close", () => {
      clearTimeout(timer);
      try {
        const data = JSON.parse(out);
        fewMemo.set(key, { at: Date.now(), data });
        trimMap(fewMemo, FEW_MEMO_MAX, 15 * 60 * 1000);
        require("./td-log").noteSingles(data && data.picks).catch((error) => console.error("td note failed:", error));
        resolve(data);
      } catch (parseError) { resolve({ picks: [] }); }
    });
    child.stdin.write(JSON.stringify({ rows }));
    child.stdin.end();
  });
}
const AK = "FhMFpcPWXMeyZxOx";
const GOLF_ON = false; // Same switch as GOLF_ON in index.html and _GOLF_ON in fanduel.py. pga-board.js stays.
const SPORTS = ["NFL", "MLB", "NBA", "NHL", "WNBA"].concat(GOLF_ON ? ["PGA"] : []);
function propFamily(leg) {
  const market = String(leg.market || "");
  let source = market.split(" - ").pop();
  if (/^game specials/i.test(market)) source = String(leg.runner || "").slice(who(leg).length);
  const scope = (market.toLowerCase().match(/\b(\d+(?:st|nd|rd|th)\s+drive)\b/) || [])[1] || "";
  let text = `${scope} ${source}`.toLowerCase().replace(/\([^)]*\)/g, " ").replace(/\b(alt|alternate)\b/g, " ").replace(/\d+(?:\.\d+)?\s*\+/g, " ").replace(/\b(player to record|player to score|player to hit|to record|to score|to hit|a|an|the)\b/g, " ").replace(/\byds\b/g, "yards").replace(/\btds\b/g, "touchdowns").replace(/\btd\b/g, "touchdown").replace(/\bpts\b/g, "points").replace(/\breb\b/g, "rebounds").replace(/\bast\b/g, "assists").replace(/[^a-z0-9+ ]/g, " ").replace(/\s+/g, " ").trim().replace(/^(record|score)\s+/, "");
  if (text === "hit") text = "hits";
  else if (text.endsWith(" hit")) text = `${text.slice(0, -3)}hits`;
  return /^(popular|passing|receiving|rushing)$/.test(text) ? "" : text;
}
const SKIP = ["spread", "moneyline", "money line", "puck line", "puckline", "run line", "handicap", "total", "alternate total", "alt total", "team to score", "correct score", "exact score", "winning margin", "final score", "first pitch", "pitch result", "kicking"];
const AIM = { safe: -200, good: -100 }; let payGoal = 0, betStake = 5;
const UNITS = ["shots on goal", "receiving yards", "rushing yards", "passing yards", "receptions", "rebounds", "strikeouts", "assists", "puck line", "run line", "saves", "points", "goals", "shots", "made threes", "threes", "spread", "yards"];

function americanDecimal(odds) { const n = Number(odds); if (!n) throw new Error("odds cannot be 0"); return n > 0 ? 1 + n / 100 : 1 + 100 / Math.abs(n); }
function impliedProb(odds) { const n = Number(odds); return n < 0 ? Math.abs(n) / (Math.abs(n) + 100) : 100 / (n + 100); }
function fromDecimal(decimal) { if (decimal <= 1) return null; if (decimal >= 2) return Math.round((decimal - 1) * 100); return Math.round(-100 / (decimal - 1)); }
function who(leg) { return String(leg.runner || leg.label || "").split(/\d/)[0].replace(/\s+(over|under)\b.*$/i, "").trim().toLowerCase(); }

function pinOf(token) {
  const [name, size, word] = String(token || "").toLowerCase().split("|");
  return { name: name.trim(), size: Number(size), word: (word || "").trim() };
}

function pinRank(leg, want) {
  const text = `${leg.market || ""} ${leg.label || ""}`.toLowerCase();
  const miss = want.word && !text.includes(want.word) ? 1000 : 0;
  return miss + Math.abs(sizeOf(leg) - (want.size || sizeOf(leg)));
}

function etParts(date) {
  return Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric",
    hour: "numeric", minute: "2-digit", hour12: true,
  }).formatToParts(date).map((part) => [part.type, part.value]));
}

function etKey(date) {
  const bag = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(date).map((part) => [part.type, part.value]));
  return `${bag.year}-${bag.month}-${bag.day}`;
}

function inWindow(iso, span, sport) {
  const kick = Date.parse(iso || "");
  if (!Number.isFinite(kick)) return false;
  if (GOLF_ON && sport === "PGA" && kick > Date.now() - 5 * 24 * 60 * 60 * 1000) return true;
  if (kick <= Date.now()) return false;
  const kickDay = etKey(new Date(kick));
  const nowDay = etKey(new Date());
  if (span !== "week") return kickDay === nowDay;
  return kickDay <= etKey(new Date(Date.now() + 14 * 24 * 60 * 60 * 1000));
}

function clock(iso) {
  const bag = etParts(new Date(iso));
  if (!bag.weekday) return "";
  return `${bag.weekday} ${bag.month} ${bag.day}, ${bag.hour}:${bag.minute} ${bag.dayPeriod} ET`;
}

function place(game) {
  const match = String(game.match || "");
  if (!match.includes(" @ ")) return match;
  const [away, home] = match.split(" @ ");
  return `${away.trim()} at ${home.trim()}`;
}

function comboSay(text) {
  const low = String(text || "").toLowerCase().replace(/\byds\b/g, "yards");
  if (low.includes("passing + rushing")) return "passing + rushing yards";
  if (low.includes("rushing + receiving")) return "rushing + receiving yards";
  return "";
}

function kindOf(market) {
  const text = market.toLowerCase();
  if (comboSay(text)) return "";
  if (text.includes("reception")) return "receptions";
  if (text.includes("rush")) return "rushing";
  if (text.includes("pass")) return "passing";
  if (text.includes("receiv")) return "receiving";
  return "";
}

function unitOf(text) {
  return comboSay(text) || UNITS.find((word) => new RegExp(`\\b${word}\\b`).test(text)) || "";
}

function legLabel(market, runner) {
  if (["over", "under"].includes(runner.toLowerCase()) || ["over", "unde"].includes(runner.slice(0, 4).toLowerCase())) {
    return `${market}: ${runner}`;
  }
  let text = runner.trim();
  const kind = kindOf(market);
  if (kind && !text.toLowerCase().includes(kind) && /\by(?:ar)?ds?\b/i.test(text)) {
    text = text.replace(/\by(?:ar)?ds?\b/i, `${kind} yards`);
  }
  let norm = market.replace(/\byds\b/ig, "yards").replace(/puckline/ig, "puck line");
  const low = norm.toLowerCase();
  const scope = (low.match(/^(1st|2nd|3rd|4th)\s+(period|half|quarter)/) || [])[0] || "";
  const unit = unitOf(low);
  if (/^\d+(?:\.\d+)?\+$/.test(text)) {
    let whoName = (scope ? norm.slice(scope.length) : norm).replace(/\b(alt|alternate)\b/ig, " ");
    if (unit) whoName = whoName.replace(new RegExp(`\\b${unit.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i"), " ");
    whoName = whoName.replace(/[-:]/g, " ").split(/\s+/).filter(Boolean).join(" ");
    text = [whoName, text, unit].filter(Boolean).join(" ");
  } else if (unit && !text.toLowerCase().includes(unit)) {
    if (comboSay(unit)) text = text.replace(/\s+y(?:ar)?ds?\b/ig, " ").replace(/\s+/g, " ").trim();
    const count = !/\d/.test(text) ? ((norm.match(/\d+(?:\.\d+)?\+/) || [])[0] || "") : "";
    text = [text, count, unit].filter(Boolean).join(" ");
  }
  if (scope && !text.toLowerCase().includes(scope)) text = `${text}, ${scope}`;
  return text.split(/\s+/).filter(Boolean).join(" ");
}

async function eventPage(id, tab) {
  const url = `https://sbapi.nj.sportsbook.fanduel.com/api/event-page?eventId=${encodeURIComponent(id)}&tab=${encodeURIComponent(tab)}&_ak=${AK}&timezone=America/New_York`;
  const response = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
      Accept: "application/json,text/plain,*/*",
      Referer: "https://sportsbook.fanduel.com/",
    },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

function parseLegs(id, data) {
  const attachments = data.attachments || {};
  const markets = attachments.markets || {};
  const live = Object.values(attachments.events || {}).some((event) => event && String(event.eventId || "") === String(id) && event.inPlay);
  const rows = [];
  Object.values(markets).forEach((market) => {
    if (!market || String(market.eventId || "") !== String(id)) return;
    if (String(market.marketStatus || "OPEN").toUpperCase() !== "OPEN") return;
    const name = String(market.marketName || "");
    if (["Regular Season", "Playoff", "Drive 1"].some((skip) => name.includes(skip))) return;
    (market.runners || []).forEach((runner) => {
      const raw = (((runner.winRunnerOdds || {}).americanDisplayOdds || {}).americanOdds);
      const odds = Number.parseInt(raw, 10);
      if (String(runner.runnerStatus || "ACTIVE").toUpperCase() !== "ACTIVE" || !Number.isFinite(odds) || odds < -2000 || (odds > 5000 && !/to score [23]\+ touchdowns/i.test(name))) return;
      const runnerName = String(runner.runnerName || "").trim(), mark = Number(runner.handicap), bare = Number.isFinite(mark) && mark !== 0 && !/\d/.test(runnerName), num = bare ? (mark > 0 ? `+${mark}` : String(mark)) : "", shown = bare && /(?:^|\s)(over|under)$/i.test(runnerName) ? `${runnerName} ${Math.abs(mark)}` : bare && /spread|handicap|puck line|run line/i.test(name) ? `${runnerName} ${num}` : runnerName;
      rows.push({ market: name, runner: shown, label: legLabel(name, shown), odds });
    });
  });
  return { rows, live };
}

function propTabs(layout) {
  const tabs = (layout && layout.tabs) || {};
  const words = ["prop", "point", "three", "rebound", "assist", "goal", "shot", "batter", "pitcher", "scorer", "hit", "combo"];
  const slugs = [];
  ((layout && layout.tabsDisplayOrder) || []).forEach((id) => {
    const low = String((tabs[id] || {}).title || "").toLowerCase();
    if (!words.some((word) => low.includes(word))) return;
    if (["quarter", "half", "period", "margin", "same game"].some((word) => low.includes(word)) && !low.includes("prop") && !low.includes("player")) return;
    const slug = low.replace(/™/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    if (slug && !slugs.includes(slug)) slugs.push(slug);
  });
  return slugs;
}

function playerOpen(id, data) {
  const markets = (data && data.attachments && data.attachments.markets) || {};
  return Object.values(markets).some((market) => {
    if (!market || String(market.eventId || "") !== String(id)) return false;
    if (String(market.marketStatus || "OPEN").toUpperCase() !== "OPEN") return false;
    const name = String(market.marketName || "");
    return / - /.test(name) || /touchdown scorer|shots on goal/i.test(name);
  });
}

async function propsPosted(id) {
  const page = await eventPage(id, "popular");
  if (playerOpen(id, page)) return true;
  const tabs = propTabs((page && page.layout) || {});
  if (!tabs.length) return false;
  return playerOpen(id, await eventPage(id, tabs[0]));
}

function pgaKeep(name) {
  const low = String(name || "").toLowerCase();
  return low === "win only" || low === "top 5" || low === "top 10" || low === "top 20" || low.startsWith("3 ball") || low.includes("matchbet");
}

function pgaSay(name, runner) {
  const low = String(name || "").toLowerCase();
  if (low === "win only") return `${runner} to win the tournament`;
  if (low === "top 5" || low === "top 10" || low === "top 20") return `${runner} ${low}`;
  if (low.startsWith("3 ball")) return `${runner} to win the 3-ball`;
  return `${runner} to win the match`;
}

async function pgaOffer(game) {
  const url = `https://sbapi.nj.sportsbook.fanduel.com/api/content-managed-page?page=SPORT&eventTypeId=3&pbHorizontal=false&_ak=${AK}&timezone=America/New_York`;
  const response = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36", Accept: "application/json,text/plain,*/*", Referer: "https://sportsbook.fanduel.com/" } });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const data = await response.json();
  const attachments = data.attachments || {};
  const title = String(game.match || "").toLowerCase();
  const ids = new Set([String(game.id || "")]);
  Object.values(attachments.events || {}).forEach((event) => {
    if (!event) return;
    const comp = (attachments.competitions || {})[String(event.competitionId || "")] || {};
    const name = String(comp.name || event.name || "").toLowerCase();
    if (name && (name === title || title.includes(name) || name.includes(title))) ids.add(String(event.eventId || ""));
  });
  const rows = [];
  const seen = new Set();
  Object.values(attachments.markets || {}).forEach((market) => {
    if (!market || !ids.has(String(market.eventId || ""))) return;
    if (String(market.marketStatus || "OPEN").toUpperCase() !== "OPEN") return;
    const name = String(market.marketName || "");
    if (!pgaKeep(name)) return;
    (market.runners || []).forEach((runner) => {
      const odds = Number.parseInt((((runner.winRunnerOdds || {}).americanDisplayOdds || {}).americanOdds), 10);
      const runnerName = String(runner.runnerName || "").trim();
      if (String(runner.runnerStatus || "ACTIVE").toUpperCase() !== "ACTIVE" || !runnerName || !Number.isFinite(odds) || odds < -2000 || odds > 5000) return;
      const key = `${name}|${runnerName}|${odds}`;
      if (seen.has(key)) return;
      seen.add(key);
      rows.push({ market: name, runner: runnerName, label: pgaSay(name, runnerName), odds });
    });
  });
  return { rows, live: false };
}

const lastProps = new Map();

function logPrices(game, rows) {
  if (!game || !rows || !rows.length) return;
  try { require("./price-log").note(game, rows); } catch (error) { console.error("price log failed:", error); return; }
  const match = String(game.match || "a game");
  require("./data-monitor").mark("prices", true, `${rows.length} prices on ${match}.`);
}

function rememberProps(id, rows) {
  if (!id || !rows.length) return;
  lastProps.set(id, rows);
  trimMap(lastProps, LAST_PROPS_MAX);
  try {
    const { kv } = require("./live-recs");
    kv("", { method: "POST", prefer: "resolution=merge-duplicates,return=minimal", body: { k: `bets/props/${id}`, v: { at: Date.now(), rows } } }).catch(() => {});
  } catch (error) {}
}

async function keptProps(id) {
  if (!id) return [];
  if (lastProps.has(id)) return lastProps.get(id);
  try {
    const { kv } = require("./live-recs");
    const found = await kv(`?k=eq.${encodeURIComponent(`bets/props/${id}`)}&select=v`);
    const rows = found && found[0] && found[0].v && found[0].v.rows;
    if (Array.isArray(rows) && rows.length) { lastProps.set(id, rows); return rows; }
  } catch (error) {}
  return [];
}

async function offerLegs(game) {
  if (GOLF_ON && game.sport === "PGA") {
    const got = await pgaOffer(game);
    logPrices(game, got.rows);
    return got;
  }
  if (Array.isArray(game.props) && game.props.length) {
    const rows = game.props.filter((leg) => leg && typeof leg === "object");
    logPrices(game, rows);
    return { rows, live: !!game.live };
  }
  const first = await eventPage(game.id, "popular");
  const pages = [first];
  const extra = await Promise.all(propTabs(first.layout).map((tab) => eventPage(game.id, tab).catch(() => null)));
  extra.forEach((page) => { if (page) pages.push(page); });
  const rows = [];
  const seen = new Set();
  let live = false;
  pages.forEach((page) => {
    const parsed = parseLegs(game.id, page);
    live = live || parsed.live;
    parsed.rows.forEach((row) => {
      const key = `${row.market}|${row.runner}|${row.odds}`;
      if (seen.has(key)) return;
      seen.add(key);
      rows.push(row);
    });
  });
  if (String(game.sport || "").toUpperCase() === "NFL") {
    const extra = await comboLegs(game.id).catch(() => []);
    extra.forEach((row) => {
      const key = `${row.market}|${row.runner}|${row.odds}`;
      if (seen.has(key)) return;
      seen.add(key);
      rows.push(row);
    });
  }
  const id = String(game.id || "");
  const started = Date.parse(game.kickoff || "") <= Date.now();
  if (rows.length) {
    const prev = lastProps.get(id) || [];
    const use = started && prev.length > rows.length ? prev : rows;
    if (use === rows) { rememberProps(id, rows); logPrices(game, rows); }
    return { rows: use, live };
  }
  if (started) {
    const kept = await keptProps(id);
    if (kept.length) return { rows: kept, live: true };
  }
  return { rows, live };
}

const FD_HEAD = {
  "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
  Accept: "application/json",
  "Content-Type": "application/json",
  Referer: "https://sportsbook.fanduel.com/",
  Origin: "https://sportsbook.fanduel.com",
  "x-sportsbook-region": "NJ",
  "x-application": AK,
};

async function comboLegs(id) {
  const types = ["PLAYER_X_PASSING_+_RUSHING_YARDS", "PLAYER_X_ALT_PASSING_+_RUSHING_YARDS"];
  const found = await fetch("https://scan.nj.sportsbook.fanduel.com/api/sports/navigation/facet/v1.0/search", {
    method: "POST",
    headers: FD_HEAD,
    body: JSON.stringify({
      filter: { marketTypes: types, eventIds: [Number(id)], productTypes: ["SPORTSBOOK"], contentGroup: { language: "en", regionCode: "NAMERICA" }, attachments: ["MARKET"] },
      facets: [{ type: "MARKET" }],
      currencyCode: "USD",
    }),
  }).then((response) => (response.ok ? response.json() : null));
  const markets = Object.values((found && found.attachments && found.attachments.sportsBookMarkets) || {}).filter((market) => types.includes(market.marketType) && String(market.marketStatus || "OPEN").toUpperCase() === "OPEN");
  if (!markets.length) return [];
  const prices = await fetch("https://smp.nj.sportsbook.fanduel.com/api/sports/fixedodds/readonly/v1/getMarketPrices", {
    method: "POST",
    headers: FD_HEAD,
    body: JSON.stringify({ marketIds: markets.map((market) => market.marketId) }),
  }).then((response) => (response.ok ? response.json() : []));
  const byId = new Map((Array.isArray(prices) ? prices : []).map((row) => [String(row.marketId), row]));
  const rows = [];
  markets.forEach((market) => {
    const priced = byId.get(String(market.marketId));
    const oddsOf = new Map(((priced && priced.runnerDetails) || []).map((row) => [String(row.selectionId), row]));
    (market.runners || []).forEach((runner) => {
      const detail = oddsOf.get(String(runner.selectionId));
      const odds = Number.parseInt(detail && detail.winRunnerOdds && detail.winRunnerOdds.americanDisplayOdds && detail.winRunnerOdds.americanDisplayOdds.americanOdds, 10);
      if (String((detail && detail.runnerStatus) || runner.runnerStatus || "ACTIVE").toUpperCase() !== "ACTIVE" || !Number.isFinite(odds) || odds < -2000 || odds > 5000) return;
      const runnerName = String(runner.runnerName || "").trim();
      const mark = Number((detail && detail.handicap) || runner.handicap);
      const bare = Number.isFinite(mark) && mark !== 0 && !/\d/.test(runnerName);
      const shown = bare && /(?:^|\s)(over|under)$/i.test(runnerName) ? `${runnerName} ${Math.abs(mark)}` : runnerName;
      const name = String(market.marketName || "");
      rows.push({ market: name, runner: shown, label: legLabel(name, shown), odds });
    });
  });
  return rows;
}

function teamLeg(leg, game) {
  const blob = `${leg.runner || ""} ${leg.label || ""}`.toLowerCase();
  return String(game.match || "").split(" @ ").some((part) => { const team = part.split("(")[0].trim().toLowerCase(); const nick = team.split(/\s+/).pop(); return (team && blob.includes(team)) || (nick.length > 3 && blob.includes(nick)); });
}

function fits(leg, kind) {
  const text = `${leg.market || ""} ${leg.runner || ""} ${leg.label || ""}`.toLowerCase();
  const runner = String(leg.runner || "").trim().toLowerCase();
  if (SKIP.some((skip) => text.includes(skip)) || /\d+\s*-\s*\d+/.test(runner) || runner === "yes" || runner === "no" || runner.endsWith(" over") || runner.endsWith(" under")) return false;
  if (text.includes("?") || text.includes("combine") || text.includes("either")) return false;
  if (!/\d/.test(text) && !text.includes("to record a hit") && !text.includes("to score") && !text.includes("scorer") && !text.includes("touchdown")) return false;
  const name = who(leg);
  if (!name || name === "over" || name === "under") return false;
  if (kind === "any" || kind === "list") return true;
  return propFamily(leg) === kind;
}

function receivingYards(leg) {
  const text = `${leg.market || ""} ${leg.label || ""}`.toLowerCase();
  return text.includes("receiving") && text.includes("yard");
}

function sizeOf(leg) {
  const match = `${leg.runner || ""} ${leg.label || ""}`.match(/(\d+(?:\.\d+)?)/);
  return match ? Number(match[1]) : 999;
}

function catchesToYards(legs, band) {
  const kept = [];
  const seen = new Set();
  band.forEach((leg) => {
    const text = `${leg.market || ""} ${leg.label || ""}`.toLowerCase();
    let chosen = leg;
    if (text.includes("reception") && !text.includes("yard")) {
      const name = who(leg);
      const pool = legs.filter((row) => receivingYards(row) && who(row) === name);
      pool.sort((a, b) => Math.abs(impliedProb(a.odds) - impliedProb(leg.odds)) - Math.abs(impliedProb(b.odds) - impliedProb(leg.odds)));
      const nearest = pool[0];
      if (nearest && Math.abs(impliedProb(nearest.odds) - impliedProb(leg.odds)) <= 0.08 && sizeOf(nearest) <= 55) chosen = nearest;
      else if (nearest) return;
    }
    const token = `${who(chosen)}|${chosen.odds}|${chosen.label}`;
    if (seen.has(token)) return;
    seen.add(token);
    kept.push(chosen);
  });
  return kept;
}

function slate(games, sports, ids, span) {
  const wanted = new Set(ids);
  const buckets = Object.fromEntries(sports.map((sport) => [sport, []]));
  games.forEach((game) => {
    const sport = String(game.sport || "");
    if (!buckets[sport]) return;
    if (wanted.size && !wanted.has(String(game.id || ""))) return;
    if (!inWindow(game.kickoff, span, sport)) return;
    buckets[sport].push(game);
  });
  Object.values(buckets).forEach((rows) => rows.sort((a, b) => Date.parse(a.kickoff) - Date.parse(b.kickoff)));
  const ordered = [];
  while (Object.values(buckets).some((rows) => rows.length)) {
    sports.forEach((sport) => { if (buckets[sport].length) ordered.push(buckets[sport].shift()); });
  }
  return ordered;
}

async function gather(games, kind) {
  const pools = [];
  let trouble = "";
  const queue = games.slice();
  async function worker() {
    while (queue.length) {
      const game = queue.shift();
      try {
        const { rows, live } = await offerLegs(game);
        let kept = rows.filter((leg) => fits(leg, kind) && !teamLeg(leg, game));
        if (kind === "any" || kind === "yards") kept = catchesToYards(rows, kept);
        kept.sort((a, b) => a.odds - b.odds);
        if (kept.length) pools.push([game, kept, live]);
      } catch (error) {
        if (!trouble) trouble = `FanDuel did not answer for ${game.match}.`;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(12, games.length) }, worker));
  return { pools, trouble };
}

function spaced(rows, width, aim, count) {
  const sorted = rows.slice().sort((a, b) => a[0].odds - b[0].odds);
  let ordered = aim === "payout" ? sorted.slice().reverse() : sorted;
  if (aim === "pay" && count > 1) { const each = Math.pow(Math.max(payGoal, 1.01), 1 / count); ordered = sorted.slice().sort((a, b) => Math.abs(americanDecimal(a[0].odds) - each) - Math.abs(americanDecimal(b[0].odds) - each)); } else if (aim !== "payout") {
    const cap = aim === "good" ? 100 : -110;
    const band = sorted.filter((row) => row[0].odds <= cap);
    const fill = sorted.filter((row) => row[0].odds <= 150);
    ordered = band.length >= width ? band : fill.length ? fill : sorted;
  }
  const kept = [];
  const seen = new Set();
  ordered.some((row) => {
    const player = who(row[0]);
    if (player && !seen.has(player)) { seen.add(player); kept.push(row); }
    return kept.length >= width;
  });
  return kept;
}

function mark(combo) {
  return combo.map((row) => who(row[0])).sort().join("|");
}

function scoreOf(decimal, aim, combo, mix) {
  const probs = (combo || []).map((row) => impliedProb(row[0].odds)).sort((a, b) => a - b);
  const mean = probs.reduce((sum, prob) => sum + prob, 0) / (probs.length || 1);
  const rest = mix === "safer" ? probs.slice(0, -1) : mix === "long" ? probs.slice(1) : probs;
  const restMean = rest.reduce((sum, prob) => sum + prob, 0) / (rest.length || 1);
  const gap = mix === "safer" ? probs.at(-1) - restMean : mix === "long" ? restMean - probs[0] : 1;
  const mixCost = mix === "any" || probs.length < 2 ? 0 : rest.reduce((sum, prob) => sum + Math.abs(prob - (mix === "safer" || mix === "long" ? restMean : mean)), 0) * 1.2 + (mix === "safer" || mix === "long" ? Math.max(0, 0.15 - gap) * 5 : 0);
  if (aim === "payout") return -decimal + mixCost;
  if (aim === "top") return decimal + mixCost;
  const goal = aim === "pay" ? payGoal : americanDecimal(AIM[aim]);
  return (aim === "pay" && decimal > goal ? (decimal - goal) * (decimal > goal * 1.35 ? 8 : 1) : Math.abs(decimal - goal)) + (aim === "good" && decimal < goal ? 10 : 0) + mixCost;
}

function decimalOf(combo) {
  return combo.reduce((decimal, row) => decimal * americanDecimal(row[0].odds), 1);
}

function search(menus, count, aim, split, mix) {
  const found = [];
  function keep(comboScore, combo) {
    const token = mark(combo);
    const prior = found.findIndex((row) => row[2] === token);
    if (prior >= 0) {
      if (comboScore < found[prior][0]) found[prior] = [comboScore, combo.slice(), token];
      found.sort((a, b) => a[0] - b[0]);
      return;
    }
    found.push([comboScore, combo.slice(), token]);
    found.sort((a, b) => a[0] - b[0]);
    found.splice(24);
  }
  function walk(start, need, decimal, players, games, combo) {
    if (need === 0) { keep(scoreOf(decimal, aim, combo, mix), combo); return; }
    if (menus.length - start < need) return;
    for (let index = start; index <= menus.length - need; index += 1) {
      menus[index].forEach((row) => {
        const player = who(row[0]);
        const gameId = String(row[1].id || "");
        if (!player || players.has(player) || (split && games.has(gameId))) return;
        players.add(player);
        combo.push(row);
        if (split) games.add(gameId);
        walk(index + 1, need - 1, decimal * americanDecimal(row[0].odds), players, games, combo);
        combo.pop();
        players.delete(player);
        if (split) games.delete(gameId);
      });
    }
  }
  walk(0, count, 1, new Set(), new Set(), []);
  return found.map((row) => row[1]).filter((combo) => combo.length >= count);
}

function pick(pools, count, aim, skip, holdList, dropList, mix) {
  const drop = new Set((dropList || []).map((name) => pinOf(name).name).filter(Boolean));
  const asked = (holdList || []).map(pinOf).filter((row) => row.name);
  const hold = [...new Set(asked.map((row) => row.name))];
  const source = (drop.size ? pools.map(([game, legs, live]) => [game, legs.filter((leg) => !drop.has(who(leg))), live]) : pools).slice(); if (aim === "pay" && count > 1) { const each = Math.pow(Math.max(payGoal, 1.01), 1 / count); const near = (legs) => legs.reduce((best, leg) => Math.min(best, Math.abs(americanDecimal(leg.odds) - each)), 99); source.sort((a, b) => near(a[1]) - near(b[1])); }
  const width = count >= 8 ? 1 : count >= 5 ? 2 : count >= 4 ? 3 : 6;
  const menus = source.map(([game, legs, live]) => spaced(legs.map((leg) => [leg, game, live]), width, aim, count)).filter((rows) => rows.length);
  hold.forEach((name) => {
    if (menus.some((rows) => rows.some((row) => who(row[0]) === name))) return;
    source.some(([game, legs, live]) => {
      const leg = legs.find((item) => who(item) === name);
      if (!leg) return false;
      menus.push([[leg, game, live]]);
      return true;
    });
  });
  if (hold.length || drop.size) {
    const pins = [];
    const used = new Set();
    hold.forEach((name) => {
      if (used.has(name)) return;
      const want = asked.find((item) => item.name === name);
      let found = null;
      source.some(([game, legs, live]) => {
        const options = legs.filter((item) => who(item) === name);
        if (!options.length) return false;
        options.sort((a, b) => pinRank(a, want) - pinRank(b, want));
        found = [options[0], game, live];
        return true;
      });
      if (!found) return;
      used.add(name);
      pins.push(found);
    });
    const pinGames = new Set(pins.map((row) => String(row[1].id || "")));
    const rest = menus.map((menu) => menu.filter((row) => !used.has(who(row[0])) && !pinGames.has(String(row[1].id || "")))).filter((menu) => menu.length);
    const need = Math.max(0, count - pins.length);
    let rankedHold = need ? search(rest.slice(0, count >= 5 ? 16 : count >= 4 ? 24 : 48), need, aim, true, mix) : [[]];
    if (need && !rankedHold.length) rankedHold = search(rest.flatMap((menu) => menu.map((row) => [row])).slice(0, 24), need, aim, false, mix);
    const combo = pins.concat(rankedHold[0] || []);
    if (combo.length >= count) return { combo: combo.slice(0, count), alts: rankedHold.slice(1, 9).map((rest) => pins.concat(rest).slice(0, count)), only: rankedHold.length === 1, again: false, kept: pins.length === hold.length };
  }
  let ranked = search(menus.slice(0, count >= 5 ? 16 : count >= 4 ? 24 : 48), count, aim, true, mix);
  if (!ranked.length) {
    const flat = menus.flatMap((menu) => menu.map((row) => [row]));
    ranked = search(flat.slice(0, count >= 8 ? 18 : 24), count, aim, false, mix);
  }
  if ((aim === "top" || aim === "payout") && ranked.length) return { combo: ranked[0], alts: ranked.slice(1, 9), only: ranked.length === 1, again: false };
  const fresh = ranked.filter((combo) => !skip.has(mark(combo)));
  if (fresh.length) return { combo: fresh[0], alts: fresh.slice(1, 9), only: ranked.length === 1, again: false };
  if (ranked.length) return { combo: ranked[0], alts: ranked.slice(1, 9), only: ranked.length === 1, again: ranked.length > 1 };
  return { combo: [], alts: [], only: true, again: false };
}

function shown(leg) {
  if (String(leg.market || "").toLowerCase().includes("to record a hit") && !/\d/.test(leg.label || "")) {
    return `${leg.runner || leg.label} 1+ hits`;
  }
  return leg.label || "";
}

function card(combo, sports, kind, count, aim, only) {
  const decimal = decimalOf(combo);
  const american = fromDecimal(decimal);
  const chance = american == null ? null : Math.round(impliedProb(american) * 1000) / 10;
  const profit = Math.round(betStake * (decimal - 1) * 100) / 100;
  const games = new Map(combo.map((row) => [String(row[1].id || ""), row[1]]));
  const one = games.size === 1;
  const titleGame = one ? place(games.values().next().value) : sports.join(", ");
  const kindName = kind === "any" ? "player props" : kind;
  const legs = combo.map((row) => {
    let label = shown(row[0]);
    if (!one) label = `${label} — ${row[1].sport}, ${place(row[1])}, ${clock(row[1].kickoff)}`;
    return { market: row[0].market || "", runner: row[0].runner || "", label, odds: row[0].odds, kickoff: row[1].kickoff || "", gameId: String(row[1].id || ""), sport: row[1].sport || "", pct: `${(impliedProb(row[0].odds) * 100).toFixed(1)}%` };
  });
  const name = { top: "Safest", safe: "Safe", good: "Good", payout: "Best payout", pay: "Your profit" }[aim];
  const aimed = aim === "pay" ? `Aimed at about $${(Math.round(betStake * (payGoal - 1) * 100) / 100).toFixed(2)} profit on a $${betStake} bet.` : { top: "This is the safest price from these props.", safe: "Aimed at -200, so a $5 bet wins about $2.50.", good: "Aimed at -100, so a $5 bet wins $5.", payout: "The longest price from these props, so the payout is the largest." }[aim];
  const signed = american > 0 ? `+${american}` : String(american);
  return {
    title: count === 1 ? "One pick" : `${name} ${count}-leg`, game: titleGame, kind: kindName, american, impliedPct: chance, profit,
    copy: `${aimed} ${kindName[0].toUpperCase()}${kindName.slice(1)} that fit ${sports.join(", ")}. The parlay is ${signed}, about ${chance}%. A $${betStake} bet would win $${profit.toFixed(2)}.`,
    note: `${count > 1 && one ? "These legs are in one game, so FanDuel's same-game button can charge a different number." : ""}${only ? " This is the only bet that fits, so it keeps showing up." : ""}`.trim(),
    players: combo.map((row) => who(row[0])), only, again: false, legs,
  };
}

function empty(copy, aim) {
  return { title: { top: "Safest parlay", safe: "Safe parlay", good: "Good parlay", payout: "Best payout", pay: "Your profit" }[aim] || "Safest parlay", game: "", copy, legs: [], note: "" };
}

function miss(pools, sports, count, span) {
  const ready = pools.filter((row) => row[1].length);
  const names = new Set(ready.flatMap((row) => row[1].map(who)).filter(Boolean));
  const when = span === "week" ? "in this window" : "today";
  const league = sports.join(", ");
  if (!ready.length) return `FanDuel has not posted player props for the ${league} games ${when}.`;
  const places = ready.slice(0, 3).map((row) => place(row[0])).join(" and ") + (ready.length > 3 ? ` and ${ready.length - 3} more` : "");
  const noun = names.size === 1 ? "player" : "players";
  if (pools.length === 1) {
    return `The only ${league} game ${when} is ${places}. FanDuel has player props for ${names.size} ${noun} in that game, so a ${count}-leg parlay does not fit yet.`;
  }
  return `FanDuel has player props for ${names.size} ${noun} across ${places}, so a ${count}-leg parlay does not fit yet.`;
}

async function listKinds(games) {
  const seen = new Set();
  const sample = games.filter((game) => { const sport = String(game.sport || ""); if (seen.has(sport)) return false; seen.add(sport); return true; });
  const { pools } = await gather(sample, "list");
  const names = new Set();
  pools.forEach((row) => row[1].forEach((leg) => { const name = propFamily(leg); if (name && !/\b(winner|result|margin|correct score|both teams|wdw)\b/.test(name)) names.add(name); }));
  return { kinds: [...names].sort() };
}

async function chooseBet(body, board) {
  const asked = Array.isArray(body.sports) ? body.sports.map(String) : [];
  const sports = asked.filter(Boolean);
  const universe = (sports.length ? sports : [...new Set((Array.isArray(board.games) ? board.games : []).map((game) => String(game.sport || "")).filter(Boolean))]).filter((sport) => SPORTS.includes(sport));
  const picked = (universe.length ? universe : SPORTS.slice()).filter((sport) => body.college !== false || (sport !== "NCAAF" && sport !== "NCAAB"));
  const ids = (Array.isArray(body.gameIds) ? body.gameIds : [body.gameId]).map((item) => String(item || "")).filter(Boolean);
  const any = body.legs === 0 || body.legs === "0";
  const count = any ? 0 : Math.min(10, Math.max(1, Number(body.legs) || 3, Array.isArray(body.hold) ? body.hold.length : 0));
  const kind = String(body.kind || "any").slice(0, 80) || "any";
  betStake = Math.min(100000, Math.max(0.5, Math.round((Number(body.stake) || 5) * 100) / 100)); payGoal = Number(body.profit) > 0 ? 1 + Number(body.profit) / betStake : 0; const aim = payGoal ? "pay" : (["top", "safe", "good", "payout"].includes(body.aim) ? body.aim : "top");
  const mix = ["any", "even", "safer", "long"].includes(body.mix) ? body.mix : "even";
  const span = body.when === "week" ? "week" : "today";
  const games = slate(Array.isArray(board.games) ? board.games : [], picked, ids, span);
  if (body.list === "slip") return require("./paste-price").priceLegs(body.legs); if (body.list === "rock") return require("./book-quote").quoteLegs(body.legs); if (body.list === "teams") return require("./team-note").teamNote(body, board); if (body.list === "pga") return require("./pga-board").pgaBoard(); if (body.list === "stack") { try { return await require("./stack-shapes").findStacks(board, body.games); } catch (error) { console.error("stack finder failed:", error); return { found: {}, notes: {}, error: `The strategy finder failed on this server: ${String((error && error.message) || error)}` }; } } if (body.list === "few") return fewList(body); if (body.list === "tdlock") return tdLockList(body); if (body.list === "zone") { try { return JSON.parse(require("child_process").execFileSync("python3", ["-m", "nfl_bets.zone"], { encoding: "utf8", timeout: 90000, cwd: __dirname })); } catch (error) { return { teams: {} }; } } if (body.list === "game") return gameRead(body, board); if (body.list === "nba") return require("./nba-game-script").nbaScript(body, board); if (body.list === "story") return require("./game-story").gameStory(body, board); if (body.list === "why") return whyPlayer(body.name, body.text, body.sport, body.bet, body.odds, Array.isArray(board.games) ? board.games : []); if (body.list === "out") return outList(); if (body.list === "kinds") return listKinds(games); if (body.list === "ones") return onesList((Array.isArray(board.games) ? board.games : []).filter((game) => SPORTS.includes(String(game.sport || "")))); if (body.list === "lookup") { const span = ["week", "today", "open", "slate"].includes(body.when) ? body.when : "today"; let games = (Array.isArray(board.games) ? board.games : []).filter((game) => SPORTS.includes(String(game.sport || ""))); if (Array.isArray(body.sports) && body.sports.length) { const want = new Set(body.sports.map(String)); games = games.filter((game) => want.has(String(game.sport || ""))); } return nameBook(games, offerLegs, span); } if (body.list === "club") return playerClub(body.name); if (body.list === "hurt") return require("./who-api").hurtList(body.names, body.games); if (body.list === "roster") return teamRoster(body.name, body.sport); if (body.list === "card") return require("./player-read").playerCard(body.name, body.sport); if (body.list === "mark") return markPlayer(body.name, body.bets, Array.isArray(board.games) ? board.games : []);
  const safeAim = aim;
  if (!games.length) { if (body.list === "players") return { players: [] };
    const rows = Array.isArray(board.games) ? board.games : [];
    const begun = rows.some((game) => { const kick = Date.parse(game.kickoff || ""); return picked.includes(String(game.sport || "")) && Number.isFinite(kick) && kick <= Date.now() && etKey(new Date(kick)) === etKey(new Date()); });
    const later = rows.some((game) => picked.includes(String(game.sport || "")) && Date.parse(game.kickoff || "") > Date.now());
    const todayNote = begun
      ? `Tonight's games have started, so they stay off this bet. ${later ? "This week still has games that have not started." : "Nothing is left this week."}`
      : (sports.length ? `No game in ${sports.join(", ")} is on today.` : "No game is on today.");
    return empty(span === "week" ? (sports.length ? `No game in ${sports.join(", ")} is left this week.` : "No game is left this week.") : todayNote, safeAim);
  }
  const { pools, trouble } = await gather(games, kind); if (body.list === "players") return playerNames(pools);
  if (trouble && !pools.length) return empty(trouble, aim);
  const hold = Array.isArray(body.hold) ? body.hold : [];
  const drop = Array.isArray(body.drop) ? body.drop : [];
  const skip = new Set((Array.isArray(body.skip) ? body.skip : []).map(String).filter(Boolean));
  if (body.shape === "single" && !hold.length) return onePick(pools, games, { skip, stake: betStake, profit: Number(body.profit) || 0, span, kind, sports, game: ids.length === 1 ? String((games.find((g) => String(g.id) === ids[0]) || {}).match || "") : "" }, async () => { const weekGames = slate(Array.isArray(board.games) ? board.games : [], picked, ids, "week"); const got = await gather(weekGames, kind); return { pools: got.pools, games: weekGames }; });
  const pickedCombo = any ? [2, 3, 4, 5, 6].filter((n) => n >= hold.length).map((n) => pick(pools, n, aim, skip, hold, drop, mix)).filter((row) => row.combo.length).sort((a, b) => scoreOf(decimalOf(a.combo), aim, a.combo, mix) - scoreOf(decimalOf(b.combo), aim, b.combo, mix))[0] || { combo: [] } : pick(pools, count, aim, skip, hold, drop, mix);
  const used = pickedCombo.combo.length;
  if (!used || (!any && used < count)) return empty(miss(pools, picked, any ? 2 : count, span), aim);
  const built = card(pickedCombo.combo, picked, kind, used, aim, pickedCombo.only);
  built.again = pickedCombo.again;
  built.offers = (pickedCombo.alts || []).slice(0, 8).map((combo) => card(combo, picked, kind, used, aim, false));
  try { const ranked = JSON.parse(require("child_process").execFileSync("python3", ["-m", "nfl_bets.listed"], { input: JSON.stringify({ rows: [built].concat(built.offers || []), games }), encoding: "utf8", timeout: 25000, cwd: __dirname })); ranked.forEach((row, index) => { const host = index ? built.offers[index - 1] : built; if (!host) return; if (aim === "pay") { delete host.edge; delete host.why; return; } if (row.edge) { host.edge = true; host.why = row.why || ""; } else { delete host.edge; delete host.why; } }); if (aim === "pay") { built.edge = true; built.why = "This parlay is the closest to the profit you asked for."; } } catch (error) { if (built.offers.length && built.offers.every((offer) => offer.american !== built.american)) { built.edge = true; built.why = { payout: "This parlay pays the most of these.", top: "This parlay has the highest chance of these.", safe: "This is the safest of these.", good: "This is the closest to even money.", pay: "This parlay is the closest to the profit you asked for." }[aim]; } }
  if (hold.length && pickedCombo.kept === false) built.note = `${built.note} A leg you wanted to keep did not fit, so this one replaced it too.`.trim();
  await addSway(built.legs, games);
  return built;
}
module.exports = { chooseBet, eventPage, offerLegs, propsPosted, cacheStats };
