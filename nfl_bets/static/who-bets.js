/** "My Bets" pill over the member's name: the saved bet count, and a tap opens Build a bet. */

function whoBetsMark(count) {
  return count ? `My Bets <b>${count}</b>` : "My Bets";
}
function whoBetsPaint() {
  const count = typeof saveList === "function" ? saveList().length : 0;
  const say = count ? `My Bets, ${count}` : "My Bets";
  document.querySelectorAll("button.find-mine-go").forEach((button) => {
    const text = count ? `My Bets ${count}` : "My Bets";
    if (button.textContent !== text) button.innerHTML = whoBetsMark(count);
    button.setAttribute("aria-label", say);
  });
  const who = document.getElementById("who");
  if (!who || !who.querySelector("#member-profile")) return;
  let pill = who.querySelector(".who-bets");
  if (!pill) {
    pill = document.createElement("button");
    pill.type = "button";
    pill.className = "who-bets";
    pill.addEventListener("click", (event) => {
      event.stopPropagation();
      window.asking = true;
      if (window.goFull) goFull();
      if (window.birdMenu) birdMenu("find");
    });
    who.append(pill);
  }
  pill.hidden = !count;
  const text = count ? `My Bets ${count}` : "My Bets";
  if (pill.textContent !== text) pill.innerHTML = whoBetsMark(count);
}

setInterval(whoBetsPaint, 1000);
