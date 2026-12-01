/** Bytes this server has pulled back from Supabase. Kept on disk so a restart does not wipe the count. */

const fs = require("fs");
const path = require("path");
const { AsyncLocalStorage } = require("async_hooks");

const FILE = path.join(__dirname, "output", "egress.json");
const CAP = 5 * 1e9;
const DAY = 24 * 60 * 60 * 1000;
const buckets = new Map();
const users = new Map();
const who = new AsyncLocalStorage();
let since = Date.now();
let dirty = false;

const NAMES = [
  [/^bets\/price-log\//, "Price log"],
  [/^bets\/props\//, "Prop books"],
  [/^bets\/live-recs-graded\//, "Graded recs"],
  [/^bets\/live-recs\//, "Live recs"],
  [/^bets\/parlays\//, "Saved parlays"],
  [/^bets\/bank\//, "Bank"],
  [/^bets\/chat-shots\//, "Chat shots"],
  [/^bets\/kept-games\//, "Kept games"],
  [/^bets\/td-log\//, "Touchdown log"],
  [/^bets\/parlay-metal\//, "Parlay metal"],
  [/^bets\/golden\//, "Golden"],
  [/^bets\/edge-prove\//, "Edge prove"],
  [/^bets\/log\//, "Player log"],
  [/^bets\/archive\.json$/, "Settled tickets"],
  [/^bets\/board\.json$/, "Board"],
  [/^bets\/picks\.json$/, "Picks"],
  [/^bets\/members\.json$/, "Members"],
  [/^bets\/ignored\.json$/, "Ignored"],
  [/^bets\/reports\.json$/, "Reports"],
  [/^bets\/friends\.json$/, "Friends"],
  [/^bets\/notes\.json$/, "Notepad"],
  [/^bets\/shelved\.json$/, "Shelved"],
  [/^bets\/slips\.json$/, "Slips"],
  [/^bets\/fantasy-use\.json$/, "Fantasy use"],
  [/^bets\/price-trends-log$/, "Price trend log"],
  [/^bets\/price-trends$/, "Price trends"],
  [/^bets\/line-clock$/, "Line clock"],
  [/^chat_/, "Chat"],
];

function fold(key) {
  const text = String(key || "").replace(/\/+$/, "");
  for (const [re, name] of NAMES) if (re.test(text) || re.test(text + "/")) return name;
  return text || "Other";
}

const FOLDER = /^bets\/(?:price-log|props|live-recs-graded|live-recs|parlays|bank|chat-shots|kept-games|td-log|parlay-metal|golden|edge-prove|log)\/[^/]+/;

function bucket(pathname) {
  const text = String(pathname || "");
  const query = text.includes("?") ? text.slice(text.indexOf("?") + 1) : "";
  const k = new URLSearchParams(query).get("k") || "";
  if (k.startsWith("like.")) return `${fold(decodeURIComponent(k.slice(5)).replace(/\*+$/, ""))}, the whole folder`;
  if (k.startsWith("eq.")) {
    const key = decodeURIComponent(k.slice(3));
    return FOLDER.test(key) ? `${fold(key)}, one file` : fold(key);
  }
  const table = text.split("?")[0].replace(/^.*\/rest\/v1\//, "").replace(/^\//, "");
  if (table === "kv") return "Other";
  return fold(table);
}

const PERSON = /^(Saved parlays|Bank|Friends|Chat|Chat shots|bets\/shared\/)/;

function kindOf(name) {
  return PERSON.test(name) ? "person" : "site";
}

function scope(fn) {
  return who.run({ id: "", name: "" }, fn);
}

function noteUser(user) {
  const store = who.getStore();
  if (!store || !user || !user.id) return;
  store.id = String(user.id);
  store.name = String(user.name || "Member").trim() || "Member";
}

function add(pathname, method, bytes) {
  if (String(method || "GET").toUpperCase() !== "GET") return;
  const n = Math.max(0, Number(bytes) || 0);
  const name = bucket(pathname);
  const row = buckets.get(name) || { name, bytes: 0, calls: 0, last: 0 };
  row.bytes += n;
  row.calls += 1;
  row.last = Date.now();
  buckets.set(name, row);
  const store = who.getStore();
  if (store && store.id) {
    const one = users.get(store.id) || { id: store.id, name: store.name, bytes: 0, calls: 0 };
    one.name = store.name || one.name;
    one.bytes += n;
    one.calls += 1;
    users.set(store.id, one);
  }
  dirty = true;
}

function view() {
  const rows = [...buckets.values()].sort((a, b) => b.bytes - a.bytes || b.calls - a.calls);
  const total = rows.reduce((sum, row) => sum + row.bytes, 0);
  const elapsed = Math.max(Date.now() - since, 60 * 1000);
  const days = elapsed / DAY;
  const perDay = total / days;
  const site = rows.filter((row) => kindOf(row.name) === "site").reduce((sum, row) => sum + row.bytes, 0);
  const person = total - site;
  const named = [...users.values()].sort((a, b) => b.bytes - a.bytes || b.calls - a.calls);
  const tracked = named.reduce((sum, row) => sum + row.bytes, 0);
  const samplePeople = Math.max(named.length, person > 0 ? 1 : 0);
  const sampleBytes = Math.max(tracked, person);
  const eachMonth = samplePeople ? (sampleBytes / samplePeople) / days * 30 : 0;
  const siteMonth = site / days * 30;
  const fits = eachMonth > 0 && siteMonth < CAP ? Math.floor((CAP - siteMonth) / eachMonth) : 0;
  return {
    since,
    total,
    rows,
    cap: CAP,
    elapsed,
    perDay,
    month: perDay * 30,
    daysToCap: perDay > 0 ? CAP / perDay : null,
    site,
    siteMonth,
    person,
    named,
    eachMonth,
    fits,
  };
}

function load() {
  try {
    const saved = JSON.parse(fs.readFileSync(FILE, "utf8"));
    if (saved && saved.since) since = saved.since;
    (saved && saved.rows || []).forEach((row) => {
      if (!row || !row.name) return;
      buckets.set(row.name, { name: row.name, bytes: Number(row.bytes) || 0, calls: Number(row.calls) || 0, last: Number(row.last) || 0 });
    });
    (saved && saved.users || []).forEach((row) => {
      if (!row || !row.id) return;
      users.set(String(row.id), { id: String(row.id), name: String(row.name || "Member"), bytes: Number(row.bytes) || 0, calls: Number(row.calls) || 0 });
    });
  } catch { /* first run */ }
}

function flush() {
  if (!dirty) return;
  dirty = false;
  try {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify({ since, rows: [...buckets.values()], users: [...users.values()] }));
  } catch (error) {
    dirty = true;
    console.error("egress save failed:", error.message || error);
  }
}

load();
setInterval(flush, 20000).unref();
process.on("beforeExit", flush);

module.exports = { add, view, flush, scope, noteUser };
