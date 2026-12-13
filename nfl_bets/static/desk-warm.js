/** Pull tonight's board while the poster is up. */

let deskWarmStarted = false;

function deskWarmStart() {
  if (deskWarmStarted || window.deskWarmReady) return;
  if (!window.memberReady || document.body.classList.contains("needs-member") || typeof loadFind !== "function") return;
  deskWarmStarted = true;
  window.deskWarmReady = true;
  if (typeof menuWaitRelease === "function") menuWaitRelease();
  if (typeof tvTickWarmGo === "function") tvTickWarmGo();
  loadFind("today").then((data) => {
    if (typeof findTodayWrite === "function") findTodayWrite(data);
  }).catch(() => {});
  if (typeof homeGamesLoad === "function") homeGamesLoad();
}

setInterval(deskWarmStart, 400);
