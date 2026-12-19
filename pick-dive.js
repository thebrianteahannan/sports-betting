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
  const names = [...text.matchAll(/\b[A-Z][A-Za-z'.-]+(?: [A-Z][A-Za-z'.-]+)+\b/g)].map((item) => item[0]);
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
  if (/wind|snow|rain|dome|outdoors/.test(line) && /pass|receiv|yard|shot|goal|run/.test(market)) return true;
  if (/coach|meeting|one-score|blowout/.test(line)) return true;
  return false;
}

function walks(line, pick) {
  const name = look.last(look.who(pick));
  const market = `${pick.market || ""} ${pick.label || ""} ${pick.text || ""}`.toLowerCase();
  if (name && OUT.test(line) && new RegExp(`\\b${name}\\b`, "i").test(line)) return true;
  if (name && HURT.test(line) && new RegExp(`\\b${name}\\b`, "i").test(line)) return true;
  const wind = Number((line.match(/wind[^\d]{0,12}(\d+)/i) || [])[1]);
  if (/pass|receiv|yard/.test(market) && ((wind >= 18) || /snow|heavy rain/i.test(line))) return true;
  const hist = line.match(/against the \S+ in (\d+) of the last (\d+)/i);
  if (hist && Number(hist[2]) >= 3 && Number(hist[1]) === 0 && !/under/i.test(market)) return true;
  return false;
}

function localFindings(pick, pack, bag) {
  const lines = [];
  const name = look.who(pick);
  const last = look.last(name);
  const market = `${pick.market || ""} ${pick.label || ""} ${pick.text || ""}`.toLowerCase();
  if (bag.history && /against the/.test(bag.history)) lines.push(bag.history.split(/(?<=\.)\s/)[0]);
  const wind = Number((String(pack.weather).match(/wind (\d+) mph/i) || [])[1]);
  const temp = Number((String(pack.weather).match(/(-?\d+) degrees/i) || [])[1]);
  if (/pass|receiv|yard/.test(market) && wind >= 15) lines.push(`Wind is ${wind} mph. That cuts the ${/pass/.test(market) ? "passing" : "receiving"} yards.`);
  if (/pass|receiv|yard/.test(market) && Number.isFinite(temp) && temp <= 32 && !/indoor/i.test(pack.weather)) lines.push(`The forecast is ${temp} degrees. That cuts the deep passing.`);
  const faces = String(bag.face || "").split(/draws|faces|against|runs at/).slice(1).join(" ");
  const defenderOut = faces.split(/,| and /).some((who) => {
    const bit = who.trim();
    return bit && new RegExp(bit.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i").test(pack.outs || "") && /out|doubtful/i.test(pack.outs || "");
  });
  if (bag.face && defenderOut) lines.push(`${bag.face.replace(/\.$/, "")}, and that defender is out.`);
  else if (bag.face && bag.history && /against the/.test(bag.history)) lines.push(`${bag.face.replace(/\.$/, "")}. ${bag.history.split(/(?<=\.)\s/)[0]}`);
  const script = String(pack.script || "").split(/(?<=\.)\s/).find((row) => /bench|sit|starters|lead|throw|run game|catch up|minutes|on the floor|fourth/i.test(row));
  if (script) lines.push(script);
  (bag.news || []).forEach((item) => {
    const blob = `${item.title} ${item.description}`;
    if (!new RegExp(`\\b${last}\\b`, "i").test(blob)) return;
    if (OUT.test(blob) || HURT.test(blob) || HUMAN.test(blob)) lines.push(item.title.replace(/\s+/g, " ").trim());
  });
  const gone = String(pack.outs || "");
  if (gone && name && new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i").test(gone) && /out/i.test(gone)) {
    const bit = gone.split(/(?<=\.)\s|[;]/).find((row) => new RegExp(look.last(name), "i").test(row) && /out/i.test(row));
    if (bit) lines.push(bit.replace(/\s+/g, " ").trim());
  }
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

async function diveOne(pick, game, board) {
  const key = pickKey(pick);
  const pack = await gamePack(game, board);
  const stamp = `${pack.stamp}|${pick.odds || ""}`;
  const hit = PICKS.get(key);
  if (hit && Date.now() - hit.at < ttl(pick.kickoff) && hit.stamp === stamp) return hit;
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
  let done = 0, dropped = 0, failed = "";
  try {
    const recs = require("./live-recs");
    const picked = await recs.recRankedList();
    const started = picked.span === "today" ? (await recs.recRanked(null, true)).ranked : [];
    const seen = new Set();
    const ranked = started.concat(picked.ranked || []).filter((pick) => {
      const id = pickKey(pick);
      if (!pick || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
    const cut = Math.max(1, Math.ceil(ranked.length * 0.25));
    const pool = ranked.slice(0, Math.max(cut, Math.min(16, ranked.length)));
    const games = new Map(((board && board.games) || []).map((game) => [`${game.match}|${game.kickoff}`, game]));
    await mapPool(pool, 2, async (pick) => {
      if (/^(spread|moneyline|total)$/i.test(String(pick.market || ""))) return;
      const game = games.get(`${pick.match}|${pick.kickoff}`) || { match: pick.match, kickoff: pick.kickoff, sport: pick.sport, awayName: String(pick.match || "").split(/\s+@\s+/)[0], homeName: String(pick.match || "").split(/\s+@\s+/)[1] };
      const row = await diveOne(pick, game, board);
      done += 1;
      if (row && row.keep === false) dropped += 1;
    });
  } catch (error) {
    failed = (error && error.message) || "The pick dive failed.";
    console.error("pick dive failed:", error);
  }
  await monitor.mark("dive", !failed, failed || `${done} picks read, ${dropped} walked.`);
}

module.exports = { diveWarm, diveOf, diveOne, pickKey };
