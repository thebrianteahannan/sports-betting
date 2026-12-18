/** A pasted bet slip, read into legs and checked against the live box score. */

const { execFileSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const { gradeLegs } = require("./slip-grade");
const OLLAMA = process.env.OLLAMA_URL || "http://127.0.0.1:11434";
const LOCAL_MODEL = process.env.BET_MODEL || "llama3.2";
const VISION = process.env.SLIP_MODEL || "qwen3-vl:8b-instruct";
const SWIFT = "/Users/brianhannan/Documents/PilotFish Sandbox/tools/sandbox_control/ocr_vision.swift";
const KEY = "bets/slips.json";
const ASK = `Read every leg on this bet slip. A 3-bet parlay has 3 legs. Do not merge legs into one.
A team to win is its own leg: player is the team, market is "to win", side is "win", line is null.
The line under the player name is the market. "ANY TIME TOUCHDOWN SCORER" is market "anytime touchdown", side is "", line is null. That is not a first touchdown, and it is not 2+ or 3+ touchdowns. "1ST TOUCHDOWN SCORER" is market "first touchdown", side is "", line is null. Do not swap those two.
To score 2+ or 3+ touchdowns only when the slip says that many: market is "to score 2+ touchdowns" or "to score 3+ touchdowns", side is "over", line is 2 or 3.
A player prop: player is the person in normal case, market is only the stat ("rushing yards"), side is over or under, line is the number.
match is the game line as printed, Away @ Home. when is "" when the slip says Today, otherwise YYYY-MM-DD.
odds is the parlay price. stake is the dollars risked, payout is the dollars paid if it wins. Use "" when that number is not printed. sport is NFL, NBA, NHL, MLB, WNBA, or NCAAF.
{"book":"","odds":"-101","stake":"$10.03","payout":"$20.00","legs":[{"player":"Commanders","market":"to win","side":"win","line":null,"match":"Eagles @ Commanders","when":"","sport":"NFL"},{"player":"Saquon Barkley","market":"rushing yards","side":"over","line":24.5,"match":"Eagles @ Commanders","when":"","sport":"NFL"}]}`;
const MONEY = `Read the wager and the payout on this bet slip. Return JSON only. {"stake":"$10.03","payout":"$20.00"} stake is the dollars risked. payout is what it pays if the bet wins. Use "" if that number is not printed.`;

function geminiKey() {
  return String(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "").trim().replace(/^["']|["']$/g, "");
}

function geminiModel() {
  return String(process.env.GEMINI_MODEL || "gemini-3.8-flash").trim() || "gemini-3.8-flash";
}

async function load(readKey) {
  const data = (await readKey(KEY)) || {};
  return { slips: Array.isArray(data.slips) ? data.slips : [] };
}

function grade(legs) {
  return gradeLegs(legs);
}

function done(leg) {
  return !!(leg && (leg.result === "won" || leg.result === "lost" || leg.result === "push"));
}

function pack(leg, prior) {
  const row = {
    player: leg.player || (prior && prior.player) || "",
    market: leg.market || (prior && prior.market) || "",
    side: leg.side || (prior && prior.side) || "",
    line: leg.line == null ? (prior && prior.line) : leg.line,
    match: leg.match || (prior && prior.match) || "",
    when: leg.when || (prior && prior.when) || "",
    sport: leg.sport || (prior && prior.sport) || "",
    espnId: leg.espnId || (prior && prior.espnId) || "",
    kickoff: leg.kickoff || (prior && prior.kickoff) || "",
  };
  if (!done(leg)) return row;
  row.result = leg.result;
  row.say = leg.say || "";
  row.text = leg.text || "";
  row.pace = leg.pace || "";
  row.chance = Number.isFinite(Number(leg.chance)) ? Number(leg.chance) : null;
  row.clock = leg.clock || "";
  if (typeof leg.have === "number") row.have = leg.have;
  return row;
}

function show(slip, legs) {
  const reached = legs.filter((leg) => leg.result === "won").length;
  const missed = legs.some((leg) => leg.result === "lost");
  const nums = legs.map((leg) => Number(leg.chance)).filter((n) => Number.isFinite(n));
  const chance = missed ? 0 : nums.length === legs.length && legs.length ? Math.max(0, Math.min(100, Math.round(nums.reduce((acc, n) => acc * (n / 100), 1) * 100))) : null;
  const base = missed ? "This bet missed." : legs.length && reached === legs.length ? "This bet is reached." : `${reached} of ${legs.length} ${legs.length === 1 ? "leg" : "legs"} reached.`;
  const line = missed || (legs.length && reached === legs.length) || chance == null ? base : `${base} ${chance}% to win this bet.`;
  return { id: slip.id, book: slip.book || "", odds: slip.odds || "", stake: slip.stake || "", payout: slip.payout || "", at: slip.at, shot: slip.shot || "", line, chance, legs };
}

async function slipList(user, readKey, writeKey) {
  const data = await load(readKey);
  const mine = data.slips.filter((row) => row.userId === user.id);
  let dirty = false;
  const slips = await Promise.all(mine.map(async (slip) => {
    const saved = slip.legs || [];
    const open = saved.filter((leg) => !done(leg));
    let fresh = [];
    if (open.length) {
      try { fresh = await grade(open); } catch (err) { console.error("slip grade:", err && err.message); fresh = open.map((leg) => ({ ...leg, say: "Waiting on the game.", result: "open", text: [leg.player, leg.market].filter(Boolean).join(" ") })); }
    }
    let at = 0;
    const legs = saved.map((leg) => (done(leg) ? leg : (fresh[at++] || leg)));
    const next = legs.map((leg, index) => pack(leg, saved[index]));
    if (JSON.stringify(next) !== JSON.stringify(saved)) { slip.legs = next; dirty = true; }
    if (!slip.money && slip.shot) {
      try {
        const money = await readMoney(String(slip.shot).split(",").pop());
        slip.stake = money.stake; slip.payout = money.payout; slip.money = true; dirty = true;
      } catch (err) { console.error("slip money:", err && err.message); }
    }
    return show(slip, legs);
  }));
  if (dirty) await writeKey(KEY, data);
  return { slips };
}

function parseSlip(text) {
  const start = String(text || "").indexOf("{");
  const end = String(text || "").lastIndexOf("}");
  let body = {};
  if (start >= 0 && end > start) {
    try { body = JSON.parse(String(text).slice(start, end + 1)); } catch (err) { body = {}; }
  }
  let legs = (Array.isArray(body.legs) ? body.legs : []).filter((leg) => leg && (leg.player || leg.market)).slice(0, 16);
  if (!legs.length) legs = openLegs(text).slice(0, 16);
  if (!legs.length) {
    console.error("slip read:", String(text || "").replace(/\s+/g, " ").slice(0, 300));
    throw new Error("I read that screenshot but found no legs on it.");
  }
  return { book: String(body.book || "").slice(0, 40), odds: String(body.odds || "").slice(0, 20), stake: dollars(body.stake), payout: dollars(body.payout), kind: String(body.kind || "").slice(0, 40), legs };
}

function dollars(value) {
  const text = String(value || "").replace(/[^0-9.]/g, "");
  const num = Number(text);
  if (!text || !Number.isFinite(num) || num <= 0) return "";
  return `$${num.toFixed(2)}`;
}

function parseMoney(text) {
  const start = String(text || "").indexOf("{");
  const end = String(text || "").lastIndexOf("}");
  let body = {};
  if (start >= 0 && end > start) { try { body = JSON.parse(String(text).slice(start, end + 1)); } catch (err) { body = {}; } }
  return { stake: dollars(body.stake), payout: dollars(body.payout) };
}

async function readMoney(image) {
  if (!(await localVision())) {
    const key = geminiKey();
    if (!key) return { stake: "", payout: "" };
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${geminiModel()}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      signal: AbortSignal.timeout(45000),
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ inlineData: { mimeType: "image/jpeg", data: image } }, { text: MONEY }] }], generationConfig: { maxOutputTokens: 200, temperature: 0 } }),
    });
    const payload = await response.json().catch(() => ({}));
    const text = ((((payload.candidates || [])[0] || {}).content || {}).parts || []).filter((part) => part && part.text && !part.thought).map((part) => part.text).join(" ");
    if (!response.ok || !text) throw new Error("I could not read the wager.");
    return parseMoney(text);
  }
  const response = await fetch(`${OLLAMA}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(90000),
    body: JSON.stringify({
      model: VISION, stream: false, format: "json", think: false,
      messages: [{ role: "system", content: "You read a sportsbook bet slip. Return JSON only." }, { role: "user", content: MONEY, images: [image] }],
      options: { temperature: 0, num_predict: 200 },
    }),
  });
  const payload = await response.json().catch(() => ({}));
  const raw = String((payload.message && (payload.message.content || payload.message.thinking)) || "");
  const text = raw.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  if (!response.ok || !text) throw new Error("Ollama did not read the wager.");
  return parseMoney(text);
}

function ocrShot(image, mime) {
  const ext = mime === "image/jpeg" ? ".jpg" : mime === "image/webp" ? ".webp" : mime === "image/gif" ? ".gif" : ".png";
  const file = path.join(os.tmpdir(), `slip-${process.pid}-${Date.now()}${ext}`);
  fs.writeFileSync(file, Buffer.from(image, "base64"));
  const env = { ...process.env, PATH: `/opt/homebrew/bin:/usr/local/bin:${process.env.PATH || ""}` };
  try {
    let text = "";
    const tess = fs.existsSync("/opt/homebrew/bin/tesseract") ? "/opt/homebrew/bin/tesseract" : "tesseract";
    try { text = execFileSync(tess, [file, "stdout", "-l", "eng", "--psm", "6"], { encoding: "utf8", timeout: 45000, maxBuffer: 2 * 1024 * 1024, env }).trim(); } catch (err) { text = ""; }
    if (text.length < 40 && fs.existsSync(SWIFT)) {
      try {
        const seen = execFileSync("/usr/bin/swift", [SWIFT, file], { encoding: "utf8", timeout: 90000, maxBuffer: 2 * 1024 * 1024, env }).trim();
        if (seen.length > text.length) text = seen;
      } catch (err) { text = text; }
    }
    return text;
  } finally {
    try { fs.unlinkSync(file); } catch (err) { /* temp shot is already gone */ }
  }
}

async function readWords(text, ask) {
  const response = await fetch(`${OLLAMA}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(45000),
    body: JSON.stringify({
      model: LOCAL_MODEL,
      stream: false,
      think: false,
      messages: [{ role: "user", content: `${ask || ASK}\n\nSlip text:\n${String(text).slice(0, 6000)}` }],
      options: { temperature: 0, num_predict: 1200 },
    }),
  });
  const payload = await response.json().catch(() => ({}));
  const raw = String((payload.message && (payload.message.content || payload.message.thinking)) || "");
  const spoken = raw.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  if (!response.ok || !spoken) throw new Error("Ollama did not read that screenshot. Start it on this Mac and paste again.");
  return parseSlip(spoken);
}

