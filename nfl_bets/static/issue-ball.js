/** Red ball: the person says this page is wrong. Admin copies the prompt. */
const ISSUE_KINDS = [
  ["suggest", "Just a suggestion"],
  ["nothing", "Nothing happened"],
  ["slow", "The page is slow"],
  ["missing", "The data is not showing"],
  ["wrong", "Something looks wrong"],
  ["error", "I saw an error"]
];
const issueErrors = [];
const issueClicks = [];
const issuePrompts = {};
const issueTries = {};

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

let issueShotHold = "";

function issueRank(node) {
  let rank = 0;
  let current = node;
  while (current && current !== document.documentElement) {
    const style = getComputedStyle(current);
    if (style.position !== "static" && style.zIndex !== "auto") rank += Number(style.zIndex) || 0;
    current = current.parentElement;
  }
  return rank;
}

function issueClip(node, box, width, height) {
  let left = Math.max(0, box.left);
  let top = Math.max(0, box.top);
  let right = Math.min(width, box.right);
  let bottom = Math.min(height, box.bottom);
  let current = node.parentElement;
  while (current && current !== document.documentElement) {
    const style = getComputedStyle(current);
    if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return null;
    const parent = current.getBoundingClientRect();
    if (style.overflowX !== "visible") {
      left = Math.max(left, parent.left);
      right = Math.min(right, parent.right);
    }
    if (style.overflowY !== "visible") {
      top = Math.max(top, parent.top);
      bottom = Math.min(bottom, parent.bottom);
    }
    current = current.parentElement;
  }
  if (right - left < 1 || bottom - top < 1) return null;
  return { left, top, right, bottom, width: right - left, height: bottom - top };
}

function issueSeen(node, clip) {
  const y = clip.top + Math.min(clip.height / 2, 6);
  const spots = [clip.left + 2, clip.left + clip.width / 2, clip.right - 2];
  return spots.some((x) => {
    const hit = document.elementFromPoint(Math.max(0, Math.min(x, clip.right - 1)), y);
    if (!hit) return false;
    if (hit === node || node.contains(hit)) return true;
    return hit.contains(node) && getComputedStyle(node).pointerEvents === "none";
  });
}

function issueStyle(cs, box) {
  const bits = [
    "position:absolute", `left:${box.left}px`, `top:${box.top}px`, `width:${box.width}px`, `height:${box.height}px`,
    "overflow:hidden", "box-sizing:border-box", `color:${cs.color}`, `font:${cs.font}`,
    `line-height:${cs.lineHeight}`, `letter-spacing:${cs.letterSpacing}`, `text-align:${cs.textAlign}`,
    `border-radius:${cs.borderRadius}`, `opacity:${cs.opacity}`,
    `padding:${cs.paddingTop} ${cs.paddingRight} ${cs.paddingBottom} ${cs.paddingLeft}`
  ];
  if (cs.backgroundColor && cs.backgroundColor !== "rgba(0, 0, 0, 0)") bits.push(`background-color:${cs.backgroundColor}`);
  ["Top", "Right", "Bottom", "Left"].forEach((side) => {
    const width = cs[`border${side}Width`];
    if (width && width !== "0px") bits.push(`border-${side.toLowerCase()}:${width} ${cs[`border${side}Style`]} ${cs[`border${side}Color`]}`);
  });
  if (cs.boxShadow && cs.boxShadow !== "none") bits.push(`box-shadow:${cs.boxShadow}`);
  return bits.join(";");
}

