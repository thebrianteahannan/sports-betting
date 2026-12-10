/** The running copy. A page keeps the id it loaded with and asks again later. */

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const SKIP = new Set(["output", ".git", "node_modules", "dist"]);
let cache = { at: 0, id: "" };

function newest(dir) {
  let max = 0;
  let names = [];
  try { names = fs.readdirSync(dir); } catch { return 0; }
  names.forEach((name) => {
    if (SKIP.has(name) || name.startsWith(".")) return;
    const full = path.join(dir, name);
    let stat;
    try { stat = fs.statSync(full); } catch { return; }
    if (stat.isDirectory()) max = Math.max(max, newest(full));
    else if (/\.(js|css|html|py)$/.test(name)) max = Math.max(max, stat.mtimeMs);
  });
  return max;
}

function id() {
  if (cache.id && Date.now() - cache.at < 15000) return cache.id;
  let git = "";
  try { git = execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: __dirname, encoding: "utf8", timeout: 2000 }).trim(); } catch { git = ""; }
  cache = { at: Date.now(), id: `${git || "local"}-${Math.round(newest(__dirname))}` };
  return cache.id;
}

module.exports = { id };