let visionAt = 0;
let visionOn = false;
async function localVision() {
  if (Date.now() - visionAt < 60000) return visionOn;
  visionAt = Date.now();
  try {
    const response = await fetch(`${OLLAMA}/api/tags`, { signal: AbortSignal.timeout(800) });
    const data = await response.json().catch(() => ({}));
    const names = (data.models || []).map((row) => row.name);
    visionOn = response.ok && names.some((name) => name === VISION || String(name).startsWith(`${VISION}:`));
  } catch (err) { visionOn = false; }
  return visionOn;
}

function openLegs(text) {
  const raw = String(text || "");
  const at = raw.search(/"legs"\s*:/);
  if (at < 0) return [];
  const start = raw.indexOf("[", at);
  if (start < 0) return [];
  const out = [];
  let i = start + 1;
  while (i < raw.length) {
    while (i < raw.length && /[\s,]/.test(raw[i])) i += 1;
    if (raw[i] !== "{") break;
    let depth = 0, quote = false, esc = false, j = i;
    for (; j < raw.length; j += 1) {
      const ch = raw[j];
      if (quote) {
        if (esc) esc = false;
        else if (ch === "\\") esc = true;
        else if (ch === "\"") quote = false;
        continue;
      }
      if (ch === "\"") quote = true;
      else if (ch === "{") depth += 1;
      else if (ch === "}") {
        depth -= 1;
        if (!depth) { j += 1; break; }
      }
    }
    if (depth) break;
    try {
      const leg = JSON.parse(raw.slice(i, j));
      if (leg && (leg.player || leg.market)) out.push(leg);
    } catch (err) { break; }
    i = j;
  }
  return out;
}