function issueDrawBoxes(ctx, items, width, height) {
  if (!items.length) return Promise.resolve();
  const chunks = items.map((item, i) => {
    const xml = new XMLSerializer().serializeToString(item.el);
    const clip = item.clip;
    return `<clipPath id="ic${i}"><rect x="${clip.left}" y="${clip.top}" width="${clip.width}" height="${clip.height}"/></clipPath><g clip-path="url(#ic${i})"><foreignObject x="0" y="0" width="${width}" height="${height}">${xml}</foreignObject></g>`;
  }).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${chunks}</svg>`;
  const img = new Image();
  return new Promise((resolve) => {
    img.onload = () => { ctx.drawImage(img, 0, 0, width, height); resolve(); };
    img.onerror = () => resolve();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
}

async function issueGrab() {
  const width = window.innerWidth, height = window.innerHeight;
  const rows = [];
  document.body.querySelectorAll("*").forEach((node, index) => {
    if (node.namespaceURI === "http://www.w3.org/2000/svg") return;
    if (node.closest("[hidden]")) return;
    const box = node.getBoundingClientRect();
    if (box.width < 1 || box.height < 1 || box.bottom < 0 || box.right < 0 || box.top > height || box.left > width) return;
    const cs = getComputedStyle(node);
    if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) === 0) return;
    const clip = issueClip(node, box, width, height);
    if (!clip || !issueSeen(node, clip)) return;
    rows.push({ node, box, cs, clip, index, rank: issueRank(node) });
  });
  rows.sort((a, b) => a.rank - b.rank || a.index - b.index);
  const scale = Math.min(1, 960 / width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext("2d");
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.fillStyle = getComputedStyle(document.body).backgroundColor || "#05080c";
  ctx.fillRect(0, 0, width, height);
  let batch = [];
  const flush = async () => {
    const boxes = batch;
    batch = [];
    await issueDrawBoxes(ctx, boxes, width, height);
  };
  for (const row of rows) {
    const { node, box, cs, clip } = row;
    const picture = node.tagName === "IMG" && node.currentSrc;
    const bg = cs.backgroundImage && cs.backgroundImage !== "none" && /url\(/.test(cs.backgroundImage) ? (cs.backgroundImage.match(/url\(["']?([^"')]+)/) || [])[1] : "";
    if (picture || bg) {
      await flush();
      try {
        const img = picture ? node : await new Promise((resolve) => {
          const one = new Image();
          one.onload = () => resolve(one);
          one.onerror = () => resolve(null);
          one.src = bg;
        });
        if (img) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(clip.left, clip.top, clip.width, clip.height);
          ctx.clip();
          ctx.drawImage(img, box.left, box.top, box.width, box.height);
          ctx.restore();
        }
      } catch (error) {}
    }
    const text = [...node.childNodes].filter((child) => child.nodeType === 3).map((child) => child.textContent).join("");
    const icon = node.querySelector && node.querySelector(":scope > svg");
    const plain = cs.backgroundColor === "rgba(0, 0, 0, 0)" && (!cs.boxShadow || cs.boxShadow === "none") && cs.borderTopWidth === "0px";
    if (!text.trim() && !icon && plain) continue;
    const el = document.createElement("div");
    el.setAttribute("xmlns", "http://www.w3.org/1999/xhtml");
    el.setAttribute("style", issueStyle(cs, box));
    if (text.trim()) el.textContent = text;
    if (icon && !text.trim()) el.innerHTML = icon.outerHTML;
    batch.push({ el, clip });
    if (batch.length > 40) await flush();
  }
  await flush();
  return canvas.toDataURL("image/jpeg", 0.62);
}

function issueClose() {
  const pop = document.getElementById("issue-pop");
  if (pop) pop.remove();
}

let issueOpening = false;

async function issueOpen() {
  if (document.getElementById("issue-pop")) { issueClose(); return; }
  if (issueOpening) return;
  issueOpening = true;
  try { issueShotHold = await issueGrab(); } catch (error) { issueShotHold = ""; }
  issueOpening = false;
  if (document.getElementById("issue-pop")) return;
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
  if (issueShotHold) {
    const preview = document.createElement("img");
    preview.className = "issue-shot";
    preview.alt = "";
    preview.src = issueShotHold;
    card.insertBefore(preview, acts);
  }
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
    stale: !!window.siteUpdateOn,
    shot: issueShotHold
  };
  send.disabled = true;
  say.hidden = false;
  say.textContent = "Sending.";
  try {
    const res = await fetch("/api/issues", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "That did not send.");
    say.textContent = "Got it.";
    const admin = document.getElementById("profile-admin");
    if (admin && !admin.hidden && data.issues) paintIssues(data);
    setTimeout(issueClose, 700);
  } catch (error) {
    send.disabled = false;
    say.textContent = String((error && error.message) || error);
  }
}

function mountIssueBall() {
  let ball = document.getElementById("issue-ball");
  if (!ball) {
    ball = document.createElement("button");
    ball.type = "button";
    ball.id = "issue-ball";
    ball.setAttribute("aria-label", "Feedback");
    ball.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 7h10a2 2 0 0 1 2 2v5.5a2 2 0 0 1-2 2H11l-3.2 2.6V16.5H7a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z"/><path d="M9 10.5h6M9 13.2h3.5"/></svg>`;
    document.body.append(ball);
  }
  if (!ball.dataset.bound) {
    ball.dataset.bound = "1";
    ball.addEventListener("click", issueOpen);
  }
  ball.classList.remove("corner-wait");
  ball.disabled = false;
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

