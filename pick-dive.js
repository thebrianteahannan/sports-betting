/** Deep dive on a recommended pick. Keep a finding only when it changes this bet. */

const look = require("./pick-look");
const GAMES = new Map();
const PICKS = new Map();
const OUT = /ruled out|will not play|won't play|inactive|scratched|out tonight|out for the/i;
const HURT = /questionable|doubtful|limited minutes|minutes restriction/i;
const HUMAN = /revenge|former team|incentive|contract|father|mother|died|death|brother|birthday|coach/i;
const FILLER = /not on the out list|today's notes do not walk|year \d|plays a 4-3|is active|stayed in the best quarter/i;

function lineOf(pick) {
  const hit = String(`${pick.label || ""} ${pick.market || ""} ${pick.text || ""}`).match(/(\d+(?:\.\d+)?)/);
  return hit ? hit[1] : "";
}

function pickKey(pick) {
  return `${pick.match}|${pick.kickoff}|${look.who(pick)}|${pick.market || ""}|${lineOf(pick)}`;
}

function gameKey(game) {
  return `${game.match}|${game.kickoff}`;
}

function near(kickoff) {
  const at = Date.parse(kickoff || "");
  return Number.isFinite(at) && at - Date.now() < 2 * 3600000;
}

function ttl(kickoff) {
  return near(kickoff) ? 20 * 60 * 1000 : 2 * 3600000;
}