async function readStream(response, pull, onText) {
  const reader = response.body && response.body.getReader ? response.body.getReader() : null;
  if (!reader) return "";
  const decoder = new TextDecoder();
  let buf = "", text = "";
  const take = (line) => {
    const bit = pull(line);
    if (!bit) return;
    text += bit;
    if (onText) onText(text);
  };
  while (true) {
    const step = await reader.read();
    if (step.done) break;
    buf += decoder.decode(step.value, { stream: true });
    let cut;
    while ((cut = buf.indexOf("\n")) >= 0) {
      take(buf.slice(0, cut));
      buf = buf.slice(cut + 1);
    }
  }
  if (buf.trim()) take(buf);
  return text.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
}

function watchLegs(onLeg) {
  const seen = [];
  return (text) => {
    if (typeof onLeg !== "function") return;
    openLegs(text).forEach((leg, index) => {
      const key = JSON.stringify([leg.player, leg.market, leg.side, leg.line, leg.odds]);
      if (seen[index] === key) return;
      seen[index] = key;
      onLeg(leg, index);
    });
  };
}

async function readLocal(image, ask, onText) {
  let response;
  try {
    response = await fetch(`${OLLAMA}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(90000),
      body: JSON.stringify({
        model: VISION,
        stream: !!onText,
        format: "json",
        think: false,
        messages: [
          { role: "system", content: "You read a sportsbook bet slip. Return JSON only." },
          { role: "user", content: ask || ASK, images: [image] },
        ],
        options: { temperature: 0, num_predict: 1200 },
      }),
    });
  } catch (err) {
    throw new Error("Ollama did not read that screenshot. Start it on this Mac and paste again.");
  }
  if (onText) {
    const text = await readStream(response, (line) => {
      let chunk = {};
      try { chunk = JSON.parse(line); } catch (err) { return ""; }
      return (chunk.message && chunk.message.content) || "";
    }, onText);
    if (!response.ok || !text) throw new Error("Ollama did not read that screenshot. Start it on this Mac and paste again.");
    return parseSlip(text);
  }
  const payload = await response.json().catch(() => ({}));
  const raw = String((payload.message && (payload.message.content || payload.message.thinking)) || "");
  const text = raw.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  if (!response.ok || !text) throw new Error("Ollama did not read that screenshot. Start it on this Mac and paste again.");
  return parseSlip(text);
}

function slipCase(name) {
  return String(name || "").toLowerCase().replace(/(^|[\s'’-])([a-z])/g, (_, lead, letter) => lead + letter.toUpperCase());
}

function slipPlayers(image, mime, read) {
  if (!read || !image) return read;
  let text = "";
  try { text = ocrShot(image, mime); } catch (err) { return read; }
  const lines = String(text || "").split(/\n/).map((line) => line.trim()).filter(Boolean);
  const names = [];
  lines.forEach((line, index) => {
    if (!/any\s*time\s*td|anytime\s*td|any\s*time\s*touchdown/i.test(line)) return;
    const next = lines[index + 1] || "";
    if (!/^[A-Za-z][A-Za-z'’.\- ]{2,40}$/.test(next)) return;
    names.push(slipCase(next));
  });
  if (!names.length) return read;
  const known = (read.legs || []).map((leg) => String(leg.player || "").toLowerCase());
  const hit = names.filter((name) => known.some((player) => player.endsWith(name.toLowerCase().split(" ").pop())));
  if (hit.length === names.length || (read.legs || []).filter((leg) => leg && leg.player && leg.odds).length >= names.length) {
    read.legs = (read.legs || []).map((leg) => ({ ...leg, player: slipCase(leg.player || "") }));
    return read;
  }
  const match = String(((read.legs || []).find((leg) => leg.match) || {}).match || (text.match(/[A-Za-z][A-Za-z .']+\s@\s[A-Za-z][A-Za-z .']+/) || [""])[0]).trim();
  read.legs = names.map((player) => ({ player, market: "anytime touchdown", side: "", line: null, odds: "", stake: read.stake || "", match, ticket: 1 }));
  return read;
}

function today() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());
}

async function readShot(image, mime, ask) {
  const prompt = ask || ASK;
  if (await localVision()) {
    try { return await readLocal(image, prompt); } catch (err) {
      const text = ocrShot(image, mime);
      if (text.length >= 20) return readWords(text, prompt);
      throw err;
    }
  }
  const key = geminiKey();
  if (!key) throw new Error("This server has no GEMINI_API_KEY. Add that name in Hostinger and restart the Node app.");
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${geminiModel()}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    signal: AbortSignal.timeout(45000),
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ inlineData: { mimeType: mime, data: image } }, { text: prompt }] }],
      generationConfig: { maxOutputTokens: 8192, temperature: 0 },
    }),
  });
  const payload = await response.json().catch(() => ({}));
  const parts = ((((payload.candidates || [])[0] || {}).content || {}).parts || []);
  const text = parts.filter((part) => part && part.text && !part.thought).map((part) => part.text).join(" ");
  const why = (reply, body) => `${reply.status} ${String((body.error && body.error.message) || ((body.candidates || [])[0] || {}).finishReason || (body.promptFeedback && body.promptFeedback.blockReason) || "no text").slice(0, 160)}`;
  if (!response.ok || !text) {
    console.error("slip gemini read 1:", geminiModel(), why(response, payload));
    const again = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${geminiModel()}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      signal: AbortSignal.timeout(45000),
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ inlineData: { mimeType: mime, data: image } }, { text: prompt }] }] }),
    });
    const second = await again.json().catch(() => ({}));
    const more = ((((second.candidates || [])[0] || {}).content || {}).parts || []).filter((part) => part && part.text && !part.thought).map((part) => part.text).join(" ");
    if (!again.ok || !more) { console.error("slip gemini read 2:", geminiModel(), why(again, second)); throw new Error(`I could not read a bet on that screenshot. Gemini (${geminiModel()}) said: ${why(again, second)}.`); }
    return parseSlip(more);
  }
  return parseSlip(text);
}

async function slipPost(user, body, readKey, writeKey) {
  if (body && body.drop) {
    const data = await load(readKey);
    data.slips = data.slips.filter((row) => !(row.userId === user.id && row.id === String(body.id || "")));
    await writeKey(KEY, data);
    return slipList(user, readKey, writeKey);
  }
  const image = String((body && body.image) || "").split(",").pop();
  const blob = Buffer.from(image, "base64");
  const mime = blob[0] === 0x89 ? "image/png" : blob[0] === 0xff ? "image/jpeg" : blob[0] === 0x52 ? "image/webp" : "";
  if (!mime || blob.length < 32 || blob.length > 6 * 1024 * 1024) throw new Error("Paste a screenshot of the bet.");
  const read = await readShot(image, mime);
  const data = await load(readKey);
  data.slips.unshift({
    id: require("crypto").randomBytes(8).toString("hex"),
    userId: user.id,
    book: read.book,
    odds: read.odds,
    stake: read.stake || "",
    payout: read.payout || "",
    money: !!(read.stake || read.payout),
    at: new Date().toISOString(),
    shot: String((body && body.image) || "").startsWith("data:image/") && String(body.image).length < 1800000 ? String(body.image) : "",
    legs: read.legs.map((leg) => ({
      player: String(leg.player || "").slice(0, 80),
      market: String(leg.market || "").slice(0, 80),
      side: String(leg.side || "").toLowerCase(),
      line: Number(leg.line),
      match: String(leg.match || "").slice(0, 120),
      when: /^\d{4}-\d{2}-\d{2}$/.test(String(leg.when || "")) ? String(leg.when).slice(0, 10) : today(),
      sport: String(leg.sport || "").toUpperCase(),
    })),
  });
  data.slips = data.slips.filter((row) => row.userId === user.id).slice(0, 8).concat(data.slips.filter((row) => row.userId !== user.id)).slice(0, 80);
  await writeKey(KEY, data);
  return slipList(user, readKey, writeKey);
}

async function countCards(image) {
  if (!(await localVision()) || !image) return 0;
  try {
    const response = await fetch(`${OLLAMA}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(90000),
      body: JSON.stringify({
        model: VISION, stream: false, format: "json", think: false,
        messages: [{ role: "user", content: "Count the separate bet cards. Each card has its own wager. A parlay is one card. Return JSON {\"cards\":1}.", images: [image] }],
        options: { temperature: 0, num_predict: 40 },
      }),
    });
    const payload = await response.json().catch(() => ({}));
    const text = String((payload.message && (payload.message.content || payload.message.thinking)) || "");
    const n = Number((text.match(/"cards"\s*:\s*(\d+)/) || [])[1]);
    return Number.isFinite(n) ? n : 0;
  } catch (err) {
    return 0;
  }
}

