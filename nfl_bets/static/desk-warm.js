/** Pull tonight's board, the week, and the live games while the poster is up. */

let deskWarmStarted = false;

function deskWarmStart() {
  if (deskWarmStarted || window.deskWarmReady) return;
  if (!window.memberReady || document.body.classList.contains("needs-member") || typeof loadFind !== "function") return;
  deskWarmStarted = true;
  const finish = () => {
    if (window.deskWarmReady) return;
    window.deskWarmReady = true;
    if (typeof menuWaitRelease === "function") menuWaitRelease();
    if (typeof tvTickWarmGo === "function") tvTickWarmGo();
  };
  loadFind("today").then((data) => {
    if (typeof findTodayWrite === "function") findTodayWrite(data);
  }).then(finish, finish);
  loadFind("week").catch(() => {});
  if (typeof homeGamesLoad === "function") homeGamesLoad();
  if (typeof homeLaterLoad === "function") homeLaterLoad();
  setTimeout(finish, 20000);
}

setInterval(deskWarmStart, 400);
