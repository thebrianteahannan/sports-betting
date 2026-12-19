/**
 * Hostinger site for the betting desk.
 *
 * hPanel → Node.js web app → import the GitHub repo.
 *   Node.js        20 or 22
 *   Entry file     server.js
 *   Build script   (empty)
 *   Package manager npm
 * Environment (do not commit these):
 *   SUPABASE_URL
 *   SUPABASE_SERVICE_ROLE_KEY
 *   STRIPE_SECRET_KEY
 *   STRIPE_WEBHOOK_SECRET
 *   SITE_URL (optional; used for password-reset links)
 *   RESEND_API_KEY (optional; password-reset email)
 *   or MAIL_USER + MAIL_PASS (Gmail app password / SMTP)
 *   MAIL_HOST MAIL_PORT MAIL_FROM (optional SMTP extras)
 * Local Mac reads the same names from .env. Hostinger sets them in hPanel.
 *
 * The Mac keeps pulling FanDuel and writes bets/board.json and bets/archive.json.
 */
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const zlib = require("zlib");
const { createIgnore } = require("./desk-ignore");
const { createAdmins } = require("./desk-admins");
const { createDocs } = require("./desk-docs"); const { chooseBet } = require("./choose-api");
const { createPull } = require("./desk-pull");
const { createNotes } = require("./desk-notes"); const { createShelve } = require("./desk-shelve");
const { createResearch } = require("./desk-research"); const { propLog } = require("./prop-log"); const { slipList, slipPost } = require("./slip-api"); const { howsPost, howsStream } = require("./hows-api"); const { parlayList, parlayPut, parlayArchive, bankGet, bankPut } = require("./parlay-api"); const friendsApi = require("./friends-api"); const chatApi = require("./chat-api").createChat(sb, readKey, writeKey, loadMembers);
const issuesApi = require("./issue-api");
const billing = require("./billing-api");
const passReset = require("./pass-reset");
const ROOT = __dirname;
loadEnv(path.join(ROOT, ".env"));
const sendDoc = createDocs(ROOT);
const STATIC = path.join(ROOT, "nfl_bets", "static");
const PORT = Number(process.env.PORT || 3000);
const CARDS = new Set(["chalk", "four", "plus", "hits", "todayBet", "band", "weekThree", "weekFive", "weekEven"]);
const RESULTS = new Set(["won", "lost", "push"]);
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".pdf": "application/pdf",
  ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml",
  ".ico": "image/x-icon", ".webmanifest": "application/manifest+json",
};

function loadEnv(file) {
  let text = "";
  try { text = fs.readFileSync(file, "utf8"); } catch { return; }
  for (const line of text.split("\n")) {
    const cut = line.trim();
    if (!cut || cut.startsWith("#") || !cut.includes("=")) continue;
    const name = cut.slice(0, cut.indexOf("=")).trim();
    const raw = cut.slice(cut.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "");
    if (name && !process.env[name]) process.env[name] = raw;
  }
}

function env(name) {
  return String(process.env[name] || "").trim().replace(/\/$/, "");
}