function geminiKey() {
  return String(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "").trim().replace(/^["']|["']$/g, "");
}

function ground(line, notes) {
  const text = String(line || "").replace(/\s+/g, " ").trim();
  if (!text || FILLER.test(text)) return "";
  const source = String(notes || "");
  const nums = [...text.matchAll(/\d+(?:\.\d+)?/g)].map((item) => item[0]);
  if (!nums.every((num) => source.includes(num))) return "";
  const names = [...text.matchAll(/\b[A-Z][A-Za-z'-]+(?: [A-Z][A-Za-z'-]+)+\b/g)].map((item) => item[0]);
  if (!names.every((name) => source.includes(name))) return "";
  return /[.!?]$/.test(text) ? text : `${text}.`;
}

function depthOnly(line) {
  return /\b(draws|faces|throws against|runs at)\b/i.test(line) && !/out|doubtful|questionable|against the|cleared|incentive|revenge|wind|snow|shadow/i.test(line);
}

function spreadOnly(line) {
  return /point favorites|pick'em|should be close|meetings were/i.test(line) && !/bench|sit|starters|lead|throw|run game|catch up|minutes|on the floor|fourth/i.test(line);
}

function touches(line, pick) {
  if (depthOnly(line) || spreadOnly(line) || /plays indoors|last played/i.test(line)) return false;
  const name = look.last(look.who(pick));
  const market = `${pick.market || ""} ${pick.label || ""} ${pick.text || ""}`.toLowerCase();
  if (name && new RegExp(`\\b${name}\\b`, "i").test(line)) return true;
  if (/wind|gust|snow|rain|dome|outdoors/i.test(line) && /pass|receiv|yard|shot|goal|run/.test(market)) return true;
  if (/throw|run game|catch up|shut down the pass/i.test(line) && /pass|receiv|yard|rush|carry/.test(market)) return true;
  if (/shot|goal|favor/.test(line) && /shot|goal|assist|point/.test(market)) return true;
  if (/coach|meeting|one-score|blowout/i.test(line)) return true;
  return false;
}

function walks(line, pick) {
  const name = look.last(look.who(pick));
  const market = `${pick.market || ""} ${pick.label || ""} ${pick.text || ""}`.toLowerCase();
  if (name && OUT.test(line) && new RegExp(`\\b${name}\\b`, "i").test(line)) return true;
  if (name && HURT.test(line) && new RegExp(`\\b${name}\\b`, "i").test(line)) return true;
  const hist = line.match(/against the \S+ in (\d+) of the last (\d+)/i);
  if (hist && Number(hist[2]) >= 3 && Number(hist[1]) === 0 && !/under/i.test(market)) return true;
  return false;
}

function localFindings(pick, pack, bag) {
  const lines = [];
  const name = look.who(pick);
  const last = look.last(name);
  const market = `${pick.market || ""} ${pick.label || ""} ${pick.text || ""}`.toLowerCase();
  const gone = String(pack.outs || "");
  const fill = gone.match(new RegExp(`([A-Z][A-Za-z'.\\-]+(?:\\s+[A-Z][A-Za-z'.\\-]+)+),\\s*[A-Z]{1,3},\\s*(injured reserve|out|doubtful)[^()]*\\(([^)]*\\b${last}\\b[^)]*)\\)`, "i"));
  if (fill) lines.push(`${fill[1]} is ${/injured reserve/i.test(fill[2]) ? "on injured reserve" : fill[2].toLowerCase()}. ${name} is listed for that role.`);
  const hurt = gone.match(new RegExp(`${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")},\\s*[A-Z]{1,3},\\s*(questionable|doubtful|out|injured reserve)`, "i"));
  if (hurt) lines.push(`${name} is ${/injured reserve/i.test(hurt[1]) ? "on injured reserve" : hurt[1].toLowerCase()}.`);
  if (bag.history && /against the/.test(bag.history)) lines.push(bag.history.split(/(?<=\.)\s/)[0]);
  const wind = Number((String(pack.weather).match(/wind (\d+) mph/i) || [])[1]);
  const gusts = Number((String(pack.weather).match(/gusts (\d+) mph/i) || [])[1]);
  const temp = Number((String(pack.weather).match(/(-?\d+) degrees/i) || [])[1]);
  if (/pass|receiv|yard/.test(market) && wind >= 15) lines.push(`Wind is ${wind} mph. That cuts the ${/pass/.test(market) ? "passing" : "receiving"} yards.`);
  if (/pass|receiv|yard/.test(market) && gusts >= 25) lines.push(`Gusts are ${gusts} mph. That cuts the ${/pass/.test(market) ? "passing" : "receiving"} yards.`);
  if (/pass|receiv|yard/.test(market) && Number.isFinite(temp) && temp <= 32 && !/indoor/i.test(pack.weather)) lines.push(`The forecast is ${temp} degrees. That cuts the deep passing.`);
  const faces = String(bag.face || "").split(/draws|faces|against|runs at/).slice(1).join(" ");
  const defenderOut = faces.split(/,| and /).some((who) => {
    const bit = who.trim();
    return bit && new RegExp(bit.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i").test(pack.outs || "") && /out|doubtful/i.test(pack.outs || "");
  });
  if (bag.face && defenderOut) lines.push(`${bag.face.replace(/\.$/, "")}, and that defender is out.`);
  else if (bag.face && bag.history) lines.push(`${bag.face.replace(/\.$/, "")}. ${bag.history.split(/(?<=\.)\s/)[0]}`);
  const script = String(pack.script || "").split(/(?<=\.)\s/).find((row) => /bench|sit|starters|lead|throw|run game|catch up|minutes|on the floor|fourth|shots a game|give up/i.test(row));
  if (script) lines.push(script);
  (bag.news || []).forEach((item) => {
    const blob = `${item.title} ${item.description}`;
    if (!new RegExp(`\\b${last}\\b`, "i").test(blob)) return;
    if (OUT.test(blob) || HURT.test(blob) || HUMAN.test(blob)) lines.push(item.title.replace(/\s+/g, " ").trim());
  });
  return lines;
}

async function askJudge(pick, notes) {
  const key = geminiKey();
  if (!key || notes.length < 40) return null;
  const model = String(process.env.GEMINI_MODEL || "gemini-3.8-flash").trim() || "gemini-3.8-flash";
  const system = "You research one sports bet. Use only the notes. Keep a finding only when a person would say it changes this bet. Drop a line that only restates a starter, a depth chart, a season average, or a coach's year. If he is out, the role is gone, the weather cuts this stat, or the matchup is why the line is high, set drop true. Do not invent a name, a number, a coverage grade, or an incentive. Reply with JSON only: {\"drop\":false,\"lines\":[\"one sentence\"]}.";
  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      signal: AbortSignal.timeout(25000),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: notes.slice(0, 6000) }] }],
        generationConfig: { maxOutputTokens: 500 },
        tools: [{ google_search: {} }],
      }),
    });
    if (!response.ok) return null;
    const payload = await response.json().catch(() => ({}));
    const parts = ((((payload.candidates || [])[0] || {}).content || {}).parts || []);
    const text = parts.filter((part) => part && part.text && !part.thought).map((part) => part.text).join(" ");
    const start = text.indexOf("{"), end = text.lastIndexOf("}");
    if (start < 0 || end <= start) return null;
    return JSON.parse(text.slice(start, end + 1));
  } catch (error) {
    return null;
  }
}

function finish(pick, notes, raw, dropHint) {
  const kept = [];
  (raw || []).forEach((line) => {
    const ok = ground(line, notes);
    if (!ok || !touches(ok, pick) || kept.includes(ok)) return;
    kept.push(ok);
  });
  const drop = !!dropHint || kept.some((line) => walks(line, pick));
  return { keep: !drop, read: kept.slice(0, 3).join(" "), findings: kept.slice(0, 3), at: Date.now() };
}

async function gamePack(game, board) {
  const key = gameKey(game);
  const hit = GAMES.get(key);
  if (hit && Date.now() - hit.at < ttl(game.kickoff)) return hit.pack;
  const pack = await look.gamePack(game, board);
  GAMES.set(key, { at: Date.now(), pack });
  return pack;
}

const DIVE_KEY = "bets/pick-dive";
let ready = null;

