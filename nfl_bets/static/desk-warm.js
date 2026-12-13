/** Pull tonight's board while the poster is up, then the live board. */

let deskWarmStarted = false;

function deskPartMark(part) {
  window.deskPart = window.deskPart || {};
  if (window.deskPart[part]) return;
  window.deskPart[part] = true;
  if (typeof menuWaitRelease === "function") menuWaitRelease();
}

function deskWarmStart() {
  if (deskWarmStarted) return;
  if (!window.memberReady || document.body.classList.contains("needs-member") || typeof loadFind !== "function") return;
  deskWarmStarted = true;
  window.deskWarmReady = true;
  window.deskLiveHold = true;
  if (typeof tvTickWarmGo === "function") tvTickWarmGo();
  if (typeof findTodayRead === "function" && findTodayRead()) deskPartMark("today");
  Promise.resolve(typeof newsLoad === "function" ? newsLoad() : null).then(() => deskPartMark("news"), () => deskPartMark("news"));
  loadFind("today").then((data) => {
    if (typeof findTodayWrite === "function") findTodayWrite(data);
  }).catch(() => {}).then(() => {
    deskPartMark("today");
    window.deskLiveHold = false;
    Promise.resolve(typeof homeLaterLoad === "function" ? homeLaterLoad() : null).then(() => deskPartMark("live"), () => deskPartMark("live"));
  });
  if (typeof homeGamesLoad === "function") homeGamesLoad();
}

setInterval(deskWarmStart, 400);