async function sb(pathname, options = {}) {
  const url = env("SUPABASE_URL");
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("Supabase is not configured on the host.");
  const response = await fetch(url + "/rest/v1/" + pathname, {
    method: options.method || "GET",
    headers: {
      apikey: key,
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
      Prefer: options.prefer || "return=representation",
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const text = await response.text();
  try { require("./egress").add(pathname, options.method || "GET", Buffer.byteLength(text || "")); } catch { /* the count must not break a read */ }
  if (!response.ok) throw new Error("Supabase " + response.status);
  return text ? JSON.parse(text) : null;
}

// Host-side kv cache: stops re-downloading board/archive/members on every poll.
const kvCache = new Map();
const KV_TTL_MS = 60 * 1000;

function kvTtl(key) {
  if (key === "bets/archive.json") return 60 * 60 * 1000;
  if (key === "bets/members.json" || key === "bets/activity.json") return 5 * 60 * 1000;
  return KV_TTL_MS;
}

async function readKey(key) {
  const hit = kvCache.get(key);
  if (hit && Date.now() - hit.at < kvTtl(key)) return hit.value;
  const rows = await sb("kv?k=eq." + encodeURIComponent(key) + "&select=v");
  const value = Array.isArray(rows) && rows[0] ? rows[0].v : null;
  if (value == null) kvCache.delete(key);
  else kvCache.set(key, { at: Date.now(), value });
  return value;
}

function newsKeep(news, games) {
  const now = Date.now();
  const span = { NFL: 4, NBA: 3, NHL: 3, MLB: 4, WNBA: 3 };
  const hold = 36 * 3600000;
  const tail = (name) => String(name || "").toLowerCase().trim().split(/\s+/).pop();
  const kickOf = (match) => {
    const exact = (games || []).find((game) => game && game.match === match);
    if (exact) return Date.parse(exact.kickoff);
    const [away, home] = String(match || "").split(/\s+@\s+/);
    const hit = (games || []).find((game) => {
      const [a, h] = String((game && game.match) || "").split(/\s+@\s+/);
      return tail(a) && tail(a) === tail(away) && tail(h) === tail(home);
    });
    return hit ? Date.parse(hit.kickoff) : NaN;
  };
  const soft = (item) => /^(claimed|waived|news|role|snaps|report|workout|weather)$/.test(item.status || "") || /\bthis (?:season|year)\b|\bnot this week\b/i.test(`${item.title || ""} ${item.line || ""}`);
  const seen = new Set();
  const kept = [];
  (news || []).forEach((item) => {
    if (!item || !item.published) return;
    const kick = kickOf(item.match);
    const age = now - Date.parse(item.published);
    if (!Number.isFinite(age) || age < 0) return;
    const onBoard = Number.isFinite(kick) && now <= kick + (span[item.sport] || 3) * 3600000;
    if (!onBoard && age > hold) return;
    const key = String(item.title || item.player || "").trim().toLowerCase();
    if (!key || seen.has(key)) return;
    seen.add(key);
    const live = age <= (soft(item) ? 2 : 6) * 3600000;
    kept.push({ ...item, old: !!(item.old || !live) });
  });
  kept.sort((a, b) => (a.old === b.old ? 0 : a.old ? 1 : -1) || Date.parse(b.published || 0) - Date.parse(a.published || 0));
  return kept;
}

function plainBeats(stored) {
  const breaks = stored && Array.isArray(stored.breaks) ? stored.breaks : [];
  return breaks.filter((row) => row && row.player && row.match && row.published).slice(0, 40).map((row) => ({
    player: row.player, team: row.team || "", nick: row.nick || "", match: row.match, sport: row.sport || "", status: row.status || "", source: row.source || "", voice: row.voice || "", title: row.title || "", published: row.published || "", read: [], props: [], line: "", bets: [], old: false,
  }));
}

async function writeKey(key, value) {
  await sb("kv", {
    method: "POST",
    prefer: "resolution=merge-duplicates,return=minimal",
    body: { k: key, v: value },
  });
  kvCache.set(key, { at: Date.now(), value });
}

function kvSweep() {
  const now = Date.now();
  for (const [key, hit] of kvCache) {
    if (!hit || now - hit.at >= kvTtl(key)) kvCache.delete(key);
  }
}

function memView() {
  const heap = process.memoryUsage();
  let who = {};
  let choose = {};
  try { who = require("./who-api").cacheStats() || {}; } catch (error) {}
  try { choose = require("./choose-api").cacheStats() || {}; } catch (error) {}
  return {
    rss: heap.rss,
    heapUsed: heap.heapUsed,
    heapTotal: heap.heapTotal,
    kvCache: kvCache.size,
    who,
    choose,
  };
}

function archiveTagOf(rows) {
  return crypto.createHash("sha1").update(JSON.stringify(rows || [])).digest("hex").slice(0, 12);
}

function shortTicket(row) {
  if (!row || !row.result || row.result === "open") return row;
  const next = {};
  Object.keys(row).forEach((key) => {
    if (key === "legs" || key === "copy" || key === "why" || key === "groups" || key === "story" || key === "note" || key === "notes") return;
    const value = row[key];
    if (key === "how" && String(value || "").length > 40) return;
    if (typeof value === "string" && value.length > 180 && key !== "title") return;
    next[key] = value;
  });
  next.legs = (Array.isArray(row.legs) ? row.legs : []).map((leg) => {
    if (!leg || typeof leg !== "object") return { label: String(leg || "") };
    const lean = {};
    Object.keys(leg).forEach((key) => {
      if (key === "copy" || key === "why" || key === "note" || key === "notes" || key === "story") return;
      const value = leg[key];
      if (typeof value === "string" && value.length > 180 && key !== "label") return;
      lean[key] = value;
    });
    return lean;
  });
  return next;
}

async function readArchiveDoc() {
  const data = (await readKey("bets/archive.json")) || {};
  const tickets = Array.isArray(data.tickets) ? data.tickets : [];
  const short = tickets.map(shortTicket);
  if (JSON.stringify(short).length < JSON.stringify(tickets).length) {
    const tag = await writeArchive(short);
    return { tickets: short, tag };
  }
  const tag = typeof data.tag === "string" && data.tag ? data.tag : archiveTagOf(tickets);
  return { tickets, tag };
}

async function writeArchive(tickets) {
  const rows = (Array.isArray(tickets) ? tickets : []).map(shortTicket);
  const tag = archiveTagOf(rows);
  await writeKey("bets/archive.json", { tickets: rows, tag });
  return tag;
}

async function board() {
  return (await readKey("bets/board.json")) || {};
}

async function archive() {
  return (await readArchiveDoc()).tickets;
}

const { ignoreView, sweepIgnored } = createIgnore(readKey, writeKey, archive);
const pullLive = createPull(readKey, writeKey, ROOT);
const { adminList, whoIsHere, setMemberAdmin, dropMember, resetMemberPass, saveAsk, noteTaste, saveRated } = createAdmins(readKey, writeKey);
const { list: noteList, save: noteSave } = createNotes(readKey, writeKey); const { cards: shelvedCards, save: shelveSave } = createShelve(readKey, writeKey);
const researchBet = createResearch(readKey);

async function picks() {
  const data = (await readKey("bets/picks.json")) || { picks: [] };
  return Array.isArray(data.picks) ? data.picks : [];
}

async function publicBoard() {
  const data = await board();
  const arch = await readArchiveDoc();
  data.archive = arch.tickets;
  data.archiveTag = arch.tag;
  data.picks = await picks();
  data.shelved = await shelvedCards();
  return data;
}

function leg(row) {
  return { label: String(row.label || ""), odds: row.odds, pct: String(row.pct || "") };
}

function labels(row) {
  const names = (row.legs || []).map((item) => String(item.label || ""));
  for (const group of row.groups || []) {
    names.push(String(group.title || ""));
    for (const item of group.legs || []) names.push(String(item.label || ""));
  }
  return names.join("|");
}

async function savePick(cardId, groupTitle) {
  const data = await board();
  let card = data[cardId];
  if (!CARDS.has(cardId) || !card) throw new Error("That card is not on the board.");
  if (groupTitle) {
    const chosen = (card.groups || []).find((group) => group.title === groupTitle);
    if (!chosen) throw new Error("That stack is not on the board.");
    card = {
      ...card,
      title: (card.title || "Pick") + " · " + groupTitle,
      legs: chosen.legs || [],
      groups: [],
      american: Number(String(chosen.price || "").replace("+", "")) || card.american,
    };
  }
  const fresh = {
    id: crypto.randomBytes(6).toString("hex"),
    card: cardId,
    title: String(card.title || "Pick"),
    game: String(card.game || ""),
    american: card.american,
    impliedPct: card.impliedPct,
    copy: String(card.copy || ""),
    legs: (card.legs || []).map(leg),
    groups: (card.groups || []).map((group) => ({
      title: String(group.title || ""),
      price: String(group.price || ""),
      pct: String(group.pct || ""),
      legs: (group.legs || []).map(leg),
    })),
    savedAt: new Date().toISOString(),
    result: "open",
  };
  if (!fresh.legs.length && !fresh.groups.length) throw new Error("That card has no bet to save.");
  const rows = await picks();
  const prior = rows.find((row) => row.result === "open" && row.card === cardId && row.american === fresh.american && labels(row) === labels(fresh));
  if (prior) return { picks: rows, pick: prior, already: true };
  rows.unshift(fresh);
  await writeKey("bets/picks.json", { picks: rows });
  return { picks: rows, pick: fresh, already: false };
}

async function dropPick(id) {
  const rows = await picks();
  const found = rows.find((row) => String(row.id) === id && row.result === "open");
  if (!found) throw new Error("That pick is not saved.");
  const next = rows.filter((row) => row !== found);
  await writeKey("bets/picks.json", { picks: next });
  return { picks: next };
}

async function settlePick(id, result) {
  if (!RESULTS.has(result)) throw new Error("Mark it won, lost, or push.");
  const rows = await picks();
  const found = rows.find((row) => String(row.id) === id);
  if (!found) throw new Error("That pick is not saved.");
  if (found.result !== "open") throw new Error("That pick is already marked.");
  found.result = result;
  found.settledAt = new Date().toISOString();
  await writeKey("bets/picks.json", { picks: rows });
  return { picks: rows, pick: found };
}

function signature(row) {
  const legs = (row.legs || []).map((item) => String(item.label || "") + "|" + item.odds).join("||");
  return String(row.card || "") + "\n" + String(row.title || "") + "\n" + legs;
}

async function markGood(id, cardId, groupTitle, stars) {
  const data = await board();
  const rows = await archive();
  let found = [];
  if (id) found = rows.filter((row) => String(row.id) === id);
  else if (cardId && data[cardId]) {
    const card = data[cardId];
    const packs = groupTitle
      ? (card.groups || []).filter((group) => group.title === groupTitle)
      : card.groups && card.groups.length
        ? card.groups
        : [{ title: card.title, legs: card.legs || [] }];
    const keys = new Set(packs.map((pack) => {
      let title = card.title || "Bet";
      if (card.groups && card.groups.length) title += " · " + (pack.title || groupTitle || "Stack");
      const legs = (pack.legs || []).map((item) => String(item.label || "") + "|" + item.odds).join("||");
      return cardId + "\n" + title + "\n" + legs;
    }));
    found = rows.filter((row) => keys.has(signature(row)));
  }
  if (!found.length) throw new Error("That bet is not on record yet.");
  const current = (row) => (row.stars != null && row.stars !== "" ? Number(row.stars) || 0 : (row.good ? 1 : 0));
  let next = stars == null || stars === "" ? (found.every((row) => current(row) > 0) ? 0 : 1) : Math.max(0, Math.min(5, Number(stars) || 0));
  if (stars != null && stars !== "" && next && found.every((row) => current(row) === next)) next = 0;
  for (const row of found) {
    row.stars = next;
    row.good = next > 0;
    if (next) row.goodAt = new Date().toISOString();
    else delete row.goodAt;
  }
  await writeArchive(rows);
  return { archive: rows };
}

async function settleArchive(id, result) {
  if (!RESULTS.has(result)) throw new Error("Mark it won, lost, or push.");
  const rows = await archive();
  const found = rows.find((row) => String(row.id) === id);
  if (!found) throw new Error("That bet is not on record.");
  if (found.result && found.result !== "open") throw new Error("That bet is already marked.");
  found.result = result;
  found.settledAt = new Date().toISOString();
  found.how = "marked here";
  await writeArchive(rows);
  return { archive: rows };
}

function sendPage(res, html) {
  const id = JSON.stringify(require("./site-build").id());
  send(res, 200, String(html).replace('window.SITE_BUILD=""', `window.SITE_BUILD=${id}`), TYPES[".html"], "no-store, no-cache, must-revalidate, max-age=0");
}

const zipMemo = new Map();

function zipBody(res, plain, type) {
  const kind = String(type || "");
  if (!res.gzipOk || plain.length < 1024 || !/javascript|text\/css|json/.test(kind)) return plain;
  const key = crypto.createHash("sha1").update(plain).digest("hex");
  let hit = zipMemo.get(key);
  if (!hit) {
    hit = zlib.gzipSync(plain);
    zipMemo.set(key, hit);
    if (zipMemo.size > 30) zipMemo.delete(zipMemo.keys().next().value);
  }
  return hit;
}

function send(res, code, body, type, cache) {
  const plain = Buffer.isBuffer(body) ? body : Buffer.from(body);
  const raw = zipBody(res, plain, type);
  const headers = {
    "Content-Type": type || "application/json; charset=utf-8",
    "Cache-Control": cache || "no-store",
    "Content-Length": raw.length,
  };
  if (raw !== plain) { headers["Content-Encoding"] = "gzip"; headers.Vary = "Accept-Encoding"; }
  res.writeHead(code, headers);
  res.end(raw);
}

function sendJson(res, payload, code, headers) {
  // Do not bail on req.aborted — Node can mark that during a long choose while the socket is still live.
  if (!res || res.destroyed || res.writableEnded) return;
  const plain = Buffer.from(JSON.stringify(payload));
  const raw = zipBody(res, plain, "application/json; charset=utf-8");
  res.writeHead(code || 200, Object.assign({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Length": raw.length,
  }, raw !== plain ? { "Content-Encoding": "gzip", Vary: "Accept-Encoding" } : {}, headers || {}));
  res.end(raw);
}

function cookieToken(req) {
  const hit = String(req.headers.cookie || "").split(";").map((part) => part.trim()).find((part) => part.startsWith("pod="));
  return hit ? hit.slice(4) : "";
}

function passHash(password, salt) {
  return crypto.pbkdf2Sync(password, Buffer.from(salt, "hex"), 120000, 32, "sha256").toString("hex");
}

const TRIAL_MS = 7 * 24 * 60 * 60 * 1000;

function isAdmin(user) {
  const email = String(user && user.email || "").trim().toLowerCase();
  return email === "bthannan@gmail.com" || email === "parlayoftheday11@gmail.com" || Boolean(user && user.admin);
}

function trialEndsAt(from) {
  return new Date((Number.isFinite(from) ? from : Date.now()) + TRIAL_MS).toISOString();
}

function trialActive(user) {
  const end = Date.parse(user && user.trialEndsAt || "");
  return Number.isFinite(end) && end > Date.now();
}

function boardOpen(user) {
  if (!user) return false;
  if (isAdmin(user)) return true;
  if (paidPlan(user) === "pro") return true;
  return trialActive(user);
}

function ensureTrial(user) {
  if (!user || isAdmin(user) || paidPlan(user) === "pro" || user.trialEndsAt) return false;
  user.trialEndsAt = trialEndsAt();
  user.beta = true;
  return true;
}

function cleanState(value) {
  const state = String(value || "").trim().toUpperCase();
  if (!"AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split(" ").includes(state)) throw new Error("Choose your state.");
  return state;
}

function cleanBook(value) {
  const book = String(value || "").trim().toLowerCase();
  if (!["fanduel", "hardrock", "draftkings", "betmgm", "thescore"].includes(book)) throw new Error("Choose your sportsbook.");
  return book;
}

function cleanBooks(value) {
  const allowed = ["fanduel", "hardrock", "draftkings", "betmgm", "thescore"];
  const books = [...new Set((Array.isArray(value) ? value : [value]).map((item) => String(item || "").trim().toLowerCase()).filter((item) => allowed.includes(item)))];
  if (!books.length) throw new Error("Choose your sportsbooks.");
  return books;
}

function cleanBorn(value) {
  const born = String(value || "").trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(born);
  if (!match) throw new Error("Enter your date of birth.");
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) throw new Error("Enter your date of birth.");
  const [ty, tm, td] = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()).split("-").map(Number);
  let age = ty - year;
  if (tm < month || (tm === month && td < day)) age -= 1;
  if (age < 21) throw new Error("You have to be 21 to use this site.");
  if (year < ty - 120) throw new Error("Enter your date of birth.");
  return born;
}

function paidPlan(user) {
  const plan = user.plan || "free";
  if (plan !== "pro") return "free";
  if (["active", "trialing", "past_due"].includes(user.subStatus || "")) return plan;
  return "free";
}

function publicMember(user) {
  const plan = paidPlan(user);
  const trial = trialActive(user);
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    plan,
    planInterval: user.planInterval || "",
    subStatus: user.subStatus || "",
    periodEnd: user.periodEnd || "",
    billing: Boolean(user.stripeCustomerId),
    admin: isAdmin(user),
    beta: Boolean(user.beta),
    trial,
    trialEndsAt: user.trialEndsAt || "",
    board: boardOpen(user),
    state: user.state || "",
    book: user.book || (Array.isArray(user.books) && user.books[0]) || "",
    books: Array.isArray(user.books) && user.books.length ? user.books : (user.book ? [user.book] : []),
    sleeper: user.sleeper || "",
    hide: user.hide || {},
    teams: Array.isArray(user.teams) ? user.teams : null,
    league: user.league || null,
    born: user.born || "",
    fullAt: user.fullAt || "",
    listed: user.listed !== false,
    bankroll: user.bankroll === true,
    mustChangePass: Boolean(user.mustChangePass),
  };
}

function memberRecord(data) {
  return {
    users: Array.isArray(data && data.users) ? data.users : [],
    sessions: data && data.sessions && typeof data.sessions === "object" ? data.sessions : {},
  };
}

async function saveMembers(data) {
  await writeKey("bets/members.json", memberRecord(data));
}

async function loadActivity() {
  const parked = await readKey("bets/activity.json");
  if (parked && Array.isArray(parked.activity)) return parked.activity;
  const data = (await readKey("bets/members.json")) || {};
  const rows = Array.isArray(data.activity) ? data.activity.slice(0, 400) : [];
  if (rows.length) {
    await writeKey("bets/activity.json", { activity: rows });
    await saveMembers(data);
  }
  return rows;
}

async function saveActivity(rows) {
  await writeKey("bets/activity.json", { activity: (Array.isArray(rows) ? rows : []).slice(0, 400) });
}

async function loadMembers() {
  const data = (await readKey("bets/members.json")) || {};
  const users = Array.isArray(data.users) ? data.users : [];
  let dirty = false;
  users.forEach((user) => { if (ensureTrial(user)) dirty = true; });
  const next = memberRecord({ users, sessions: data.sessions });
  if (Array.isArray(data.activity) && data.activity.length) {
    const parked = await readKey("bets/activity.json");
    if (!parked || !Array.isArray(parked.activity) || !parked.activity.length) {
      await writeKey("bets/activity.json", { activity: data.activity.slice(0, 400) });
    }
    dirty = true;
  }
  if (dirty) await saveMembers(next);
  return next;
}

function refuseBoard(res, user) {
  if (!user) { sendJson(res, { error: "Sign in." }, 401); return true; }
  if (user.mustChangePass) {
    sendJson(res, { error: "Set a new password first.", code: "must_change_pass" }, 403);
    return true;
  }
  if (boardOpen(user)) return false;
  sendJson(res, { error: "Your free trial is over. Sign up for a membership to continue.", code: "trial_over" }, 402);
  return true;
}

async function memberFrom(req) {
  const token = cookieToken(req);
  if (!token) return null;
  const data = await loadMembers();
  const session = data.sessions[token];
  if (!session || Number(session.expires) < Date.now() / 1000) return null;
  const user = data.users.find((row) => row.id === session.userId);
  const then = user ? Date.parse(user.lastLogin || "") : NaN;
  if (user && (!Number.isFinite(then) || Date.now() - then >= 600000)) {
    user.lastLogin = new Date().toISOString();
    await saveMembers(data);
  }
  try { require("./egress").noteUser(user); } catch { /* the count must not break a request */ }
  return user || null;
}

async function memberProfile(user) {
  const activity = (await loadActivity()).filter((row) => row.userId === user.id).slice(0, 30);
  return { member: publicMember(user), activity };
}

async function openSession(data, user) {
  const token = crypto.randomBytes(24).toString("hex");
  data.sessions[token] = { userId: user.id, expires: Date.now() / 1000 + 60 * 60 * 24 * 30 };
  await saveMembers(data);
  return token;
}

async function loadReports() {
  const data = (await readKey("bets/reports.json")) || {};
  return { reports: Array.isArray(data.reports) ? data.reports : [] };
}

function reportView(row, mine) {
  return { id: row.id, name: row.name || "", strategy: row.strategy || "", story: row.story || "", at: row.at || "", decision: row.decision || "", mine: Boolean(mine) };
}

async function noteMember(user, kind, detail) {
  const rows = await loadActivity();
  rows.unshift({ id: crypto.randomBytes(6).toString("hex"), userId: user.id, kind, at: new Date().toISOString(), detail });
  await saveActivity(rows);
}

function readRaw(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > 1000000) { reject(new Error("That notice was too large.")); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      const text = Buffer.concat(chunks).toString("utf8");
      if (!text) return resolve({});
      try {
        resolve(JSON.parse(text));
      } catch (err) {
        reject(err);
      }
    });
  });
}

