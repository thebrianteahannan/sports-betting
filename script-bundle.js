/** The home page's scripts and styles joined into one file each, so a first visit is not dozens of requests. */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const STATIC = path.join(__dirname, "nfl_bets", "static");
const TAG = /<script src="\/([\w\-]+\.js)\?v=\d+"><\/script>/g;
const STYLE = /<link rel="stylesheet" href="\/([\w\-]+\.css)\?v=\d+"\s*\/?>/g;
let made = null;

function bundlePage() {
  const html = fs.readFileSync(path.join(STATIC, "index.html"), "utf8");
  const names = [...html.matchAll(TAG)].map((match) => match[1]);
  const styles = [...html.matchAll(STYLE)].map((match) => match[1]);
  const stamp = (name) => fs.statSync(path.join(STATIC, name)).mtimeMs;
  const key = html + names.map(stamp).join(",") + "|" + styles.map(stamp).join(",");
  if (made && made.key === key) return made;
  const body = names.map((name) => `${fs.readFileSync(path.join(STATIC, name), "utf8")}\n;`).join("\n");
  const css = styles.map((name) => fs.readFileSync(path.join(STATIC, name), "utf8")).join("\n");
  const hash = crypto.createHash("sha1").update(body).digest("hex").slice(0, 12);
  const cssHash = crypto.createHash("sha1").update(css).digest("hex").slice(0, 12);
  let first = true;
  let firstCss = true;
  const page = html
    .replace(TAG, () => (first ? ((first = false), `<script src="/bundle.js?v=${hash}"></script>`) : ""))
    .replace(STYLE, () => (firstCss ? ((firstCss = false), `<link rel="stylesheet" href="/bundle.css?v=${cssHash}">`) : ""));
  made = { key, page, body, css };
  return made;
}

module.exports = { bundlePage };
