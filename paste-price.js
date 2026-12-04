/** FanDuel price for a pasted leg after the game has left the pregame board. */

const AK = "FhMFpcPWXMeyZxOx";
const HEAD = {
  "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
  Accept: "application/json,text/plain,*/*",
  Referer: "https://sportsbook.fanduel.com/",
};
const PAGES = [[6423, "NFL"], [7522, "NBA"], [7511, "MLB"], [7524, "NHL"]];
const STATS = [[/pass/, "pass"], [/receiv/, "recv"], [/rush/, "rush"], [/reception|catches/, "catch"], [/yard|\byds?\b/, "yd"], [/touchdown|\btds?\b/, "td"], [/point|\bpts\b/, "pt"], [/rebound|\brebs?\b/, "reb"], [/assist|\basts?\b/, "ast"], [/three|3-?pt|3pm/, "three"], [/shots? on goal|\bsog\b/, "sog"], [/strikeout/, "k"], [/save/, "save"], [/\bhits?\b/, "hit"], [/block/, "blk"], [/steal/, "stl"], [/attempt/, "att"], [/completion/, "cmp"], [/interception/, "int"], [/longest/, "long"], [/total bases/, "tb"], [/home run/, "hr"], [/\brbis?\b/, "rbi"]];
const PART = /\b(1st|2nd|3rd|4th|first|second|third|fourth)\b|qtr|quarter|half|each|inning|period/;

let slateAt = 0;
let slate = [];
const pageCache = new Map();

function plain(text) {
  return String(text || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9.+ ]/g, " ").replace(/\s+/g, " ").trim();
}

function sig(text) {
  const low = String(text || "").toLowerCase();
  return STATS.filter(([test]) => test.test(low)).map(([, name]) => name).sort().join(",");
}

function tdKind(text) {
  const low = String(text || "").toLowerCase().replace(/\btds\b/g, "touchdowns").replace(/\btd\b/g, "touchdown");
  if (!/touchdown/.test(low) || /rush|receiv|pass/.test(low)) return "";
  if (/\blast\b/.test(low)) return "last";
  if (/any\s*time|anytime/.test(low)) return "anytime";
  if (/\b(first|1st)\b/.test(low) && !/half|quarter/.test(low)) return "first";
  const plus = low.match(/(?:to score\s*)?(\d+)\+\s*touchdown/) || low.match(/to score\s*(\d+)\+/);
  if (plus) return `${Number(plus[1])}+`;
  if (/touchdown scorer/.test(low)) return "anytime";
  return "td";
}

function playerOf(leg) {
  const named = String(leg.player || "").trim();
  if (named) return named;
  return String(leg.label || "").trim().split(/\s+(?:anytime|any time|first|last|over|under|to score)\b/i)[0].trim();
}

function lineOf(leg) {
  if (leg.line != null && leg.line !== "" && Number.isFinite(Number(leg.line))) return Number(leg.line);
  const hit = String(leg.label || "").match(/\b(?:over|under)\s+(-?\d+(?:\.\d+)?)/i);
  return hit ? Number(hit[1]) : null;
}

function ready(leg) {
  const player = playerOf(leg);
  const side = String(leg.side || ((String(leg.label || "").match(/\b(over|under)\b/i) || [])[1]) || "").toLowerCase();
  const line = lineOf(leg);
  let market = String(leg.market || "").trim();
  const kind = tdKind(`${market} ${leg.label || ""}`);
  if (kind === "anytime" || kind === "td") market = "anytime touchdown";
  else if (kind === "first") market = "first touchdown";
  else if (/^\d+\+$/.test(kind)) market = `to score ${kind.replace("+", "")}+ touchdowns`;
  return { ...leg, player, side, line, market };
}

function wantKind(leg) {
  const kind = tdKind(leg.market);
  if (kind === "td") return "anytime";
  return kind;
}

