/** Warm today, news, and The Games on the greeting. Keep that copy when you come back. */

const DESK_PART_KEY = "pod-desk-part";
let deskWarmStarted = false;
window.deskPart = window.deskPart || {};
try {
  const saved = JSON.parse(sessionStorage.getItem(DESK_PART_KEY) || "");
  if (saved && typeof saved === "object") ["today", "news", "live"].forEach((part) => { if (saved[part]) window.deskPart[part] = true; });
} catch (error) {}

function deskPartMark(part) {
  window.deskPart = window.deskPart || {};
  if (window.deskPart[part]) {
    if (typeof menuWaitRelease === "function") menuWaitRelease();
    return;
  }
  window.deskPart[part] = true;
  try {
    const saved = JSON.parse(sessionStorage.getItem(DESK_PART_KEY) || "") || {};
    saved[part] = Date.now();
    sessionStorage.setItem(DESK_PART_KEY, JSON.stringify(saved));
  } catch (error) {}
  if (typeof menuWaitRelease === "function") menuWaitRelease();
}

function liveHide() {
  const frame = document.getElementById("live-frame");
  if (frame) frame.hidden = true;
  document.body.classList.remove("live-on");
}

function liveFrameSrc(frame) {
  const src = frame && frame.getAttribute("src");
  return src && src !== "about:blank" ? src : "";
}

function paintLive(query) {
  const frame = document.getElementById("live-frame");
  if (!frame) { window.location.href = query ? `/live?${query}` : "/live"; return; }
  const path = query ? `/live?${query}` : "/live";
  if (!liveFrameSrc(frame) || query) frame.src = path;
  document.body.classList.add("live-on");
  frame.hidden = false;
  if (typeof pageUrl === "function") pageUrl("live");
}

function deskWarmLive() {
  const frame = document.getElementById("live-frame");
  if (!frame) { deskPartMark("live"); return; }
  if (frame.dataset.ready) { deskPartMark("live"); return; }
  const done = () => { frame.dataset.ready = "1"; deskPartMark("live"); };
  const start = () => {
    if (liveFrameSrc(frame)) { done(); return; }
    frame.addEventListener("load", done, { once: true });
    frame.src = "/live";
    // Do not hold The Games on a long iframe wait — open once the frame is pointed.
    setTimeout(done, 2500);
  };
  const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 400));
  if (document.readyState === "complete") idle(start, { timeout: 1200 });
  else window.addEventListener("load", () => idle(start, { timeout: 1200 }), { once: true });
}

window.addEventListener("message", (event) => {
  if (event.origin !== location.origin || !event.data || (event.data.pod !== "home" && event.data.pod !== "find" && event.data.pod !== "rec" && event.data.pod !== "news")) return;
  liveHide();
  if ((event.data.pod === "find" || event.data.pod === "rec" || event.data.pod === "news") && typeof birdMenu === "function") birdMenu(event.data.pod);
  else if (window.birdGreet) birdGreet();
});

function deskWarmStart() {
  if (deskWarmStarted) return;
  if (!window.memberReady || document.body.classList.contains("needs-member") || typeof loadFind !== "function") return;
  deskWarmStarted = true;
  window.deskWarmReady = true;
  if (typeof tvTickWarmGo === "function") tvTickWarmGo();
  const cached = typeof findTodayRead === "function" && findTodayRead();
  if (cached) deskPartMark("today");
  if (typeof newsRead === "function" && newsRead()) deskPartMark("news");
  if (window.deskPart.live) deskPartMark("live");
  const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 0));
  // Unlock The Bets as soon as the lookup is in flight when we already have last-good, or when it returns.
  const todayJob = loadFind("today").then((data) => {
    if (typeof findTodayWrite === "function") findTodayWrite(data);
    deskPartMark("today");
  }).catch(() => deskPartMark("today"));
  if (cached) deskPartMark("today");
  idle(() => {
    Promise.resolve(typeof newsLoad === "function" ? newsLoad() : null).then(() => deskPartMark("news"), () => deskPartMark("news"));
    deskWarmLive();
    if (typeof homeGamesLoad === "function") homeGamesLoad();
  }, { timeout: 900 });
  return todayJob;
}

function deskWarmWatch() {
  if (deskWarmStarted) return;
  deskWarmStart();
  if (!deskWarmStarted) setTimeout(deskWarmWatch, 250);
}

window.liveHide = liveHide;
window.paintLive = paintLive;
deskWarmWatch();