const ISSUE_TABS = [["todo", "Todo"], ["progress", "In Progress"], ["test", "In Test"], ["still", "Still An Issue"], ["fixed", "Fixed"]];
let issueStatusTab = "todo", issueRows = [];

function paintIssues(payload, keepTab) {
  const list = document.getElementById("admin-issues");
  const tab = document.querySelector('[data-admin-tab="issues"]');
  const rows = issueRows = (payload && payload.issues) || [];
  const open = rows.filter((row) => row.status !== "fixed").length;
  if (tab) tab.textContent = open ? `Issues (${open})` : "Issues";
  if (!list) return;
  Object.keys(issuePrompts).forEach((id) => delete issuePrompts[id]);
  Object.keys(issueTries).forEach((id) => delete issueTries[id]);
  const counts = Object.fromEntries(ISSUE_TABS.map(([id]) => [id, 0]));
  rows.forEach((row) => { const s = row.status || "todo"; counts[counts[s] != null ? s : "todo"] += 1; });
  if (!keepTab && !counts[issueStatusTab] && ISSUE_TABS.some(([id]) => counts[id])) issueStatusTab = (ISSUE_TABS.find(([id]) => counts[id]) || ["todo"])[0];
  const filters = `<nav class="tabs issue-filters">${ISSUE_TABS.map(([id, label]) => `<button type="button" class="tab${issueStatusTab === id ? " on" : ""}" data-issue-filter="${id}">${label}${counts[id] ? ` (${counts[id]})` : ""}</button>`).join("")}</nav>`;
  if (!rows.length) { list.innerHTML = `${filters}<p>No reports yet.</p>`; return; }
  const statusBtn = (row, status, label) => `<button type="button" data-issue-id="${esc(row.id)}" data-issue-status="${status}"${row.status === status ? " class=\"on\"" : ""}>${label}</button>`;
  const cards = rows.filter((row) => (row.status || "todo") === issueStatusTab).map((row) => {
    issuePrompts[row.id] = row.prompt || "";
    issueTries[row.id] = { id: row.id, n: row.n || 0, page: row.page || "/", doing: row.doing || "", clicks: row.clicks || "", note: row.note || "" };
    const stamp = typeof when === "function" ? `${when(row.at)} ET` : String(row.at || "");
    const wrote = row.note ? `<p>${esc(row.note)}</p>` : "";
    const where = [row.page, row.doing].filter(Boolean).join(" · ");
    const status = row.status || "todo";
    const shot = row.shot ? `<img class="issue-shot" alt="" src="/api/issues/shot?id=${esc(row.id)}">` : "";
    return `<div class="rec-bet issue-${esc(status)}"><b>#${row.n || "?"} · ${esc(row.name || "Guest")} · ${esc(row.kindSay || "")}</b><p class="rec-gist">${esc(stamp)}${where ? ` · ${esc(where)}` : ""}</p>${wrote}${shot}<p class="issue-status">${ISSUE_TABS.map(([id, label]) => statusBtn(row, id, label)).join("")}</p><pre class="issue-prompt">${esc(row.prompt || "")}</pre><p class="issue-acts"><button type="button" class="issue-try" data-issue-try="${esc(row.id)}">Try it</button><button type="button" data-issue-copy="${esc(row.id)}">Copy the prompt</button><button type="button" class="issue-drop" data-issue-drop="${esc(row.id)}">Delete</button></p></div>`;
  }).join("");
  list.innerHTML = `${filters}${cards || "<p>No reports in this status.</p>"}`;
}

