/** A member says the page is wrong. The row is a prompt an admin can paste into Cursor. */

const crypto = require("crypto");

const KEY = "bets/issues.json";
const KINDS = {
  nothing: "Nothing happened",
  slow: "The page is slow",
  missing: "The data is not showing",
  wrong: "Something looks wrong",
  error: "I saw an error"
};
const STATUS = { todo: "Todo", progress: "In Progress", fixed: "Fixed" };

function clip(text, n) {
  return String(text || "").replace(/\s+/g, " ").trim().slice(0, n);
}

async function load(readKey) {
  const data = (await readKey(KEY)) || {};
  return { issues: Array.isArray(data.issues) ? data.issues : [] };
}

function promptOf(row) {
  const kind = KINDS[row.kind] || "Something looks wrong";
  const lines = ["Something is wrong on Parlay of the Day. Fix it.", ""];
  lines.push(`Page: ${row.page || "/"}`);
  if (row.heading) lines.push(`On screen: ${row.heading}`);
  if (row.doing) lines.push(`They were: ${row.doing}`);
  lines.push(`They picked: ${kind}`);
  if (row.note) lines.push(`They wrote: ${row.note}`);
  if (row.clicks) lines.push(`Last taps: ${row.clicks}`);
  if (row.errors) lines.push(`Page errors: ${row.errors}`);
  if (row.view) lines.push(`Screen: ${row.view}`);
  if (row.stale) lines.push("They were on an older copy of the site.");
  lines.push("", "Change this page so the thing they were doing works. Leave the rest of the site alone.");
  return lines.join("\n");
}

async function save(readKey, writeKey, user, body) {
  const kind = KINDS[body.kind] ? body.kind : "wrong";
  const row = {
    id: crypto.randomBytes(8).toString("hex"),
    at: new Date().toISOString(),
    userId: (user && user.id) || "",
    name: clip((user && (user.name || user.email)) || "Guest", 80) || "Guest",
    kind,
    note: clip(body.note, 800),
    page: clip(body.page, 180) || "/",
    heading: clip(body.heading, 160),
    doing: clip(body.doing, 400),
    clicks: clip(body.clicks, 240),
    errors: clip(body.errors, 500),
    view: clip(body.view, 40),
    stale: !!body.stale,
    status: "todo"
  };
  row.prompt = promptOf(row);
  const data = await load(readKey);
  data.issues.unshift(row);
  data.issues = data.issues.slice(0, 80);
  await writeKey(KEY, data);
  return { ok: true };
}

function view(row) {
  return {
    id: row.id,
    at: row.at,
    name: row.name || "Guest",
    kind: row.kind,
    kindSay: KINDS[row.kind] || "Something looks wrong",
    note: row.note || "",
    page: row.page || "/",
    heading: row.heading || "",
    doing: row.doing || "",
    prompt: row.prompt || promptOf(row),
    status: STATUS[row.status] ? row.status : "todo",
    statusSay: STATUS[row.status] || "Todo"
  };
}

async function mark(readKey, writeKey, body) {
  const status = STATUS[body.status] ? body.status : "";
  const id = String(body.id || "").trim();
  if (!status || !id) return { error: "Pick a status." };
  const data = await load(readKey);
  const row = data.issues.find((item) => item.id === id);
  if (!row) return { error: "That report is gone." };
  row.status = status;
  await writeKey(KEY, data);
  return list(readKey);
}

async function list(readKey) {
  const data = await load(readKey);
  return { issues: data.issues.slice(0, 40).map(view) };
}

module.exports = { save, list, mark };
