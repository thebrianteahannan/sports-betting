/** Admin list of Sleeper usernames that used Fantasy Start/Sit. */

function fantasyUseCard(row) {
  const last = row.last && typeof when === "function" ? `${when(row.last)} ET` : (row.last || "—");
  const gist = `History ${row.total} · Today ${row.today} · Last 7 days ${row.week}`;
  const acts = `<p class="pick-save"><button type="button" data-fantasy-drop="${esc(row.name)}">Delete</button></p>`;
  return typeof adminCard === "function"
    ? adminCard(esc(row.name), gist, [`Last check ${last}`], acts)
    : `<div class="rec-bet"><b>${esc(row.name)}</b><p class="rec-gist">${gist}</p><span>Last check ${esc(last)}</span>${acts}</div>`;
}

function paintFantasyRows(users) {
  const list = document.getElementById("admin-fantasy-list");
  if (!list) return;
  const rows = users || [];
  if (!rows.length) { list.innerHTML = "<p>No Sleeper usernames yet.</p>"; return; }
  list.innerHTML = `<p class="quiet">${rows.length} ${rows.length === 1 ? "username" : "usernames"}. A check is a username lookup, Check my teams, or opening a league.</p>${rows.map(fantasyUseCard).join("")}`;
}

async function paintFantasyUse() {
  const list = document.getElementById("admin-fantasy-list");
  if (!list) return;
  list.textContent = "Loading…";
  const response = await fetch("/api/admin/fantasy-use", { cache: "no-store" });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) { list.textContent = data.error || "Could not load."; return; }
  paintFantasyRows(data.users);
}

function bindFantasyUse() {
  const list = document.getElementById("admin-fantasy-list");
  if (!list || list.dataset.bound) return;
  list.dataset.bound = "1";
  list.addEventListener("click", async (event) => {
    const drop = event.target.closest("[data-fantasy-drop]");
    if (drop) {
      event.preventDefault();
      event.stopPropagation();
      const name = drop.dataset.fantasyDrop || "";
      const card = drop.closest(".rec-bet");
      if (!name || !card || card.querySelector(".fantasy-use-ask")) return;
      const ask = document.createElement("p");
      ask.className = "pick-save fantasy-use-ask";
      ask.innerHTML = `<span>Delete ${esc(name)}?</span><button type="button" data-fantasy-yes="${esc(name)}">Yes, delete</button><button type="button" data-fantasy-no>Cancel</button>`;
      drop.closest("p").after(ask);
      return;
    }
    if (event.target.closest("[data-fantasy-no]")) {
      event.preventDefault();
      const ask = event.target.closest(".fantasy-use-ask");
      if (ask) ask.remove();
      return;
    }
    const yes = event.target.closest("[data-fantasy-yes]");
    if (!yes) return;
    event.preventDefault();
    event.stopPropagation();
    yes.disabled = true;
    const response = await fetch("/api/admin/fantasy-use", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: yes.dataset.fantasyYes || "" }) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) { yes.disabled = false; return; }
    paintFantasyRows(data.users);
  });
}

window.paintFantasyUse = paintFantasyUse;
bindFantasyUse();