async function diveReady() {
  if (!ready) ready = loadDive();
  return ready;
}

async function loadDive() {
  try {
    const rows = await require("./live-recs").kv(`?k=eq.${encodeURIComponent(DIVE_KEY)}&select=v`);
    const bag = rows && rows[0] && rows[0].v;
    Object.entries((bag && bag.picks) || {}).forEach(([key, row]) => { if (row && row.at) PICKS.set(key, row); });
  } catch (error) { /* a missing cache just means the next pass reads again */ }
}

async function saveDive() {
  const picks = {};
  PICKS.forEach((row, key) => { picks[key] = row; });
  try {
    await require("./live-recs").kv("", { method: "POST", prefer: "resolution=merge-duplicates,return=minimal", body: { k: DIVE_KEY, v: { at: Date.now(), picks } } });
  } catch (error) { console.error("pick dive save failed:", error && error.message); }
}

function sidePick(pick) {
  return /^(spread|moneyline|total)$/i.test(String((pick && pick.market) || ""));
}

function gameOf(pick, board) {
  const games = ((board && board.games) || []);
  return games.find((game) => game && game.match === pick.match && game.kickoff === pick.kickoff) || games.find((game) => game && game.match === pick.match) || { match: pick.match, kickoff: pick.kickoff, sport: pick.sport, awayName: String(pick.match || "").split(/\s+@\s+/)[0], homeName: String(pick.match || "").split(/\s+@\s+/)[1] };
}

async function diveOne(pick, game, board) {
  await diveReady();
  const key = pickKey(pick);
  const pack = await gamePack(game, board);
  const stamp = `${pack.stamp}|${pick.odds || ""}|4`;
  const hit = PICKS.get(key);
  if (hit && hit.findings && hit.findings.length && Date.now() - hit.at < ttl(pick.kickoff) && hit.stamp === stamp) return hit;
  const bag = await look.pickPack(pick, game, pack);
  const judged = await askJudge(pick, bag.notes);
  let row = { ...finish(pick, bag.notes, judged && Array.isArray(judged.lines) ? judged.lines : [], judged && judged.drop), stamp };
  if (!row.findings.length) row = { ...finish(pick, bag.notes, localFindings(pick, pack, bag), judged && judged.drop), stamp };
  PICKS.set(key, row);
  return row;
}

function diveOf(pick) {
  return PICKS.get(pickKey(pick)) || null;
}

async function diveAsk(query, board) {
  const pick = {
    match: String(query.match || ""),
    kickoff: String(query.kickoff || ""),
    label: String(query.label || ""),
    market: String(query.market || ""),
    who: String(query.who || ""),
    team: String(query.team || ""),
    odds: query.odds,
    sport: String(query.sport || ""),
    how: String(query.how || ""),
  };
  if (!pick.match || !pick.label || sidePick(pick)) return { read: "", dive: [], keep: true };
  const row = await diveOne(pick, gameOf(pick, board), board);
  await saveDive();
  return { read: (row && row.read) || "", dive: (row && row.findings) || [], keep: !row || row.keep !== false };
}

async function mapPool(items, limit, job) {
  const out = new Array(items.length);
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const at = cursor;
      cursor += 1;
      out[at] = await job(items[at]).catch(() => null);
    }
  }));
  return out;
}

async function diveWarm(board) {
  const monitor = require("./data-monitor");
  await monitor.begin("dive");
  let done = 0, dropped = 0, failed = "", listed = 0;
  try {
    await diveReady();
    const recs = require("./live-recs");
    const week = (await recs.recRanked(14)).ranked || [];
    const started = (await recs.recRanked(null, true)).ranked || [];
    const seen = new Set();
    const players = started.concat(week).filter((pick) => {
      const id = pickKey(pick);
      if (!pick || sidePick(pick) || seen.has(id) || !(Date.parse(pick.kickoff) > Date.now())) return false;
      seen.add(id);
      return true;
    }).sort((a, b) => Date.parse(a.kickoff) - Date.parse(b.kickoff));
    listed = players.length;
    const todo = players.filter((pick) => {
      const hit = diveOf(pick);
      return !hit || !(hit.findings && hit.findings.length) || hit.keep === false || Date.now() - hit.at >= ttl(pick.kickoff);
    });
    await mapPool(todo, 2, async (pick) => {
      const row = await diveOne(pick, gameOf(pick, board), board);
      done += 1;
      if (row && row.keep === false) dropped += 1;
    });
    if (done) await saveDive();
  } catch (error) {
    failed = (error && error.message) || "The pick dive failed.";
    console.error("pick dive failed:", error);
  }
  await monitor.mark("dive", !failed, failed || `${done} picks read, ${dropped} walked, ${listed} on the list.`);
}

module.exports = { diveWarm, diveOf, diveOne, diveAsk, diveReady, pickKey };
