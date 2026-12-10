/** Red ball: the person says this page is wrong. Admin copies the prompt. */
const ISSUE_KINDS = [
  ["nothing", "Nothing happened"],
  ["slow", "The page is slow"],
  ["missing", "The data is not showing"],
  ["wrong", "Something looks wrong"],
  ["error", "I saw an error"]
];
const issueErrors = [];
const issueClicks = [];
const issuePrompts = {};

function issueNoteError(text) {
  const line = String(text || "").replace(/\s+/g, " ").trim().slice(0, 180);
  if (!line || issueErrors.includes(line)) return;
  issueErrors.push(line);
  if (issueErrors.length > 4) issueErrors.shift();
}

function issueWhenLabel(id) {
  return { done: "Finished Today", live: "Live", next: "Upcoming Today", tomorrow: "Tomorrow", week: "This Week" }[id] || id || "";
}

function issueNow() {
  const bits = [];
  const board = document.querySelector("#desk-glass-in .find-board");
  const page = board && board.dataset.page;
  if (page === "find") bits.push("The Bets");
  else if (page === "rec") bits.push("Parlay's Picks");
  else if (page) bits.push(page);
  const box = document.querySelector(".quick-add");
  if (box && typeof quickAdd !== "undefined") {
    const picked = box.querySelector(".quick-add-chip.on");
    const who = picked ? picked.textContent.replace(/\s+/g, " ").trim() : (quickAdd.player || "");
    const step = ["Quick Add", issueWhenLabel(quickAdd.when), quickAdd.sport, quickAdd.team, who, quickAdd.prop].filter(Boolean);
    bits.push(step.join(" → "));
  }
  const head = document.querySelector("#desk-glass-in h2, .live-top h1");
  const heading = head ? head.textContent.replace(/\s+/g, " ").trim().slice(0, 160) : "";
  return { heading, doing: bits.join(". ") };
}

function issueClose() {
  const pop = document.getElementById("issue-pop");
  if (pop) pop.remove();
}

function issueOpen() {
  if (document.getElementById("issue-pop")) { issueClose(); return; }
  const pop = document.createElement("div");
  pop.id = "issue-pop";
  const card = document.createElement("form");
  card.id = "issue-card";
  const title = document.createElement("b");
  title.textContent = "What went wrong?";
  const pick = document.createElement("select");
  pick.name = "kind";
  ISSUE_KINDS.forEach(([id, label]) => {
    const opt = document.createElement("option");
    opt.value = id;
    opt.textContent = label;
    pick.append(opt);
  });
  const note = document.createElement("textarea");
  note.name = "note";
  note.rows = 4;
  note.maxLength = 800;
  note.placeholder = "What are you seeing?";
  note.setAttribute("aria-label", "What are you seeing?");
  const acts = document.createElement("div");
  acts.className = "issue-acts";
  const send = document.createElement("button");
  send.type = "submit";
  send.textContent = "Send";
  const stop = document.createElement("button");
  stop.type = "button";
  stop.className = "ghost";
  stop.textContent = "Never mind";
  stop.addEventListener("click", issueClose);
  const say = document.createElement("p");
  say.className = "issue-say";
  say.hidden = true;
  acts.append(send, stop);
  card.append(title, pick, note, acts, say);
  if (window.siteUpdateOn) {
    const warn = document.createElement("p");
    warn.className = "issue-update";
    warn.textContent = "An update is available. Update and try again. This note still sends.";
    card.insertBefore(warn, pick);
  }
  card.addEventListener("submit", (event) => {
    event.preventDefault();
    issueSend(card, send, say);
  });
  pop.addEventListener("click", (event) => { if (event.target === pop) issueClose(); });
  pop.append(card);
  document.body.append(pop);
  note.focus();
}

async function issueSend(card, send, say) {
  const spot = issueNow();
  const body = {
    kind: (card.kind && card.kind.value) || "wrong",
    note: (card.note && card.note.value) || "",
    page: `${location.pathname}${location.search}`,
    heading: spot.heading,
    doing: spot.doing,
    clicks: issueClicks.join(", "),
    errors: issueErrors.join(" | "),
    view: `${window.innerWidth}x${window.innerHeight}`,
    stale: !!window.siteUpdateOn
  };
  send.disabled = true;
  say.hidden = false;
  say.textContent = "Sending.";
  try {
    const res = await fetch("/api/issues", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "That did not send.");
    say.textContent = "Got it.";
    setTimeout(issueClose, 700);
  } catch (error) {
    send.disabled = false;
    say.textContent = String((error && error.message) || error);
  }
}