function keepFor(url) {
  return /\.html$/.test(url.pathname) ? "no-store" : url.searchParams.has("v") ? "public, max-age=31536000, immutable" : "public, max-age=3600";
}

function bundleHit(url) {
  const path = url.pathname;
  let match = path.match(/^\/bundle\/([a-f0-9]{12})\.(js|css)$/);
  if (match) return { kind: match[2] === "js" ? "js" : "css", hash: match[1] };
  match = path.match(/^\/bundle-soon\/([a-f0-9]{12})\.(js|css)$/);
  if (match) return { kind: match[2] === "js" ? "soon" : "soonCss", hash: match[1] };
  match = path.match(/^\/bundle-more\/([a-f0-9]{12})\.css$/);
  if (match) return { kind: "moreCss", hash: match[1] };
  match = path.match(/^\/bundle-more\/([a-f0-9]{12})\/(\d+)\.js$/);
  if (match) return { kind: "part", hash: match[1], part: Number(match[2]) };
  return null;
}

function sendBundle(res, hash, current, body, type) {
  if (body == null) { sendJson(res, { error: "not found" }, 404); return; }
  send(res, 200, body, type, hash === current ? "public, max-age=31536000, immutable" : "no-store");
}

function serveStatic(res, name, cache) {
  const file = path.join(STATIC, name);
  if (!file.startsWith(STATIC)) {
    sendJson(res, { error: "not found" }, 404);
    return;
  }
  fs.readFile(file, (err, data) => {
    if (err) {
      sendJson(res, { error: "not found" }, 404);
      return;
    }
    send(res, 200, data, TYPES[path.extname(file)] || "application/octet-stream", cache);
  });
}

const server = http.createServer((req, res) => require("./egress").scope(() => onRequest(req, res)));

