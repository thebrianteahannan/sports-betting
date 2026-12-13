/** A member says the page is wrong. The row is a prompt an admin can paste into Cursor. */

const crypto = require("crypto");

const KEY = "bets/issues.json";
const KINDS = {
  suggest: "Just a suggestion",
  nothing: "Nothing happened",
  slow: "The page is slow",
  missing: "The data is not showing",
  wrong: "Something looks wrong",
  error: "I saw an error"
};
const STATUS = { todo: "Todo", progress: "In Progress", test: "In Test", still: "Still An Issue", fixed: "Fixed" };

function clip(text, n) {
  return String(text || "").replace(/\s+/g, " ").trim().slice(0, n);
}

function shotOf(body) {
  const image = String((body && body.shot) || "").split(",").pop();
  if (!image || image.length < 80) return null;
  const blob = Buffer.from(image, "base64");
  if (blob.length < 32 || blob.length > 700000) return null;
  const mime = blob[0] === 0xff && blob[1] === 0xd8 ? "image/jpeg" : blob[0] === 0x89 ? "image/png" : "";
  if (!mime) return null;
  return { shot: image, shotMime: mime };
}

async function load(readKey) {
  const data = (await readKey(KEY)) || {};
  return { issues: Array.isArray(data.issues) ? data.issues : [] };
}

function stampNumbers(issues) {
  let max = issues.reduce((top, item) => Math.max(top, Number(item.n) || 0), 0);
  let changed = false;
  [...issues].reverse().forEach((item) => {
    if (item.n) return;
    max += 1;
    item.n = max;
    item.prompt = promptOf(item);
    changed = true;
  });
  return changed;
}

function promptOf(row) {
  const kind = KINDS[row.kind] || "Something looks wrong";
  const lines = [];
  if (row.n) lines.push(`Issue #${row.n}`, "");
  lines.push("Something is wrong on Parlay of the Day. Fix it.", "");
  lines.push(`Page: ${row.page || "/"}`);
  if (row.heading) lines.push(`On screen: ${row.heading}`);
  if (row.doing) lines.push(`They were: ${row.doing}`);
  lines.push(`They picked: ${kind}`);
  if (row.note) lines.push(`They wrote: ${row.note}`);
  if (row.clicks) lines.push(`Last taps: ${row.clicks}`);
  if (row.errors) lines.push(`Page errors: ${row.errors}`);
  if (row.view) lines.push(`Screen: ${row.view}`);
  if (row.shot) lines.push("A screenshot of that screen is saved with this report.");
  if (row.stale) lines.push("They were on an older copy of the site.");
  lines.push("", "Change this page so the thing they were doing works. Leave the rest of the site alone.");
  return lines.join("\n");
}

async function save(readKey, writeKey, user, body) {
  const kind = KINDS[body.kind] ? body.kind : "wrong";
  const row = {
    id: crypto.randomBytes(8).toString("hex"),
    n: 0,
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
  const shot = shotOf(body);
  if (shot) { row.shot = shot.shot; row.shotMime = shot.shotMime; }
  const data = await load(readKey);
  stampNumbers(data.issues);
  row.n = data.issues.reduce((top, item) => Math.max(top, Number(item.n) || 0), 0) + 1;
  row.prompt = promptOf(row);
  data.issues.unshift(row);
  data.issues = data.issues.slice(0, 40);
  data.issues.forEach((item, index) => { if (index > 24) { delete item.shot; delete item.shotMime; } });
  await writeKey(KEY, data);
  return { ok: true, issues: data.issues.slice(0, 40).map(view) };
}

function view(row) {
  return {
    id: row.id,
    n: Number(row.n) || 0,
    at: row.at,
    name: row.name || "Guest",
    kind: row.kind,
    kindSay: KINDS[row.kind] || "Something looks wrong",
    note: row.note || "",
    page: row.page || "/",
    heading: row.heading || "",
    doing: row.doing || "",
    clicks: row.clicks || "",
    prompt: row.prompt || promptOf(row),
    status: STATUS[row.status] ? row.status : "todo",
    statusSay: STATUS[row.status] || "Todo",
    shot: !!row.shot
  };
}

async function shot(readKey, id) {
  const data = await load(readKey);
  const row = data.issues.find((item) => item.id === String(id || ""));
  if (!row || !row.shot) return null;
  return { mime: row.shotMime || "image/jpeg", image: row.shot };
}

async function drop(readKey, writeKey, body) {
  const id = String((body && body.id) || "").trim();
  if (!id) return { error: "That report is gone." };
  const data = await load(readKey);
  const next = data.issues.filter((item) => item.id !== id);
  if (next.length === data.issues.length) return { error: "That report is gone." };
  data.issues = next;
  await writeKey(KEY, data);
  return list(readKey);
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

async function list(readKey, writeKey) {
  const data = await load(readKey);
  if (writeKey && stampNumbers(data.issues)) await writeKey(KEY, data);
  return { issues: data.issues.slice(0, 40).map(view) };
}

module.exports = { save, list, mark, drop, shot };