function mountIssueBall() {
  if (document.getElementById("issue-ball")) return;
  const ball = document.createElement("button");
  ball.type = "button";
  ball.id = "issue-ball";
  ball.setAttribute("aria-label", "Feedback");
  ball.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 7h10a2 2 0 0 1 2 2v5.5a2 2 0 0 1-2 2H11l-3.2 2.6V16.5H7a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z"/><path d="M9 10.5h6M9 13.2h3.5"/></svg>`;
  ball.addEventListener("click", issueOpen);
  document.body.append(ball);
}

function siteUpdateGo() {
  const note = document.getElementById("site-update");
  if (note) {
    note.disabled = true;
    note.textContent = "Updating…";
  }
  const next = new URL(location.href);
  next.searchParams.set("fresh", String(Date.now()));
  location.replace(next.pathname + next.search + next.hash);
}

function siteUpdateClean() {
  const url = new URL(location.href);
  if (!url.searchParams.has("fresh")) return;
  url.searchParams.delete("fresh");
  history.replaceState(null, "", url.pathname + url.search + url.hash);
}

function siteUpdateShow() {
  if (window.siteUpdateOn || document.getElementById("site-update")) return;
  window.siteUpdateOn = true;
  const note = document.createElement("button");
  note.type = "button";
  note.id = "site-update";
  note.textContent = "An update is available";
  note.addEventListener("click", siteUpdateGo);
  document.body.append(note);
}

function siteUpdateWatch() {
  siteUpdateClean();
  const mine = window.SITE_BUILD || "";
  if (!mine) return;
  const look = () => {
    fetch("/api/build", { cache: "no-store" }).then((res) => (res.ok ? res.json() : null)).then((data) => {
      if (data && data.id && data.id !== mine) siteUpdateShow();
    }).catch(() => {});
  };
  look();
  setInterval(look, 60000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) look(); });
}

function paintIssues(payload) {
  const list = document.getElementById("admin-issues");
  const tab = document.querySelector('[data-admin-tab="issues"]');
  const rows = (payload && payload.issues) || [];
  if (tab) tab.textContent = rows.length ? `Issues (${rows.length})` : "Issues";
  if (!list) return;
  Object.keys(issuePrompts).forEach((id) => delete issuePrompts[id]);
  if (!rows.length) {
    list.innerHTML = "<p>No reports yet.</p>";
    return;
  }
  list.innerHTML = rows.map((row) => {
    issuePrompts[row.id] = row.prompt || "";
    const stamp = typeof when === "function" ? `${when(row.at)} ET` : String(row.at || "");
    const wrote = row.note ? `<p>${esc(row.note)}</p>` : "";
    const where = [row.page, row.doing].filter(Boolean).join(" · ");
    return `<div class="rec-bet"><b>${esc(row.name || "Guest")} · ${esc(row.kindSay || "")}</b><p class="rec-gist">${esc(stamp)}${where ? ` · ${esc(where)}` : ""}</p>${wrote}<pre class="issue-prompt">${esc(row.prompt || "")}</pre><p class="issue-acts"><button type="button" data-issue-copy="${esc(row.id)}">Copy the prompt</button></p></div>`;
  }).join("");
}

async function loadIssues() {
  const list = document.getElementById("admin-issues");
  try {
    const res = await fetch("/api/issues");
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Could not load the reports.");
    paintIssues(data);
  } catch (error) {
    if (list) list.textContent = String((error && error.message) || error);
  }
}

function bindIssues() {
  const list = document.getElementById("admin-issues");
  if (!list || list.dataset.bound) return;
  list.dataset.bound = "1";
  list.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-issue-copy]");
    if (!button) return;
    const text = issuePrompts[button.dataset.issueCopy] || "";
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch (error) {
      const box = document.createElement("textarea");
      box.value = text;
      document.body.append(box);
      box.select();
      document.execCommand("copy");
      box.remove();
    }
    const was = button.textContent;
    button.textContent = "Copied";
    setTimeout(() => { if (button.isConnected) button.textContent = was; }, 1200);
  });
}

window.addEventListener("error", (event) => issueNoteError(event.message));
window.addEventListener("unhandledrejection", (event) => issueNoteError((event.reason && event.reason.message) || event.reason));
document.addEventListener("click", (event) => {
  const node = event.target.closest("button, a, [role='button']");
  if (!node || node.closest("#issue-pop, #issue-ball, #admin-issues")) return;
  const label = (node.getAttribute("aria-label") || node.textContent || "").replace(/\s+/g, " ").trim().slice(0, 60);
  if (!label) return;
  issueClicks.push(label);
  if (issueClicks.length > 6) issueClicks.shift();
}, true);
window.paintIssues = paintIssues;
window.loadIssues = loadIssues;
mountIssueBall();
bindIssues();
siteUpdateWatch();