async function loadIssues() {
  const list = document.getElementById("admin-issues");
  if (list && !list.querySelector(".rec-bet")) list.innerHTML = `<p class="issue-wait">The reports are loading.</p>`;
  try {
    const res = await fetch("/api/issues");
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Could not load the reports.");
    paintIssues(data);
  } catch (error) {
    if (list) list.textContent = String((error && error.message) || error);
  }
}

function issueShotBig(src) {
  const old = document.getElementById("issue-shot-big");
  if (old) old.remove();
  if (!src) return;
  const pop = Object.assign(document.createElement("button"), { id: "issue-shot-big", type: "button", innerHTML: `<img alt="" src="${String(src).replace(/"/g, "&quot;")}">` });
  pop.setAttribute("aria-label", "Close the screenshot");
  pop.addEventListener("click", () => pop.remove());
  document.body.append(pop);
}

function bindIssues() {
  const list = document.getElementById("admin-issues");
  if (!list || list.dataset.bound) return;
  list.dataset.bound = "1";
  document.addEventListener("keydown", (event) => { if (event.key === "Escape") { const open = document.getElementById("issue-shot-big"); if (open) open.remove(); } });
  list.addEventListener("click", async (event) => {
    const filter = event.target.closest("[data-issue-filter]");
    if (filter) { issueStatusTab = filter.dataset.issueFilter || "todo"; paintIssues({ issues: issueRows }, true); return; }
    const shot = event.target.closest("img.issue-shot");
    if (shot) { event.preventDefault(); event.stopPropagation(); issueShotBig(shot.currentSrc || shot.src); return; }
    const statusBtn = event.target.closest("[data-issue-status]");
    if (statusBtn) {
      const id = statusBtn.dataset.issueId || "";
      const status = statusBtn.dataset.issueStatus || "";
      if (!id || !status || statusBtn.classList.contains("on")) return;
      statusBtn.disabled = true;
      try {
        const res = await fetch("/api/issues", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "status", id, status }) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Could not save the status.");
        paintIssues(data);
      } catch (error) {
        statusBtn.disabled = false;
        list.insertAdjacentHTML("afterbegin", `<p class="issue-say">${esc(String((error && error.message) || error))}</p>`);
      }
      return;
    }
    const again = event.target.closest("[data-issue-try]");
    if (again) {
      const row = issueTries[again.dataset.issueTry || ""];
      if (row && typeof issueTry === "function") issueTry(row);
      return;
    }
    const drop = event.target.closest("[data-issue-drop]");
    if (drop) {
      const id = drop.dataset.issueDrop || "";
      const card = drop.closest(".rec-bet");
      if (!id || !card || card.querySelector(".issue-ask")) return;
      const ask = document.createElement("p");
      ask.className = "issue-ask";
      ask.innerHTML = `Delete this report? <button type="button" class="yes">Yes, delete</button> <button type="button">Cancel</button>`;
      drop.parentElement.after(ask);
      ask.querySelector("button:not(.yes)").addEventListener("click", () => ask.remove());
      ask.querySelector(".yes").addEventListener("click", async () => {
        ask.querySelector(".yes").disabled = true;
        try {
          const res = await fetch("/api/issues", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "delete", id }) });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data.error || "Could not delete the report.");
          paintIssues(data);
        } catch (error) {
          ask.remove();
          list.insertAdjacentHTML("afterbegin", `<p class="issue-say">${esc(String((error && error.message) || error))}</p>`);
        }
      });
      return;
    }
    const button = event.target.closest("[data-issue-copy]");
    if (!button) return;
    const text = issuePrompts[button.dataset.issueCopy] || "";
    if (!text) return;
    try { await navigator.clipboard.writeText(text); } catch (error) {
      const box = document.createElement("textarea");
      box.value = text; document.body.append(box); box.select(); document.execCommand("copy"); box.remove();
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
  if (!node || node.closest("#issue-pop, #issue-ball, #admin-issues, #issue-test")) return;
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
