/** Home scripts/styles: small gate first; the rest loads after the gate is up. */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const STATIC = path.join(__dirname, "nfl_bets", "static");
const TAG = /<script src="\/([\w\-]+\.js)\?v=\d+"><\/script>/g;
const STYLE = /<link rel="stylesheet" href="\/([\w\-]+\.css)\?v=\d+"\s*\/?>/g;

/** Membership check + gate form only. Ticker and the rest wait until after sign-in shows. */
const GATE_JS = new Set([
  "app.js", "desk.js", "members.js", "billing.js", "trial-warn.js",
]);
const GATE_CSS = new Set([
  "app.css", "desk.css",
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

function moreLoader(moreHash, moreCssHash) {
  return `
;(function () {
  if (window.podLoadMore) return;
  window.podLoadMore = function () {
    if (window.__podMore) return;
    window.__podMore = true;
    var link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = "/bundle-more.css?v=${moreCssHash}";
    document.head.appendChild(link);
    var script = document.createElement("script");
    script.src = "/bundle-more.js?v=${moreHash}";
    script.onload = function () {
      document.querySelectorAll("img[data-pod-src]").forEach(function (img) {
        var next = img.getAttribute("data-pod-src");
        if (next) img.src = next;
        img.removeAttribute("data-pod-src");
      });
    };
    document.body.appendChild(script);
  };
  setTimeout(function () { if (typeof window.podLoadMore === "function") window.podLoadMore(); }, 5000);
})();
`;
}

function bundlePage() {
  const html = fs.readFileSync(path.join(STATIC, "index.html"), "utf8");
  const names = [...html.matchAll(TAG)].map((match) => match[1]);
  const styles = [...html.matchAll(STYLE)].map((match) => match[1]);
  const stamp = (name) => fs.statSync(path.join(STATIC, name)).mtimeMs;
  const key = "v2|" + html + names.map(stamp).join(",") + "|" + styles.map(stamp).join(",");
  if (made && made.key === key) return made;

  const gateNames = names.filter((name) => GATE_JS.has(name));
  const restNames = names.filter((name) => !GATE_JS.has(name));
  const gateStyles = styles.filter((name) => GATE_CSS.has(name));
  const restStyles = styles.filter((name) => !GATE_CSS.has(name));

  const more = joinFiles(restNames);
  const moreCss = joinCss(restStyles);
  const moreHash = hashOf(more);
  const moreCssHash = hashOf(moreCss);
  // Loader first so showGate/showMember can call it while members.js boots.
  const body = moreLoader(moreHash, moreCssHash) + joinFiles(gateNames);
  const css = joinCss(gateStyles);
  const hash = hashOf(body);
  const cssHash = hashOf(css);

  let firstJs = true;
  let firstCss = true;
  const page = html
    .replace(TAG, () => {
      if (!firstJs) return "";
      firstJs = false;
      return `<script src="/bundle.js?v=${hash}"></script>`;
    })
    .replace(STYLE, () => {
      if (!firstCss) return "";
      firstCss = false;
      return `<link rel="preload" href="/bundle.css?v=${cssHash}" as="style">\n<link rel="preload" href="/bundle.js?v=${hash}" as="script">\n<link rel="stylesheet" href="/bundle.css?v=${cssHash}">`;
    });

  made = { key, page, body, more, css, moreCss, hash, moreHash, cssHash, moreCssHash };
  return made;
}

module.exports = { bundlePage };