function fits(row, leg) {
  const player = leg.player;
  const runner = String(row.runner || "");
  if (/\b(or|and)\b/i.test(runner)) return false;
  const who = plain(player);
  const have = plain(runner);
  if (!who || !(have === who || have.startsWith(`${who} `))) return false;
  const rest = runner.replace(new RegExp(player.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), "").trim();
  const text = `${rest} ${String(row.market || "").replace(new RegExp(player.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "ig"), "")}`;
  if (PART.test(text.toLowerCase()) !== PART.test(String(leg.market).toLowerCase())) return false;
  if (sig(text) !== sig(leg.market)) return false;
  const want = wantKind(leg);
  const got = tdKind(`${rest} ${row.market || ""}`);
  if (want || got) return want === got;
  const line = leg.line;
  const plus = rest.match(/(\d+(?:\.\d+)?)\+/);
  if (plus) { const n = Number(plus[1]); return line != null && leg.side !== "under" && (n === line || n === line + 0.5); }
  const ou = rest.match(/\b(over|under)\b\s*\(?(-?\d+(?:\.\d+)?)/i);
  if (ou) { const n = Number(ou[2]); return line != null && ou[1].toLowerCase() === leg.side && (n === line || (leg.side === "over" && n === line - 0.5)); }
  return (line == null || (line === 0.5 && leg.side !== "under")) && !/\d/.test(rest);
}

async function json(url) {
  const response = await fetch(url, { headers: HEAD, signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

async function liveSlate() {
  if (slate.length && Date.now() - slateAt < 2 * 60 * 1000) return slate;
  const now = Date.now();
  const found = [];
  await Promise.all(PAGES.map(async ([type, sport]) => {
    let data = {};
    try { data = await json(`https://sbapi.nj.sportsbook.fanduel.com/api/content-managed-page?page=SPORT&eventTypeId=${type}&_ak=${AK}&timezone=America/New_York`); } catch (error) { return; }
    Object.values((data.attachments && data.attachments.events) || {}).forEach((event) => {
      if (!event || !event.eventId || !String(event.name || "").includes("@")) return;
      const kick = Date.parse(event.openDate || "");
      if (!Number.isFinite(kick) || kick > now || now - kick > 18 * 60 * 60 * 1000) return;
      found.push({ id: String(event.eventId), match: String(event.name), kickoff: new Date(kick).toISOString(), sport });
    });
  }));
  found.sort((a, b) => Date.parse(b.kickoff) - Date.parse(a.kickoff));
  slate = found;
  slateAt = Date.now();
  return slate;
}

function sportsOf(legs) {
  const text = (legs || []).map((leg) => `${leg.label || ""} ${leg.market || ""}`).join(" ").toLowerCase();
  const sports = [];
  if (/touchdown|receiving|rushing|passing/.test(text)) sports.push("NFL");
  if (/rebound|assist|\bpoints?\b|three|3-?pt/.test(text)) sports.push("NBA");
  if (/shot on goal|\bsog\b|\bsaves?\b/.test(text)) sports.push("NHL");
  if (/strikeout|home run|total bases|\brbi\b/.test(text)) sports.push("MLB");
  return sports;
}

async function propsOf(game) {
  const held = pageCache.get(game.id);
  if (held && Date.now() - held.at < 60 * 1000) return held.rows;
  let rows = [];
  try {
    const data = await json(`https://sbapi.nj.sportsbook.fanduel.com/api/event-page?eventId=${encodeURIComponent(game.id)}&tab=popular&_ak=${AK}&timezone=America/New_York`);
    const markets = Object.values((data.attachments && data.attachments.markets) || {});
    markets.forEach((market) => {
      if (!market || String(market.eventId || "") !== game.id) return;
      if (String(market.marketStatus || "OPEN").toUpperCase() !== "OPEN") return;
      const name = String(market.marketName || "");
      if (/drive \d|quarter|half|regular season|playoff/i.test(name)) return;
      (market.runners || []).forEach((runner) => {
        if (String(runner.runnerStatus || "ACTIVE").toUpperCase() !== "ACTIVE") return;
        const odds = Number.parseInt((((runner.winRunnerOdds || {}).americanDisplayOdds || {}).americanOdds), 10);
        if (!Number.isFinite(odds) || !odds || odds < -2000 || odds > 5000) return;
        const runnerName = String(runner.runnerName || "").trim();
        const mark = Number(runner.handicap);
        const bare = Number.isFinite(mark) && mark !== 0 && !/\d/.test(runnerName);
        const shown = bare && /(?:^|\s)(over|under)$/i.test(runnerName) ? `${runnerName} ${Math.abs(mark)}` : runnerName;
        if (shown) rows.push({ market: name, runner: shown, odds });
      });
    });
  } catch (error) { rows = []; }
  pageCache.set(game.id, { at: Date.now(), rows });
  return rows;
}

async function logged(game, label) {
  const url = String(process.env.SUPABASE_URL || "").trim().replace(/\/$/, "");
  const key = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!url || !key || !label) return null;
  const response = await fetch(`${url}/rest/v1/kv?k=eq.${encodeURIComponent(`bets/price-log/${game.id}`)}&select=v`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) return null;
  const rows = await response.json();
  const props = rows && rows[0] && rows[0].v && rows[0].v.props;
  if (!props) return null;
  const want = plain(label);
  let best = null;
  Object.entries(props).forEach(([name, series]) => {
    if (plain(name.split("\u0001")[0]) !== want || !Array.isArray(series) || !series.length) return;
    const last = series[series.length - 1];
    if (!last || !Number(last[0]) || Date.now() - Number(last[1]) > 5 * 24 * 60 * 60 * 1000) return;
    if (!best || Number(last[1]) > best.at) best = { odds: Number(last[0]), at: Number(last[1]) };
  });
  return best;
}

async function priceLegs(legs) {
  const list = (Array.isArray(legs) ? legs : []).filter((leg) => leg && leg.label).slice(0, 8);
  if (!list.length) return { legs: [] };
  const sports = sportsOf(list);
  const games = (await liveSlate()).filter((game) => !sports.length || sports.includes(game.sport)).slice(0, 6);
  const books = await Promise.all(games.map(async (game) => ({ game, rows: await propsOf(game) })));
  const out = [];
  for (const raw of list) {
    const leg = ready(raw);
    let hit = null;
    books.forEach(({ game, rows }) => {
      rows.forEach((row) => {
        if (!fits(row, leg)) return;
        if (!hit) hit = { game, odds: row.odds };
      });
    });
    if (!hit) {
      const home = books.find(({ rows }) => rows.some((row) => plain(row.runner).startsWith(plain(leg.player))));
      const old = home ? await logged(home.game, raw.label) : null;
      if (old) hit = { game: home.game, odds: old.odds };
    }
    if (!hit) continue;
    out.push({ label: raw.label, odds: hit.odds, match: hit.game.match, kickoff: hit.game.kickoff, sport: hit.game.sport });
  }
  return { legs: out };
}

module.exports = { priceLegs };
