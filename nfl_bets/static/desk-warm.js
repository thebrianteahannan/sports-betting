/** Pull tonight's board, the week, and the live games while the poster is up. */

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
  loadFind("week").catch(() => {});
  if (typeof homeGamesLoad === "function") homeGamesLoad();
  if (typeof homeLaterLoad === "function") homeLaterLoad();
}

setInterval(deskWarmStart, 400);