async function onRequest(req, res) {
  res.gzipOk = /\bgzip\b/.test(String(req.headers["accept-encoding"] || ""));
  const url = new URL(req.url || "/", "http://localhost");
  pageHold += 1;
  try {
    if (req.method === "GET" && ["/build", "/recommended", "/history", "/movement", "/bets", "/strategies", "/fantasy"].includes(url.pathname)) {
      res.writeHead(302, { Location: "/", "Cache-Control": "no-store" });
      res.end();
      return;
    }
    if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
      let made = null;
      try { if (!url.searchParams.has("nobundle")) made = require("./script-bundle").bundlePage(); } catch (error) { console.error("script bundle failed:", error); }
      if (made) sendPage(res, made.page); else sendPage(res, fs.readFileSync(path.join(STATIC, "index.html"), "utf8"));
      return;
    }
    if (req.method === "GET" && bundleHit(url)) {
      const hit = bundleHit(url);
      const made = require("./script-bundle").bundlePage();
      if (hit.kind === "js") sendBundle(res, hit.hash, made.hash, made.body, TYPES[".js"]);
      else if (hit.kind === "css") sendBundle(res, hit.hash, made.cssHash, made.css, TYPES[".css"]);
      else if (hit.kind === "soon") sendBundle(res, hit.hash, made.soonHash, made.soon, TYPES[".js"]);
      else if (hit.kind === "soonCss") sendBundle(res, hit.hash, made.soonCssHash, made.soonCss, TYPES[".css"]);
      else if (hit.kind === "moreCss") sendBundle(res, hit.hash, made.moreCssHash, made.moreCss, TYPES[".css"]);
      else sendBundle(res, hit.hash, made.partHashes[hit.part], made.parts[hit.part], TYPES[".js"]);
      return;
    }
    if (req.method === "GET" && url.pathname === "/bundle.js") {
      send(res, 200, require("./script-bundle").bundlePage().body, TYPES[".js"], "no-store");
      return;
    }
    if (req.method === "GET" && url.pathname === "/bundle-soon.js") {
      send(res, 200, require("./script-bundle").bundlePage().soon, TYPES[".js"], "no-store");
      return;
    }
    if (req.method === "GET" && url.pathname === "/bundle-soon.css") {
      send(res, 200, require("./script-bundle").bundlePage().soonCss, TYPES[".css"], "no-store");
      return;
    }
    if (req.method === "GET" && url.pathname === "/bundle-more.js") {
      const made = require("./script-bundle").bundlePage();
      const part = url.searchParams.get("part");
      if (part != null) {
        const body = made.parts[Number(part)];
        if (body == null) { sendJson(res, { error: "not found" }, 404); return; }
        send(res, 200, body, TYPES[".js"], "no-store");
        return;
      }
      send(res, 200, made.more, TYPES[".js"], "no-store");
      return;
    }
    if (req.method === "GET" && url.pathname === "/bundle.css") {
      send(res, 200, require("./script-bundle").bundlePage().css, TYPES[".css"], "no-store");
      return;
    }
    if (req.method === "GET" && url.pathname === "/bundle-more.css") {
      send(res, 200, require("./script-bundle").bundlePage().moreCss, TYPES[".css"], "no-store");
      return;
    }
    if (req.method === "GET" && ["/app.css", "/app.js", "/desk.css", "/desk.js", "/choose.js", "/lessons.js", "/swipe.js", "/stars.js", "/filters.js", "/members.js", "/billing.js", "/ones.js", "/stack.js", "/stack-more.js", "/game-stacks.js", "/game-four.js", "/stack-grade.js", "/close-calls.js", "/nba-script.js", "/blowout-proof.js", "/hows.js", "/player-card.js", "/find.js", "/game-note.js", "/sift.js", "/find-sort.js", "/find-roster.js", "/club-theme.css", "/club-theme.js", "/tray-stack.js", "/club-colors.js", "/prop-seek.js", "/band-pick.js", "/top-bar.css", "/top-bar.js", "/game-guide.js", "/bet-shot.js", "/game-short.js", "/game-until.js", "/game-done.js", "/home-games.js", "/home-games.css", "/team-marks.js", "/rec-dial.js", "/rec-page.js", "/fav-teams.js", "/parlay-save.js", "/parlay-archive.js", "/friends.js", "/site-qr.js", "/site-qr.css", "/bird-tips.js", "/gate-sample.js", "/gate-sample.css", "/manifest.webmanifest", "/tv-ticker.js", "/tv-ticker.css", "/tv-lazy.js", "/leg-hist.js", "/leg-swap.js", "/leg-new.js", "/search-habit.js", "/habit-watch.js", "/live-stats.js", "/td-dive.js", "/prop-lines.js", "/reports.js", "/admin.js", "/data-monitor.js", "/slider-try.js", "/slider-try.css", "/row-slide.js", "/row-slide.css", "/sharecard.js", "/states.js", "/states.css", "/ask-bet.js", "/bet-ask.js", "/ask-bet.css", "/find-tray.css", "/slip.js", "/us-map.svg", "/doc-view.html", "/live.js", "/live-shot.js", "/live-read.js", "/live-pace.js", "/tray-live.js", "/who-bets.js", "/tray-live.css", "/rec-leg-tools.js", "/rec-leg-tools.css", "/tray-lock.js", "/tray-lock.css", "/leg-role.js", "/leg-role.css", "/leg-boost.js", "/rec-parlays.js", "/edge-prove.js", "/tag-stacks.js", "/edge-styles.js", "/rec-hit.js", "/price-trend.js", "/price-moves.js", "/start-picks.js", "/start-picks.css", "/manage-bets.js", "/manage-more.js", "/manage-bets.css", "/bank.js", "/slate-bet.js", "/fantasy.js", "/fantasy-seek.js", "/fantasy-admin.js", "/fantasy.css", "/quick-add.js", "/issue-ball.js", "/issue-ball.css", "/stack-brief.js", "/stack-brief.css", "/shared-tab.js", "/shared-tab.css", "/team-recs.js", "/team-recs.css", "/bet-from.js", "/bet-from.css", "/leg-hedge.js", "/leg-steady.js", "/leg-steady.css", "/stack-saved.js", "/stack-saved.css", "/chat.js", "/chat-card.js", "/chat.css", "/live.css", "/logo.png", "/favicon.ico", "/share-template.jpg"].includes(url.pathname)) {
      serveStatic(res, url.pathname.slice(1), keepFor(url));
      return;
    }
    if (req.method === "GET" && url.pathname.startsWith("/scene/") && !url.pathname.includes("..")) {
      serveStatic(res, url.pathname.slice(1), keepFor(url));
      return;
    }
    if (req.method === "GET" && url.pathname.startsWith("/marks/") && !url.pathname.includes("..")) {
      serveStatic(res, url.pathname.slice(1), keepFor(url));
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/admin/egress") {
      const user = await memberFrom(req);
      if (!user || !isAdmin(user)) { sendJson(res, { error: "Sign in as an admin." }, 403); return; }
      sendJson(res, require("./egress").view());
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/admin/monitor") {
      const user = await memberFrom(req);
      if (!user || !isAdmin(user)) { sendJson(res, { error: "Sign in as an admin." }, 403); return; }
      sendJson(res, await require("./data-monitor").view().catch(() => ({ jobs: [] })));
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/admin/mem") {
      const user = await memberFrom(req);
      if (!user || !isAdmin(user)) { sendJson(res, { error: "Sign in as an admin." }, 403); return; }
      kvSweep();
      sendJson(res, memView());
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/admin/here") {
      const user = await memberFrom(req);
      if (!user || !isAdmin(user)) { sendJson(res, { error: "Sign in as an admin." }, 403); return; }
      sendJson(res, await whoIsHere());
      return;
    }
    if ((req.method === "GET" && url.pathname === "/api/admin") || ((req.method === "GET" || req.method === "HEAD") && url.pathname.startsWith("/api/admin/doc/"))) {
      const user = await memberFrom(req);
      if (!user || !isAdmin(user)) { sendJson(res, { error: "Sign in as an admin." }, 403); return; }
      if (url.pathname !== "/api/admin") { sendDoc(req, res, decodeURIComponent(url.pathname.slice(15))); return; }
      sendJson(res, await adminList());
      return;
    }
    if (req.method === "GET" && (url.pathname === "/api/chat" || url.pathname === "/api/chat/room")) { const user = await memberFrom(req); if (refuseBoard(res, user)) return; try { sendJson(res, url.pathname === "/api/chat" ? await chatApi.list(user) : await chatApi.read(user, url.searchParams.get("id") || "", url.searchParams.get("after"), url.searchParams.get("from"))); } catch (error) { sendJson(res, { error: String((error && error.message) || error) }, 400); } return; }
    if (req.method === "GET" && url.pathname === "/api/chat/shot") {
      const user = await memberFrom(req);
      if (refuseBoard(res, user)) return;
      try {
        const row = await chatApi.shotGet(user, url.searchParams.get("id") || "");
        const blob = Buffer.from(row.image, "base64");
        res.writeHead(200, { "Content-Type": row.mime || "image/jpeg", "Cache-Control": "private, max-age=86400", "Content-Length": blob.length });
        res.end(blob);
      } catch (error) { sendJson(res, { error: String((error && error.message) || error) }, 404); }
      return;
    }
    if (req.method === "GET" && (url.pathname === "/api/friends" || url.pathname === "/api/shared")) { const user = await memberFrom(req); if (refuseBoard(res, user)) return; sendJson(res, url.pathname === "/api/friends" ? await friendsApi.friendsView(user, readKey, loadMembers) : await friendsApi.sharedList(user, readKey)); return; } if (req.method === "GET" && url.pathname === "/api/parlays/archive") { const user = await memberFrom(req); if (refuseBoard(res, user)) return; sendJson(res, await parlayArchive(user, readKey, writeKey)); return; } if (req.method === "GET" && url.pathname === "/api/bank") { const user = await memberFrom(req); if (!user) { sendJson(res, { error: "Sign in." }, 401); return; } sendJson(res, await bankGet(user, readKey)); return; } if (req.method === "GET" && url.pathname === "/api/parlays") { const user = await memberFrom(req); if (!user) { sendJson(res, { error: "Sign in." }, 401); return; } sendJson(res, await parlayList(user, readKey)); return; } if (req.method === "GET" && (url.pathname === "/api/notes" || url.pathname === "/api/slip")) { if (url.pathname === "/api/slip") { const user = await memberFrom(req); if (!user) { sendJson(res, { error: "Sign in." }, 401); return; } sendJson(res, await slipList(user, readKey, writeKey)); return; } sendJson(res, await noteList()); return; }
    if (req.method === "GET" && url.pathname === "/api/admin/ignore") {
      const user = await memberFrom(req);
      if (!user || !isAdmin(user)) { sendJson(res, { error: "Sign in as an admin." }, 403); return; }
      sendJson(res, await ignoreView());
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/build") {
      sendJson(res, { id: require("./site-build").id() });
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/issues") {
      const user = await memberFrom(req);
      if (!user || !isAdmin(user)) { sendJson(res, { error: "Sign in as an admin." }, 403); return; }
      sendJson(res, await issuesApi.list(readKey, writeKey));
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/issues/shot") {
      const user = await memberFrom(req);
      if (!user || !isAdmin(user)) { sendJson(res, { error: "Sign in as an admin." }, 403); return; }
      const shot = await issuesApi.shot(readKey, url.searchParams.get("id"));
      if (!shot) { sendJson(res, { error: "That screenshot is not here." }, 404); return; }
      const blob = Buffer.from(shot.image, "base64");
      res.writeHead(200, { "Content-Type": shot.mime, "Cache-Control": "private, no-store", "Content-Length": blob.length });
      res.end(blob);
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/reports") {
      const user = await memberFrom(req);
      if (!user) { sendJson(res, { error: "Sign in." }, 401); return; }
      const data = await loadReports();
      const rows = isAdmin(user) ? data.reports : data.reports.filter((row) => row.userId === user.id);
      sendJson(res, { admin: isAdmin(user), reports: rows.slice(0, 40).map((row) => reportView(row, row.userId === user.id)) });
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/reports/shot") {
      const user = await memberFrom(req);
      if (!user) { sendJson(res, { error: "Sign in." }, 401); return; }
      const data = await loadReports();
      const row = data.reports.find((item) => item.id === url.searchParams.get("id"));
      if (!row || (row.userId !== user.id && !isAdmin(user)) || !row.image) { sendJson(res, { error: "That screenshot is not here." }, 404); return; }
      const blob = Buffer.from(row.image, "base64");
      res.writeHead(200, { "Content-Type": row.mime || "image/png", "Cache-Control": "no-store", "Content-Length": blob.length });
      res.end(blob);
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/me") {
      const user = await memberFrom(req);
      if (!user) { sendJson(res, { error: "Sign in." }, 401); return; }
      sendJson(res, await memberProfile(user));
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/record") {
      const rows = await archive();
      const won = rows.filter((ticket) => ticket.result === "won").length;
      const lost = rows.filter((ticket) => ticket.result === "lost").length;
      const decided = won + lost;
      sendJson(res, { won, lost, pct: decided ? ((won / decided) * 100).toFixed(1) : null });
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/admin/fantasy-use") {
      const user = await memberFrom(req);
      if (!user || !isAdmin(user)) { sendJson(res, { error: "Sign in as an admin." }, 403); return; }
      sendJson(res, { users: require("./fantasy-use").list(await readKey(require("./fantasy-use").KEY)) });
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/fantasy/sleeper") {
      try {
        const data = await require("./fantasy-api").sleeper({
          user: url.searchParams.get("user") || url.searchParams.get("username") || "",
          league: url.searchParams.get("league") || url.searchParams.get("leagueId") || "",
          ownerId: url.searchParams.get("ownerId") || "",
          season: url.searchParams.get("season") || "",
        });
        if (data && data.user && data.user.username) require("./fantasy-use").note(readKey, writeKey, data.user.username);
        sendJson(res, data);
      } catch (error) {
        sendJson(res, { error: String((error && error.message) || error) }, 400);
      }
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/recs") { const who = await memberFrom(req); if (refuseBoard(res, who)) return; const now = Date.now(); sendJson(res, { recs: (await require("./live-recs").recsList().catch(() => [])).filter((pick) => Date.parse(pick.kickoff) > now) }); return; }
    if (req.method === "GET" && url.pathname === "/api/price-moves") { const who = await memberFrom(req); if (refuseBoard(res, who)) return; sendJson(res, await require("./price-log").movers().catch(() => ({ tracked: 0, rows: [] }))); return; }
    if (req.method === "GET" && url.pathname === "/api/beats") {
      const held = kvCache.get("bets/beats.json");
      if (held && held.value == null) kvCache.delete("bets/beats.json");
      let stored = null, fault = "";
      try { stored = await readKey("bets/beats.json"); }
      catch (error) { fault = String((error && error.message) || error).slice(0, 80); }
      if (typeof stored === "string") { try { stored = JSON.parse(stored); } catch (error) { fault = fault || "string"; } }
      const boardDoc = await board().catch((error) => { fault = fault || String((error && error.message) || error).slice(0, 80); return null; });
      if (!(stored && Array.isArray(stored.breaks) && stored.breaks.length) && boardDoc && Array.isArray(boardDoc.breaks) && boardDoc.breaks.length) stored = { at: boardDoc.updatedAt || "", breaks: boardDoc.breaks };
      const boardAt = (boardDoc && boardDoc.updatedAt) || "";
      let built = { rows: [], news: [] };
      try { built = await require("./beat-alert").rows(stored); }
      catch (error) { fault = fault || String((error && error.message) || error).slice(0, 80); }
      if (built && built.error) fault = fault || built.error;
      const news = newsKeep((built.news || []).length ? built.news : plainBeats(stored), (boardDoc && boardDoc.games) || []);
      const body = { rows: (built && built.rows) || [], news };
      if (!news.length) { body.fault = fault || "missing"; body.boardAt = String(boardAt || ""); }
      sendJson(res, body, 200, {
        "X-Beats-Stored": String(stored && stored.breaks && stored.breaks.length || 0),
        "X-Beats-Fault": fault || "ok",
        "X-Board-At": String(boardAt || "").slice(0, 40),
      });
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/price-trends") { const who = await memberFrom(req); if (!who || !isAdmin(who)) { sendJson(res, { error: "Sign in as an admin." }, 403); return; } sendJson(res, await require("./price-trends").view().catch(() => ({ looked: { games: 0, props: 0, steps: 0 }, trends: [], early: [], say: "The price log is still filling in. The next pass looks for a clock." }))); return; }
    if (req.method === "GET" && url.pathname === "/api/price-history") { const who = await memberFrom(req); if (refuseBoard(res, who)) return; sendJson(res, await require("./price-log").history({ label: url.searchParams.get("label") || "", market: url.searchParams.get("market") || "", match: url.searchParams.get("match") || "", latest: url.searchParams.get("latest") === "1" }).catch(() => ({ series: [] }))); return; }
    if (req.method === "GET" && url.pathname === "/api/price-look") { const who = await memberFrom(req); if (refuseBoard(res, who)) return; sendJson(res, await require("./price-look").look(url.searchParams).catch(() => ({ line: "The check did not come back." }))); return; }
    if (req.method === "GET" && url.pathname === "/api/edge-prove") { const who = await memberFrom(req); if (refuseBoard(res, who)) return; sendJson(res, await require("./edge-prove").summary().catch(() => ({ tagged: { closed: 0, beat: 0, avg: null }, rest: { closed: 0, beat: 0, avg: null }, ours: { closed: 0, beat: 0, avg: null }, rows: [], oursRows: [] }))); return; }
    if (req.method === "GET" && url.pathname === "/api/top-picks") {
      const who = await memberFrom(req);
      // Guests can open the week strip; trial-over members stay blocked.
      if (who && refuseBoard(res, who)) return;
      sendJson(res, await require("./live-recs").recTop(120, url.searchParams.get("when")).catch(() => ({ picks: [] })));
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/pick-dive") {
      const who = await memberFrom(req);
      if (who && refuseBoard(res, who)) return;
      const now = await board().catch(() => ({}));
      sendJson(res, await require("./pick-dive").diveAsk(Object.fromEntries(url.searchParams), now).catch(() => ({ read: "", dive: [], keep: true })));
      return;
    }
    if (req.method === "POST" && url.pathname === "/api/book-check") {
      const who = await memberFrom(req);
      if (who && refuseBoard(res, who)) return;
      await require("./live-recs").fairTick(true).catch((error) => console.error("fair price failed:", error));
      sendJson(res, { ok: true });
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/lazy-pick") {
      const who = await memberFrom(req);
      // Guests can roll the bored / Feeling lazy die; signed-in trial-over still blocked.
      if (who && refuseBoard(res, who)) return;
      sendJson(res, await require("./live-recs").recLazy().catch(() => ({ span: "today", picks: [] })));
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/sample") {
      const held = await sampleBody();
      sendJson(res, held);
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/day-parlay") {
      sendJson(res, await require("./day-parlay").dayParlay(await board().catch(() => ({}))).catch(() => ({ parlay: null })));
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/slate") { sendJson(res, require("./live-api").homeSlate(((await board().catch(() => ({}))) || {}).games)); return; }
    if (req.method === "GET" && url.pathname === "/live") { sendPage(res, fs.readFileSync(path.join(STATIC, "live.html"), "utf8")); return; }
    if (req.method === "GET" && url.pathname === "/guide") { serveStatic(res, "guide.html"); return; }
    if (req.method === "GET" && url.pathname === "/legal") { serveStatic(res, "legal.html"); return; }
    if (req.method === "GET" && url.pathname === "/why") { serveStatic(res, "why.html"); return; }
    if (req.method === "GET" && url.pathname.startsWith("/guide/") && !url.pathname.includes("..")) { serveStatic(res, url.pathname.slice(1), keepFor(url)); return; }
    if (req.method === "GET" && url.pathname === "/api/logos") { sendJson(res, await require("./live-api").teamLogos()); return; }
    if (req.method === "GET" && url.pathname === "/api/lines") {
      const clock = require("./line-clock");
      await clock.ready();
      sendJson(res, { note: clock.freshNote(), games: clock.freshGames() });
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/strategy-live") {
      const who = await memberFrom(req);
      if (refuseBoard(res, who)) return;
      const now = await board().catch(() => ({}));
      sendJson(res, await require("./strategy-live-api").strategyLive(now.games || []));
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/standings") {
      const who = await memberFrom(req);
      if (refuseBoard(res, who)) return;
      const sport = String(url.searchParams.get("sport") || "").toUpperCase();
      try {
        sendJson(res, { teams: await require("./live-api").leagueTable(sport) });
      } catch (error) {
        sendJson(res, { teams: [] });
      }
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/live") {
      const who = await memberFrom(req);
      if (refuseBoard(res, who)) return;
      const recs = require("./live-recs");
      const live = require("./live-api");
      const all = url.searchParams.get("all") === "1";
      const listOnly = url.searchParams.get("list") === "1";
      if (!listOnly) live.liveWant();
      if (!listOnly) require("./golden-log").settle().catch((error) => console.error("golden grade failed:", error));
      const soon = (job, empty) => Promise.race([Promise.resolve(job).catch(() => empty), new Promise((resolve) => setTimeout(() => resolve(empty), 2500))]);
      const [boardNow, list, week, tally, tickets] = await Promise.all([
        live.liveBoard(all, listOnly ? { track: false } : undefined),
        soon(recs.recsList(), []),
        live.liveWeek(board).catch(() => []),
        soon(require("./live-grade").gradeTally(), {}),
        soon(require("./golden-log").ticketsNow().catch(() => ({})), {}),
      ]);
      const metal = new Map();
      ["golden", "silver", "bronze"].forEach((spot) => {
        const row = tickets && tickets[spot];
        if (row && row.label && row.match) metal.set(`${row.label}|${row.market || ""}|${row.match}`, spot);
      });
      const marked = list.map((pick) => {
        const spot = metal.get(`${pick.label}|${pick.market || ""}|${pick.match}`);
        return spot ? { ...pick, golden: spot === "golden", silver: spot === "silver", bronze: spot === "bronze" } : pick;
      });
      sendJson(res, { ...boardNow, recs: marked, week, tally, tickets });
      if (!listOnly) {
        board().then((now) => recs.recWarm(now)).catch((error) => console.error("live recs warm failed:", error));
        require("./live-grade").gradeTick().catch((error) => console.error("live recs grade failed:", error));
      }
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/board") {
      const who = await memberFrom(req);
      if (refuseBoard(res, who)) return;
      const { archive: rows, archiveTag, ...rest } = await publicBoard();
      rest.archiveTag = archiveTag || archiveTagOf(rows);
      sendJson(res, url.searchParams.get("have") === rest.archiveTag ? rest : { ...rest, archive: rows });
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/billing/return") {
      const user = await memberFrom(req);
      let ok = false;
      if (user) { try { ok = await billing.finish(user, url.searchParams.get("session_id") || "", loadMembers, writeKey); } catch (error) { console.error("billing return", error); } }
      res.writeHead(302, { Location: ok ? "/?billing=ready" : "/?billing=wait" });
      res.end();
      return;
    }
    if (req.method === "POST" && url.pathname === "/api/stripe/webhook") {
      const raw = await readRaw(req);
      sendJson(res, await billing.webhook(raw, req.headers["stripe-signature"] || "", loadMembers, writeKey));
      return;
    }
    if (req.method === "POST") {
      const body = await readBody(req);
      if (url.pathname === "/api/issues") {
        const user = await memberFrom(req);
        if ((body || {}).action === "status" || (body || {}).action === "delete") {
          if (!user || !isAdmin(user)) { sendJson(res, { error: "Sign in as an admin." }, 403); return; }
          const act = (body || {}).action === "delete" ? issuesApi.drop : issuesApi.mark;
          const result = await act(readKey, writeKey, body || {});
          sendJson(res, result, result.error ? 400 : 200);
          return;
        }
        sendJson(res, await issuesApi.save(readKey, writeKey, user, body || {}));
        return;
      }
      if (url.pathname === "/api/admin/fantasy-use") {
        const user = await memberFrom(req);
        if (!user || !isAdmin(user)) { sendJson(res, { error: "Sign in as an admin." }, 403); return; }
        const dropped = await require("./fantasy-use").drop(readKey, writeKey, (body || {}).name);
        sendJson(res, dropped, dropped.error ? 400 : 200);
        return;
      }
      if (url.pathname === "/api/billing/checkout" || url.pathname === "/api/billing/portal") {
        const user = await memberFrom(req);
        if (!user) { sendJson(res, { error: "Sign in." }, 401); return; }
        sendJson(res, url.pathname.endsWith("/portal") ? await billing.portal(user, req) : await billing.checkout(user, body.plan, req, loadMembers, writeKey));
        return;
      }
      if (url.pathname === "/api/fantasy/start-sit") {
        try {
          const data = await require("./fantasy-api").startSit(body || {}, await board().catch(() => ({})));
          if (!(body && body.watch) && body && body.user) require("./fantasy-use").note(readKey, writeKey, body.user);
          sendJson(res, data);
        } catch (error) {
          sendJson(res, { error: String((error && error.message) || error) }, 400);
        }
        return;
      }
      if (url.pathname === "/api/fantasy/playoff") {
        try {
          sendJson(res, await require("./fantasy-path").playoffPath(body || {}));
        } catch (error) {
          sendJson(res, { error: String((error && error.message) || error) }, 400);
        }
        return;
      }
      if (url.pathname === "/api/fantasy/matchups") {
        try {
          sendJson(res, await require("./fantasy-api").matchups(body || {}, await board().catch(() => ({}))));
        } catch (error) {
          sendJson(res, { error: String((error && error.message) || error) }, 400);
        }
        return;
      }
      if (url.pathname === "/api/fantasy/wire") {
        try {
          sendJson(res, await require("./fantasy-api").wireCheck(body || {}));
        } catch (error) {
          sendJson(res, { error: String((error && error.message) || error) }, 400);
        }
        return;
      }
      if (url.pathname === "/api/fantasy/available") {
        try {
          sendJson(res, await require("./fantasy-api").playerFree(body || {}));
        } catch (error) {
          sendJson(res, { error: String((error && error.message) || error) }, 400);
        }
        return;
      }
      if (url.pathname === "/api/fantasy/league-check") {
        try {
          const data = await require("./fantasy-api").leagueCheck(body || {}, await board().catch(() => ({})));
          if (body && body.user) require("./fantasy-use").note(readKey, writeKey, body.user);
          sendJson(res, data);
        } catch (error) {
          sendJson(res, { error: String((error && error.message) || error) }, 400);
        }
        return;
      }
      if (url.pathname === "/api/chat") { const user = await memberFrom(req); if (refuseBoard(res, user)) return; try { sendJson(res, await chatApi.post(user, body)); } catch (error) { sendJson(res, { error: String((error && error.message) || error) }, 400); } return; } if (["/api/friends", "/api/share", "/api/shared"].includes(url.pathname)) { const user = await memberFrom(req); if (refuseBoard(res, user)) return; try { sendJson(res, url.pathname === "/api/friends" ? await friendsApi.friendsPost(user, body, readKey, writeKey, loadMembers) : url.pathname === "/api/share" ? await friendsApi.shareSend(user, body, readKey, writeKey) : await friendsApi.sharedPost(user, body, readKey, writeKey)); } catch (error) { sendJson(res, { error: String((error && error.message) || error) }, 400); } return; } if (url.pathname === "/api/bank") { const user = await memberFrom(req); if (!user) { sendJson(res, { error: "Sign in." }, 401); return; } try { sendJson(res, await bankPut(user, body, readKey, writeKey)); } catch (error) { sendJson(res, { error: String((error && error.message) || error) }, 400); } return; } if (url.pathname === "/api/parlays") { const user = await memberFrom(req); if (refuseBoard(res, user)) return; sendJson(res, await parlayPut(user, body, readKey, writeKey)); return; } if (url.pathname === "/api/how") { const user = await memberFrom(req); if (refuseBoard(res, user)) return; if (body && body.stream) { await howsStream(body, res); return; } sendJson(res, await howsPost(body)); return; } if (url.pathname === "/api/slip") { const user = await memberFrom(req); if (refuseBoard(res, user)) return; sendJson(res, await slipPost(user, body, readKey, writeKey)); return; } if (url.pathname === "/api/choose") { const chooser = await memberFrom(req); if (refuseBoard(res, chooser)) return; const chosen = await chooseBet(body, await require("./game-keep").withKept(await board(), body.game || (["game", "nba"].includes(body.list) ? body.match : ""), body.gameSport || body.sport)); if (chosen && chosen.found && chosen.error && !isAdmin(chooser)) delete chosen.error; sendJson(res, chosen); return; }
      if (url.pathname === "/api/bet-ask") { const user = await memberFrom(req); if (refuseBoard(res, user)) return; sendJson(res, await researchBet(body)); return; } if (url.pathname === "/api/prop-log") { const user = await memberFrom(req); if (refuseBoard(res, user)) return; sendJson(res, await propLog(body)); return; }
      if (url.pathname === "/api/admin/pull") {
        const user = await memberFrom(req);
        if (!user || !isAdmin(user)) { sendJson(res, { error: "Sign in as an admin." }, 403); return; }
        sendJson(res, await pullLive(String(body.card || "")));
        return;
      }
      if (url.pathname === "/api/bankroll") {
        const user = await memberFrom(req);
        if (!user) { sendJson(res, { error: "Sign in." }, 401); return; }
        const data = await loadMembers();
        const row = data.users.find((item) => item.id === user.id);
        if (!row) throw new Error("That membership is not here.");
        row.bankroll = body.bankroll === true;
        await saveMembers(data);
        sendJson(res, { member: publicMember(row) });
        return;
      }
      if (url.pathname === "/api/listed") {
        const user = await memberFrom(req);
        if (!user) { sendJson(res, { error: "Sign in." }, 401); return; }
        const data = await loadMembers();
        const row = data.users.find((item) => item.id === user.id);
        if (!row) throw new Error("That membership is not here.");
        row.listed = body.listed !== false;
        await saveMembers(data);
        sendJson(res, { member: publicMember(row) });
        return;
      }
      if (url.pathname === "/api/name") {
        const user = await memberFrom(req);
        if (!user) { sendJson(res, { error: "Sign in." }, 401); return; }
        const name = String(body.name || "").replace(/\s+/g, " ").trim().slice(0, 40);
        if (name && name.length < 2) throw new Error("Use at least 2 letters, or leave it blank.");
        const data = await loadMembers();
        const row = data.users.find((item) => item.id === user.id);
        if (!row) throw new Error("That membership is not here.");
        row.name = name;
        await saveMembers(data);
        sendJson(res, { member: publicMember(row) });
        return;
      }
      if (url.pathname === "/api/state") {
        const user = await memberFrom(req);
        if (!user) { sendJson(res, { error: "Sign in." }, 401); return; }
        const state = cleanState(body.state);
        const data = await loadMembers();
        const row = data.users.find((item) => item.id === user.id);
        if (!row) throw new Error("That membership is not here.");
        row.state = state;
        await saveMembers(data);
        sendJson(res, { member: publicMember(row) });
        return;
      }
      if (url.pathname === "/api/born") {
        const user = await memberFrom(req);
        if (!user) { sendJson(res, { error: "Sign in." }, 401); return; }
        const born = cleanBorn(body.born);
        const data = await loadMembers();
        const row = data.users.find((item) => item.id === user.id);
        if (!row) throw new Error("That membership is not here.");
        row.born = born;
        await saveMembers(data);
        sendJson(res, { member: publicMember(row) });
        return;
      }
      if (url.pathname === "/api/book") {
        const user = await memberFrom(req);
        if (!user) { sendJson(res, { error: "Sign in." }, 401); return; }
        const settingBook = !(body.hide || body.teams || body.league);
        const books = settingBook ? cleanBooks(body.books || body.book) : [];
        const data = await loadMembers();
        const row = data.users.find((item) => item.id === user.id);
        if (!row) throw new Error("That membership is not here.");
        if (body.league) row.league = { pick: /^[A-Z]{2,5}$/.test(String(body.league.pick || "")) ? String(body.league.pick) : "", open: !!body.league.open }; else if (body.teams) row.teams = [...new Set((Array.isArray(body.teams) ? body.teams : []).map((team) => String(team || "").trim()).filter((team) => /^[A-Z]{2,4}\|[A-Za-z0-9 .'&-]{2,30}$/.test(team)))].slice(0, 40); else if (body.hide) row.hide = { defense: !!body.hide.defense, bench: !!body.hide.bench, empty: !!body.hide.empty, out: !!body.hide.out, stars: !!body.hide.stars, teams: Object.fromEntries(Object.entries(body.hide.teams && typeof body.hide.teams === "object" ? body.hide.teams : {}).filter(([name, one]) => /^[A-Za-z0-9 .'&-]{2,40}$/.test(name) && one && typeof one === "object").slice(0, 300).map(([name, one]) => [name, { defense: !!one.defense, bench: !!one.bench, empty: !!one.empty, out: !!one.out, stars: !!one.stars }])) }; else { row.books = books; row.book = books[0] || ""; }
        await saveMembers(data);
        sendJson(res, { member: publicMember(row) });
        return;
      }
      if (url.pathname === "/api/sleeper") {
        const user = await memberFrom(req);
        if (!user) { sendJson(res, { error: "Sign in." }, 401); return; }
        const sleeper = String(body.sleeper || body.user || body.username || "").trim().replace(/^@/, "").slice(0, 40);
        if (sleeper && !/^[A-Za-z0-9_]{1,40}$/.test(sleeper)) throw new Error("That Sleeper username does not look right.");
        const data = await loadMembers();
        const row = data.users.find((item) => item.id === user.id);
        if (!row) throw new Error("That membership is not here.");
        row.sleeper = sleeper;
        await saveMembers(data);
        sendJson(res, { member: publicMember(row) });
        return;
      }
      if (url.pathname === "/api/choose/ask") { const user = await memberFrom(req); if (!user) { sendJson(res, { error: "Sign in." }, 401); return; } sendJson(res, await saveAsk(user, body.said, body.missing)); return; }
      if (url.pathname === "/api/taste") { const user = await memberFrom(req); if (!user) { sendJson(res, { error: "Sign in." }, 401); return; } sendJson(res, await noteTaste(user, String(body.slot || ""), body)); return; }
      const cookie = (token) => ({ "Set-Cookie": "pod=" + token + "; HttpOnly; Path=/; SameSite=Lax; Max-Age=2592000" });
      if (url.pathname === "/api/forgot") {
        sendJson(res, await passReset.requestReset(req, body.email, loadMembers, writeKey));
        return;
      }
      if (url.pathname === "/api/reset") {
        sendJson(res, await passReset.applyReset(body.token, body.password, loadMembers, writeKey, passHash));
        return;
      }
      if (url.pathname === "/api/join" || url.pathname === "/api/login") {
        const email = String(body.email || "").trim().toLowerCase();
        const password = String(body.password || "");
        const data = await loadMembers();
        if (password.length < 8) throw new Error("Use at least 8 characters.");
        if (!email.includes("@")) throw new Error("Enter an email.");
        let user = data.users.find((row) => row.email === email);
        if (url.pathname === "/api/join") {
          const name = String(body.name || "").replace(/\s+/g, " ").trim();
          const state = cleanState(body.state);
          const born = cleanBorn(body.born);
          if (name.length < 2) throw new Error("Enter your name.");
          if (user) throw new Error("That email already has a membership.");
          const salt = crypto.randomBytes(16).toString("hex");
          user = { id: crypto.randomBytes(8).toString("hex"), name, email, state, born, salt, hash: passHash(password, salt), plan: "free", trialEndsAt: trialEndsAt(), beta: false, createdAt: new Date().toISOString(), lastLogin: new Date().toISOString() };
          data.users.push(user);
        } else {
          const digest = user ? passHash(password, user.salt) : "";
          const match = user && digest.length === user.hash.length && crypto.timingSafeEqual(Buffer.from(user.hash), Buffer.from(digest));
          if (!match) throw new Error("Email or password does not match.");
          user.lastLogin = new Date().toISOString();
        }
        const token = await openSession(data, user);
        sendJson(res, await memberProfile(user), 200, cookie(token));
        return;
      }
      if (url.pathname === "/api/admin/ignore") {
        const user = await memberFrom(req);
        if (!user || !isAdmin(user)) { sendJson(res, { error: "Sign in as an admin." }, 403); return; }
        sendJson(res, await sweepIgnored());
        return;
      }
      if (url.pathname === "/api/admin/notes" || url.pathname === "/api/admin/shelve") {
        const user = await memberFrom(req);
        if (!user || !isAdmin(user)) { sendJson(res, { error: "Sign in as an admin." }, 403); return; }
        sendJson(res, url.pathname.endsWith("/shelve") ? await shelveSave(body) : await noteSave(body));
        return;
      }
      if (url.pathname === "/api/admin/role") {
        const user = await memberFrom(req);
        if (!user || !isAdmin(user)) { sendJson(res, { error: "Sign in as an admin." }, 403); return; }
        sendJson(res, await setMemberAdmin(body.email, body.admin));
        return;
      }
      if (url.pathname === "/api/admin/drop") {
        const user = await memberFrom(req);
        if (!user || !isAdmin(user)) { sendJson(res, { error: "Sign in as an admin." }, 403); return; }
        sendJson(res, await dropMember(body.email));
        return;
      }
      if (url.pathname === "/api/admin/pass") {
        const user = await memberFrom(req);
        if (!user || !isAdmin(user)) { sendJson(res, { error: "Sign in as an admin." }, 403); return; }
        sendJson(res, await resetMemberPass(body.email, body.password, passHash));
        return;
      }
      if (url.pathname === "/api/pass") {
        const user = await memberFrom(req);
        if (!user) { sendJson(res, { error: "Sign in." }, 401); return; }
        if (!user.mustChangePass) throw new Error("Your password does not need a reset.");
        const next = String(body.password || "");
        if (next.length < 8) throw new Error("Use at least 8 characters.");
        const same = passHash(next, user.salt) === user.hash;
        if (same) throw new Error("Pick a new password, not the temporary one.");
        const data = await loadMembers();
        const row = data.users.find((item) => item.id === user.id);
        if (!row) throw new Error("Sign in.");
        const salt = crypto.randomBytes(16).toString("hex");
        row.salt = salt;
        row.hash = passHash(next, salt);
        row.mustChangePass = false;
        delete row.resetHash;
        delete row.resetAt;
        await saveMembers(data);
        sendJson(res, await memberProfile(row));
        return;
      }
      if (url.pathname === "/api/reports") {
        const user = await memberFrom(req);
        if (!user) { sendJson(res, { error: "Sign in." }, 401); return; }
        const strategy = String(body.strategy || "").replace(/\s+/g, " ").trim();
        const story = String(body.story || "").replace(/\s+/g, " ").trim();
        if (strategy.length < 8) throw new Error("Say what you did, in a sentence or two.");
        if (story.length < 8) throw new Error("Say a little about the bet.");
        const image = String(body.image || "").split(",").pop();
        const blob = Buffer.from(image, "base64");
        if (blob.length > 1500000) throw new Error("That screenshot is too large.");
        const mime = blob[0] === 0x89 ? "image/png" : blob[0] === 0xff ? "image/jpeg" : "";
        if (!mime) throw new Error("Use a PNG or JPEG screenshot.");
        const data = await loadReports();
        data.reports.unshift({ id: crypto.randomBytes(8).toString("hex"), userId: user.id, name: user.name, strategy: strategy.slice(0, 400), story: story.slice(0, 1200), image, mime, at: new Date().toISOString(), decision: "" });
        data.reports = data.reports.slice(0, 200);
        await writeKey("bets/reports.json", data);
        sendJson(res, { ok: true });
        return;
      }
      if (url.pathname === "/api/reports/decision") {
        const user = await memberFrom(req);
        if (!user || !isAdmin(user)) throw new Error("Sign in as an admin.");
        const choice = String(body.decision || "");
        if (choice !== "use" && choice !== "skip") throw new Error("Choose use or skip.");
        const data = await loadReports();
        const row = data.reports.find((item) => item.id === String(body.id || ""));
        if (!row) throw new Error("That report is not here.");
        row.decision = choice;
        await writeKey("bets/reports.json", data);
        sendJson(res, { ok: true });
        return;
      }
      if (url.pathname === "/api/logout") {
        const data = await loadMembers();
        const token = cookieToken(req);
        const session = data.sessions[token];
        const gone = session && data.users.find((row) => row.id === session.userId);
        if (gone) delete gone.seenAt;
        delete data.sessions[token];
        await saveMembers(data);
        sendJson(res, { ok: true }, 200, { "Set-Cookie": "pod=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax" });
        return;
      }
      if (url.pathname === "/api/picks") {
        const user = await memberFrom(req);
        if (!user) { sendJson(res, { error: "Sign in." }, 401); return; }
        const saved = await savePick(String(body.card || ""), String(body.group || ""));
        await noteMember(user, "save", { card: String(body.card || ""), group: String(body.group || "") });
        sendJson(res, saved);
        return;
      }
      if (url.pathname === "/api/picks/drop") {
        if (!(await memberFrom(req))) { sendJson(res, { error: "Sign in." }, 401); return; }
        sendJson(res, await dropPick(String(body.id || "")));
        return;
      }
      if (url.pathname === "/api/picks/settle") {
        sendJson(res, await settlePick(String(body.id || ""), String(body.result || "")));
        return;
      }
      if (url.pathname === "/api/archive/good") {
        const user = await memberFrom(req);
        if (!user) { sendJson(res, { error: "Sign in." }, 401); return; }
        if (body.built) { sendJson(res, await saveRated(user, body)); return; }
        const saved = await markGood(String(body.id || ""), String(body.card || ""), String(body.group || ""), body.stars);
        await noteMember(user, "rate", { stars: Number(body.stars) || 0, id: String(body.id || ""), card: String(body.card || ""), group: String(body.group || "") });
        sendJson(res, saved);
        return;
      }
      if (url.pathname === "/api/archive/settle") {
        sendJson(res, await settleArchive(String(body.id || ""), String(body.result || "")));
        return;
      }
    }
    sendJson(res, { error: "not found" }, 404);
  } catch (err) {
    sendJson(res, { error: err.message || "The site could not answer." }, 400);
  } finally {
    pageHold -= 1;
  }
}

let pageHold = 0;
let sampleHold = null;

async function sampleBody(force) {
  const now = Date.now();
  if (!force && sampleHold && sampleHold.at && now - sampleHold.at < 30000) return sampleHold.body;
  const sample = await require("./live-recs").recSample().catch(() => ({ pick: null, more: 0 }));
  const day = await require("./day-parlay").dayParlay(await board().catch(() => ({}))).catch(() => ({ parlay: null }));
  const body = { ...sample, parlay: day.parlay || null, parlaySpan: day.span || sample.span };
  sampleHold = { at: Date.now(), body };
  return body;
}
const tickJobs = new Map();
let tickPump = false;

function afterPage() {
  if (pageHold > 0) return new Promise((resolve) => setTimeout(resolve, 25)).then(afterPage);
  return Promise.resolve();
}

function pumpTicks() {
  if (tickPump) return;
  tickPump = true;
  const step = () => {
    if (pageHold > 0) { setTimeout(step, 25); return; }
    const next = tickJobs.keys().next();
    if (next.done) { tickPump = false; return; }
    const name = next.value;
    const job = tickJobs.get(name);
    tickJobs.delete(name);
    Promise.resolve().then(job).catch((error) => console.error(name + " failed:", error)).finally(() => setImmediate(step));
  };
  setImmediate(step);
}

function wantTick(name, job) {
  tickJobs.set(name, job);
  pumpTicks();
}

server.listen(PORT, "0.0.0.0", () => {
  console.log("Parlay of the Day site on port " + PORT);
  wantTick("prime", () => require("./price-log").prime());
  const warm = () => wantTick("warm", async () => {
    let note = "";
    let failed = "";
    await require("./data-monitor").begin("picks");
    try {
      kvSweep();
      const now = await board();
      await afterPage();
      await require("./live-recs").recWarm(now);
      await afterPage();
      await require("./game-keep").keepWarm(now);
      await afterPage();
      await require("./line-clock").lineTick(now);
      await afterPage();
      await require("./price-log").tick(now);
      await afterPage();
      await require("./price-trends").tick();
      try {
        const cut = require("./price-archive").prune(3);
        if ((cut.books && cut.books.removed) || (cut.sealed && cut.sealed.removed)) console.log("price-archive prune:", cut);
      } catch (error) {}
      const mem = memView();
      console.log("mem:", Math.round(mem.heapUsed / 1048576) + "MB heap", "kv=" + mem.kvCache, mem.who, mem.choose);
      note = `${(now && now.games || []).length} games on the board.`;
    } catch (error) {
      failed = (error && error.message) || "The pick pass failed.";
      console.error("live recs warm failed:", error);
    }
    await afterPage();
    require("./live-grade").gradeTick().catch((error) => console.error("live recs grade failed:", error));
    require("./data-monitor").mark("picks", !failed, failed || note);
  });
  const fair = () => wantTick("fair", () => require("./data-monitor").begin("fair").then(() => require("./live-recs").fairTick()).then(() => {
    require("./data-monitor").mark("fair", true, "Checked the other books.");
  }).catch((error) => {
    require("./data-monitor").mark("fair", false, error && error.message);
    console.error("fair price failed:", error);
  }));
  const liveTick = () => wantTick("live", () => {
    const liveApi = require("./live-api");
    if (!liveApi.liveWanted()) {
      require("./data-monitor").mark("live", true, "Waiting until someone turns on live tracking.");
      return;
    }
    return require("./data-monitor").begin("live").then(() => liveApi.liveBoard(true, { refresh: true })).then((boardNow) => {
      const live = (boardNow && boardNow.live || []).length;
      const next = (boardNow && boardNow.next || []).length;
      require("./data-monitor").mark("live", true, `${live} in progress, ${next} coming up.`);
    }).catch((error) => {
      require("./data-monitor").mark("live", false, error && error.message);
      console.error("live board tick failed:", error);
    });
  });
  setTimeout(liveTick, 8000); setInterval(liveTick, 20000);
  setTimeout(warm, 30000); setInterval(warm, 10 * 60000);
  setTimeout(fair, 45000); setInterval(fair, 30 * 60000);
  // First-visit guests hit /api/sample twice — fill the hold before the next cold open.
  setTimeout(() => wantTick("sample", () => sampleBody(true).catch((error) => console.error("sample warm failed:", error))), 2500);
});