async function readGeminiStream(image, mime, ask, onText) {
  const key = geminiKey();
  if (!key) throw new Error("This server has no GEMINI_API_KEY. Add that name in Hostinger and restart the Node app.");
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${geminiModel()}:streamGenerateContent?alt=sse`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    signal: AbortSignal.timeout(45000),
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ inlineData: { mimeType: mime, data: image } }, { text: ask }] }],
      generationConfig: { maxOutputTokens: 8192, temperature: 0 },
    }),
  });
  if (!response.ok) throw new Error("I could not read a bet on that screenshot.");
  const text = await readStream(response, (line) => {
    const raw = line.trim().replace(/^data:\s*/, "");
    if (!raw.startsWith("{")) return "";
    let chunk = {};
    try { chunk = JSON.parse(raw); } catch (err) { return ""; }
    const parts = ((((chunk.candidates || [])[0] || {}).content || {}).parts || []);
    return parts.filter((part) => part && part.text && !part.thought).map((part) => part.text).join("");
  }, onText);
  if (!text) throw new Error("I could not read a bet on that screenshot.");
  return parseSlip(text);
}

async function readShotStream(image, mime, ask, onLeg) {
  const found = [];
  const watch = watchLegs((leg, index) => { found[index] = leg; if (onLeg) onLeg(leg, index); });
  try {
    if (await localVision()) return await readLocal(image, ask, watch);
    return await readGeminiStream(image, mime, ask, watch);
  } catch (err) {
    if (err && (err.name === "TimeoutError" || err.name === "AbortError")) throw new Error("That read took too long. Paste it again.");
    const legs = found.filter((leg) => leg && (leg.player || leg.market));
    if (legs.length) return { book: "", odds: "", stake: "", payout: "", kind: "", legs };
    const read = await readShot(image, mime, ask);
    (read.legs || []).forEach((leg, index) => { if (onLeg) onLeg(leg, index); });
    return read;
  }
}

module.exports = { slipList, slipPost, readShot, readShotStream, countCards, slipPlayers };
