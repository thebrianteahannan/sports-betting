/** Home scripts/styles: a small gate bundle first, then the rest deferred. */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const STATIC = path.join(__dirname, "nfl_bets", "static");
const TAG = /<script src="\/([\w\-]+\.js)\?v=\d+"><\/script>/g;
const STYLE = /<link rel="stylesheet" href="\/([\w\-]+\.css)\?v=\d+"\s*\/?>/g;

/** Enough for the desk scene, membership check, and gate form. */
const GATE_JS = new Set([
  "app.js", "desk.js", "members.js", "billing.js", "trial-warn.js",
  "gate-sample.js", "tv-ticker.js", "home-games.js", "top-bar.js",
  "issue-ball.js", "issue-try.js", "site-qr.js", "bird-tips.js",
  "states.js", "chat.js", "chat-card.js", "notify.js", "club-theme.js",
]);
const GATE_CSS = new Set([
  "app.css", "desk.css", "gate-sample.css", "tv-ticker.css", "home-games.css",
  "top-bar.css", "issue-ball.css", "site-qr.css", "states.css", "chat.css", "club-theme.css",
]);

let made = null;

function joinFiles(names) {
  return names.map((name) => `${fs.readFileSync(path.join(STATIC, name), "utf8")}\n;`).join("\n");
}

function joinCss(names) {
  return names.map((name) => fs.readFileSync(path.join(STATIC, name), "utf8")).join("\n");
}

function hashOf(text) {
  return crypto.createHash("sha1").update(text).digest("hex").slice(0, 12);
}

function bundlePage() {
  const html = fs.readFileSync(path.join(STATIC, "index.html"), "utf8");
  const names = [...html.matchAll(TAG)].map((match) => match[1]);
  const styles = [...html.matchAll(STYLE)].map((match) => match[1]);
  const stamp = (name) => fs.statSync(path.join(STATIC, name)).mtimeMs;
  const key = html + names.map(stamp).join(",") + "|" + styles.map(stamp).join(",");
  if (made && made.key === key) return made;

  const gateNames = names.filter((name) => GATE_JS.has(name));
  const restNames = names.filter((name) => !GATE_JS.has(name));
  const gateStyles = styles.filter((name) => GATE_CSS.has(name));
  const restStyles = styles.filter((name) => !GATE_CSS.has(name));

  const body = joinFiles(gateNames);
  const more = joinFiles(restNames);
  const css = joinCss(gateStyles);
  const moreCss = joinCss(restStyles);
  const hash = hashOf(body);
  const moreHash = hashOf(more);
  const cssHash = hashOf(css);
  const moreCssHash = hashOf(moreCss);

  let firstJs = true;
  let firstCss = true;
  const page = html
    .replace(TAG, () => {
      if (!firstJs) return "";
      firstJs = false;
      return `<script src="/bundle.js?v=${hash}"></script>\n<script src="/bundle-more.js?v=${moreHash}" defer></script>`;
    })
    .replace(STYLE, () => {
      if (!firstCss) return "";
      firstCss = false;
      return `<link rel="stylesheet" href="/bundle.css?v=${cssHash}">\n<link rel="stylesheet" href="/bundle-more.css?v=${moreCssHash}">`;
    });

  made = { key, page, body, more, css, moreCss, hash, moreHash, cssHash, moreCssHash };
  return made;
}

module.exports = { bundlePage };
