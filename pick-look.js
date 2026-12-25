/** Gather the facts for a pick dive: the game pack, then the items that touch this market. */

const PATHS = { NFL: "football/nfl", NBA: "basketball/nba", NHL: "hockey/nhl", MLB: "baseball/mlb", WNBA: "basketball/wnba" };
const MEM = new Map();
const NEWS = new Map();

function fold(text) {
  return String(text || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();
}

function last(name) {
  return String(name || "").split(/\s+/).filter(Boolean).pop() || "";
}

function who(pick) {
  const named = String((pick && (pick.who || pick.runner)) || "").trim();
  if (named) return named;
  return String((pick && pick.label) || "").split(/\s+(?:over|under)\b/i)[0].replace(/\s+\d.*$/, "").trim();
}

function section(read, name) {
  return ((read && read.sections) || []).find((row) => row.name === name) || null;
}

function sectionText(read, name) {
  const row = section(read, name);
  return row ? String(row.text || (row.lines || []).join(" ") || "") : "";
}

async function json(url) {
  const hit = MEM.get(url);
  if (hit && Date.now() - hit.at < 10 * 60 * 1000) return hit.data;
  const res = await fetch(url, { headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0", Referer: "https://www.espn.com/" }, signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(String(res.status));
  const data = await res.json();
  if (url.includes("/summary?")) return data;
  MEM.set(url, { at: Date.now(), data });
  const now = Date.now();
  for (const [key, row] of MEM) if (!row || now - row.at > 10 * 60 * 1000) MEM.delete(key);
  while (MEM.size > 40) {
    const first = MEM.keys().next().value;
    if (first == null) break;
    MEM.delete(first);
  }
  return data;
}

function plain(html) {
  return String(html || "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
}

async function feed(query) {
  const key = fold(query);
  const hit = NEWS.get(key);
  if (hit && Date.now() - hit.at < 20 * 60 * 1000) return hit.rows;
  try {
    const response = await fetch(`https://www.bing.com/news/search?q=${encodeURIComponent(query)}&format=rss`, { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(7000) });
    if (!response.ok) return [];
    const xml = await response.text();
    const rows = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, 8).map((match) => {
      const grab = (tag) => {
        const found = match[1].match(new RegExp(`<${tag}[^>]*>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${tag}>`));
        return found ? plain(found[1]) : "";
      };
      return { title: grab("title"), description: grab("description"), date: grab("pubDate") };
    }).filter((item) => item.title);
    NEWS.set(key, { at: Date.now(), rows });
    return rows;
  } catch (error) {
    return [];
  }
}

function depthNames(data, keys) {
  const names = [];
  for (const block of (data && data.depthchart) || []) {
    for (const [key, spot] of Object.entries(block.positions || {})) {
      if (!keys.test(key)) continue;
      (spot.athletes || []).forEach((row) => {
        const name = String((row.athlete || row).displayName || "");
        if (name && !names.includes(name)) names.push(name);
      });
    }
  }
  return names.slice(0, 4);
}

function espnDays(kickoff) {
  const at = Date.parse(kickoff || "") || Date.now();
  const et = new Date(at).toLocaleDateString("en-CA", { timeZone: "America/New_York" }).replace(/-/g, "");
  const utc = new Date(at).toISOString().slice(0, 10).replace(/-/g, "");
  return [...new Set([et, utc])];
}

async function sidesOf(game) {
  const path = PATHS[game.sport];
  if (!path) return { sides: [], probables: [], summary: null };
  let id = String(game.espnId || "");
  try {
    if (!id) {
      const away = fold(last(game.awayName || String(game.match || "").split(/\s+@\s+/)[0]));
      const home = fold(last(game.homeName || String(game.match || "").split(/\s+@\s+/)[1]));
      for (const stamp of espnDays(game.kickoff)) {
        const board = await json(`https://site.web.api.espn.com/apis/site/v2/sports/${path}/scoreboard?dates=${stamp}`);
        const hit = (board.events || []).find((event) => {
          const blob = fold(`${event.name || ""} ${event.shortName || ""}`);
          return away && home && blob.includes(away) && blob.includes(home);
        });
        if (hit) { id = String(hit.id || ""); break; }
      }
    }
    if (!id) return { sides: [], probables: [], summary: null };
    const data = await json(`https://site.web.api.espn.com/apis/site/v2/sports/${path}/summary?event=${id}`);
    const comp = ((data.header || {}).competitions || [])[0] || ((data.boxscore || {}).teams ? {} : {});
    const rows = (comp.competitors || ((data.boxscore || {}).teams) || []).map((side) => {
      const team = side.team || side;
      return { id: String(team.id || ""), name: team.displayName || team.name || "", abbr: String(team.abbreviation || "").toLowerCase(), home: side.homeAway === "home" };
    }).filter((row) => row.name);
    const probables = [];
    (comp.competitors || []).forEach((side) => (side.probables || []).forEach((row) => {
      const name = ((row.athlete || {}).displayName) || "";
      if (name) probables.push({ team: ((side.team || {}).displayName) || "", name, role: row.name || "starter" });
    }));
    return { sides: rows, probables, summary: null };
  } catch (error) {
    return { sides: [], probables: [], summary: null };
  }
}

function foeSide(pick, sides) {
  const team = fold(pick.team || "");
  const nick = last(pick.team || "");
  const mine = (sides || []).find((side) => fold(side.name).includes(fold(nick)) || (team && fold(side.name).includes(team)));
  if (mine) return (sides || []).find((side) => side !== mine) || null;
  const [away, home] = String(pick.match || "").split(/\s+@\s+/);
  if (nick && fold(away).includes(fold(nick))) return (sides || []).find((side) => fold(side.name).includes(fold(last(home)))) || sides[1] || null;
  return (sides || [])[0] || null;
}

async function namedFace(pick, pack) {
  const sport = String(pick.sport || pack.sport || "");
  const market = `${pick.market || ""} ${pick.label || ""} ${pick.text || ""}`.toLowerCase();
  const foe = foeSide(pick, pack.sides);
  if (!foe) return "";
  if (sport === "NFL" && foe.abbr) {
    let chart = {};
    try { chart = await json(`https://site.api.espn.com/apis/site/v2/sports/football/nfl/teams/${foe.abbr}/depthcharts`); } catch (error) { chart = {}; }
    if (/receiv|reception|target|wr|te/.test(market) || /yard/.test(market) && !/rush|pass/.test(market)) {
      const cover = depthNames(chart, /^(lcb|rcb|nb|cb|fs|ss)$/);
      return cover.length ? `${who(pick)} draws ${cover.join(", ")}.` : "";
    }
    if (/rush/.test(market)) {
      const front = depthNames(chart, /lb|dt|nt|de/);
      return front.length ? `${who(pick)} runs at ${front.slice(0, 3).join(", ")}.` : "";
    }
    if (/pass/.test(market)) {
      const rush = depthNames(chart, /de|dt|nt|lb/);
      return rush.length ? `${who(pick)} throws against ${rush.slice(0, 3).join(", ")}.` : "";
    }
  }
  if (/^(NBA|WNBA)$/.test(sport)) {
    const five = sectionText(pack.read, "Starting five");
    return five ? `The other starting five: ${five}` : "";
  }
  if (sport === "NHL" && foe.abbr) {
    try {
      const chart = await json(`https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/teams/${foe.abbr}/depthcharts`);
      const goalie = depthNames(chart, /^g$/);
      return goalie.length ? `${who(pick)} faces ${goalie[0]} in goal.` : "";
    } catch (error) { return ""; }
  }
  if (sport === "MLB") {
    const arm = (pack.probables || []).find((row) => fold(row.team) === fold(foe.name));
    return arm ? `${who(pick)} faces ${arm.name}.` : "";
  }
  return "";
}

async function historyOf(pick, game) {
  const leg = { label: pick.label, market: pick.market, odds: pick.odds, runner: who(pick), sport: pick.sport || game.sport, gameId: game.id };
  try {
    await require("./sway-api").addSway([leg], [game]);
    return [leg.fact, leg.form].filter(Boolean).join(" ");
  } catch (error) {
    return "";
  }
}

async function newsOf(pick, pack) {
  const name = who(pick);
  const teams = String(pick.match || "").split(/\s+@\s+/).map((team) => last(team)).filter(Boolean);
  const queries = [
    `${name} injury OR out OR incentive OR contract OR revenge OR "former team"`,
    `${name} father OR mother OR died OR death OR brother OR coach`,
  ];
  if (teams.length === 2) queries.push(`${teams[0]} ${teams[1]} coach OR incentive OR weather OR snow`);
  const bags = await Promise.all(queries.map((query) => feed(query)));
  const fresh = bags.flat().filter((item) => {
    const at = Date.parse(item.date);
    return !Number.isFinite(at) || Date.now() - at < 10 * 24 * 3600000;
  });
  const about = fresh.filter((item) => new RegExp(`\\b${last(name)}\\b`, "i").test(`${item.title} ${item.description}`));
  return (about.length ? about : fresh).slice(0, 8);
}

function checklist(sport) {
  if (sport === "NFL") return ["meetings", "coaches", "outs", "weather", "script", "history", "corner", "line", "setting", "former", "incentive", "role"];
  if (sport === "NBA" || sport === "WNBA") return ["meetings", "coaches", "outs", "pace", "history", "defender", "rest", "former", "role"];
  if (sport === "NHL") return ["meetings", "coaches", "outs", "goalie", "rest", "history", "role"];
  if (sport === "MLB") return ["pitcher", "park", "weather", "bullpen", "history", "role"];
  return ["meetings", "outs", "history", "role"];
}

async function gamePack(game, board) {
  const sport = String(game.sport || "");
  const read = await require("./game-read").gameRead({ match: game.match, kickoff: game.kickoff, sport, espnId: game.espnId || "", noLead: true }, board).catch(() => null);
  const story = require("./live-recs").recStory(game.match, game.kickoff) || await require("./game-story").gameStory({ match: game.match, kickoff: game.kickoff, props: [], lines: [] }, board).catch(() => null);
  const found = await sidesOf({ ...game, sport });
  const pack = {
    sport,
    match: game.match,
    kickoff: game.kickoff,
    read,
    weather: sectionText(read, "Weather"),
    coaches: sectionText(read, "Coaches"),
    meetings: sectionText(read, "Matchup"),
    outs: sectionText(read, "Who's out"),
    five: sectionText(read, "Starting five"),
    script: ((story && story.plays) || []).join(" "),
    sections: ((story && story.sections) || []).map((row) => `${row.title}: ${(row.lines || []).join(" ")}`).join("\n"),
    sides: found.sides || [],
    probables: found.probables || [],
    look: checklist(sport),
  };
  pack.stamp = fold(`${pack.weather}|${pack.outs}|${pack.coaches}`).slice(0, 180);
  return pack;
}

async function pickPack(pick, game, pack) {
  const [history, face, news] = await Promise.all([
    historyOf(pick, game).catch(() => ""),
    namedFace(pick, pack).catch(() => ""),
    newsOf(pick, pack).catch(() => []),
  ]);
  const notes = [
    `Pick: ${who(pick)} ${pick.label || ""} ${pick.market || ""} ${pick.odds || ""}`.trim(),
    pack.weather && `Weather: ${pack.weather}`,
    pack.coaches && `Coaches: ${pack.coaches}`,
    pack.meetings && `Meetings: ${pack.meetings}`,
    pack.outs && `Out: ${pack.outs}`,
    pack.script && `Script: ${pack.script}`,
    pack.sections,
    history && `History: ${history}`,
    face && `Matchup: ${face}`,
    pick.how && `Role: ${pick.how}`,
    pick.matchupNote && `Note: ${pick.matchupNote}`,
    pick.role && `Usage: ${pick.role}`,
    news.map((item) => `News: ${item.title}. ${item.description}`).join("\n"),
  ].filter(Boolean).join("\n");
  return { history, face, news, notes, name: who(pick) };
}

module.exports = { gamePack, pickPack, who, fold, last, checklist };
