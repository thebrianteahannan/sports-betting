/** Home scripts/styles: small gate first; the TV next; the rest in short pieces. */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const STATIC = path.join(__dirname, "nfl_bets", "static");
const TAG = /<script src="\/([\w\-]+\.js)\?v=\d+"><\/script>/g;
const STYLE = /<link rel="stylesheet" href="\/([\w\-]+\.css)\?v=\d+"\s*\/?>/g;
const PART = 60 * 1024;

/** Membership check + gate form only. One giant script locks the phone and PageSpeed. */
const GATE_JS = new Set([
  "app.js", "desk.js", "members.js", "billing.js", "trial-warn.js",
]);
const GATE_CSS = new Set([
  "app.css", "desk.css",
]);
/** What the sign-in screen shows: ticker, sample, state list. Not the whole app. */
const SOON_JS = new Set([
  "states.js", "gate-sample.js", "tv-ticker.js", "tv-lazy.js", "bird-tips.js", "site-qr.js", "desk-warm.js",
]);
const SOON_CSS = new Set([
  "states.css", "gate-sample.css", "tv-ticker.css", "site-qr.css",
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

function chunkSources(names) {
  const chunks = [];
  let buf = [];
  let size = 0;
  names.forEach((name) => {
    const text = `${fs.readFileSync(path.join(STATIC, name), "utf8")}\n;`;
    if (buf.length && size + text.length > PART) {
      chunks.push(buf.join("\n"));
      buf = [];
      size = 0;
    }
    buf.push(text);
    size += text.length;
  });
  if (buf.length) chunks.push(buf.join("\n"));
  return chunks;
}

function moreLoader(soonHash, soonCssHash, partHashes, moreCssHash) {
  return `
;(function () {
  if (window.podLoadSoon) return;
  window.podLoadSoon = function () {
    if (window.__podSoon) return;
    window.__podSoon = true;
    var link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = "/bundle-soon.css?v=${soonCssHash}";
    document.head.appendChild(link);
    var script = document.createElement("script");
    script.src = "/bundle-soon.js?v=${soonHash}";
    document.body.appendChild(script);
  };
  var parts = ${JSON.stringify(partHashes)};
  function loadPart(i) {
    if (i >= parts.length) {
      document.querySelectorAll("img[data-pod-src]").forEach(function (img) {
        var next = img.getAttribute("data-pod-src");
        if (next) img.src = next;
        img.removeAttribute("data-pod-src");
      });
      return;
    }
    var script = document.createElement("script");
    script.src = "/bundle-more.js?v=" + parts[i] + "&part=" + i;
    script.onload = script.onerror = function () { setTimeout(function () { loadPart(i + 1); }, 40); };
    document.body.appendChild(script);
  }
  window.podLoadMore = function () {
    if (window.__podMore) return;
    window.__podMore = true;
    window.podLoadSoon();
    var link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = "/bundle-more.css?v=${moreCssHash}";
    document.head.appendChild(link);
    setTimeout(function () { loadPart(0); }, 0);
  };
  var kick = function () { window.podLoadMore(); };
  window.addEventListener("pointerdown", kick, { once: true, capture: true });
  window.addEventListener("keydown", kick, { once: true });
  var arm = function () {
    var guest = document.body && document.body.classList.contains("needs-member");
    setTimeout(kick, guest ? 15000 : 800);
  };
  if (document.readyState === "complete") arm();
  else window.addEventListener("load", arm, { once: true });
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
  const soonNames = names.filter((name) => SOON_JS.has(name));
  const restNames = names.filter((name) => !GATE_JS.has(name) && !SOON_JS.has(name));
  const gateStyles = styles.filter((name) => GATE_CSS.has(name));
  const soonStyles = styles.filter((name) => SOON_CSS.has(name));
  const restStyles = styles.filter((name) => !GATE_CSS.has(name) && !SOON_CSS.has(name));

  const soon = joinFiles(soonNames);
  const soonCss = joinCss(soonStyles);
  const soonHash = hashOf(soon);
  const soonCssHash = hashOf(soonCss);
  const parts = chunkSources(restNames);
  const partHashes = parts.map(hashOf);
  const more = parts.join("\n");
  const moreCss = joinCss(restStyles);
  const moreCssHash = hashOf(moreCss);
  // Loader first so showGate/showMember can call it while members.js boots.
  const body = moreLoader(soonHash, soonCssHash, partHashes, moreCssHash) + joinFiles(gateNames);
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

  made = { key, page, body, soon, soonCss, more, parts, css, moreCss, hash, soonHash, soonCssHash, cssHash, moreCssHash };
  return made;
}

module.exports = { bundlePage };
