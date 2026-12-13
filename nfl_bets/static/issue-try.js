/** Open the screen a report came from and walk the taps that are still on the page. */

const ISSUE_TRY_WHEN = { "Finished Today": "done", Live: "live", "Upcoming Today": "next", Tomorrow: "tomorrow", "This Week": "week" };

function issueTryPath(doing) {
  const text = String(doing || "");
  const at = text.indexOf("Quick Add → ");
  if (at < 0) return null;
  const parts = text.slice(at + "Quick Add → ".length).split(" → ").map((bit) => bit.trim()).filter(Boolean);
  if (!parts.length) return null;
  const when = ISSUE_TRY_WHEN[parts[0]] || "";
  const rest = parts.slice(when ? 1 : 0);
  if (rest.length && ISSUE_TRY_WHEN[rest[rest.length - 1]]) rest.pop();
  const sport = rest.find((bit) => /^(NFL|NBA|NHL|MLB|WNBA|PGA)$/.test(bit)) || "";
  const team = rest.find((bit) => bit.includes("|") || bit.includes(" @ ")) || "";
  return { when, sport, team };
}

function issueTryClicks(text) {
  return String(text || "").split(", ").map((bit) => bit.trim()).filter((bit) => bit.length > 2 && !/^(close the tv|parlay of the day|fantasy start \/ sit|the bets|parlay's picks|the games|build a bet|my bets)/i.test(bit));
}

function issueTryHit(label) {
  const want = String(label || "").replace(/\s+/g, " ").trim().toLowerCase();
  if (want.length < 3) return null;
  const nodes = [...document.querySelectorAll("button, a, [role='button'], label")].filter((node) => {
    if (node.closest("#admin-issues, #issue-pop, #issue-ball, #profile-admin, #issue-test")) return false;
    const box = node.getBoundingClientRect();
    if (box.width < 2 || box.height < 2) return false;
    const text = (node.getAttribute("aria-label") || node.textContent || "").replace(/\s+/g, " ").trim().toLowerCase();
    return text === want || (want.length >= 8 && text.startsWith(want.slice(0, 28)));
  });
  return nodes.length === 1 ? nodes[0] : null;
}

function issueTryQuick(path) {
  if (!path || typeof quickAdd === "undefined") return;
  if (path.when) quickAdd.when = path.when;
  quickAdd.sport = path.sport || "";
  quickAdd.team = path.team || "";
  quickAdd.side = "";
  quickAdd.player = "";
  quickAdd.prop = "";
  quickAdd.value = "";
  quickAdd.q = "";
  quickAdd.td = false;
  if (typeof quickAddStay === "function") quickAddStay();
  if (typeof startPaint === "function") startPaint();
  else if (typeof quickAddRefresh === "function") quickAddRefresh();
  const card = document.querySelector("#desk-glass-in .quick-add");
  if (card) card.scrollIntoView({ block: "start" });
}

let issueTestOn = 0;

function issueTryWire(note, hitOne, token) {
  if (hitOne || !/drop|wire/i.test(note || "")) return;
  let tries = 0;
  const wait = setInterval(() => {
    if (token !== issueTestOn) { clearInterval(wait); return; }
    const wire = issueTryHit("Check the wire");
    if (wire) {
      clearInterval(wait);
      wire.scrollIntoView({ block: "center" });
      wire.click();
      return;
    }
    if (++tries > 25) clearInterval(wait);
  }, 200);
}

function issueTryTaps(clicks, note, token) {
  const taps = issueTryClicks(clicks);
  let step = 0;
  let hitOne = false;
  const run = () => {
    if (token !== issueTestOn) return;
    if (step >= taps.length) {
      issueTryWire(note, hitOne, token);
      return;
    }
    const hit = issueTryHit(taps[step]);
    step += 1;
    if (hit) {
      hitOne = true;
      hit.scrollIntoView({ block: "center" });
      hit.click();
    }
    setTimeout(run, 450);
  };
  setTimeout(run, 400);
}

function issueTestSave(row) {
  try {
    sessionStorage.setItem("pod-issue-try", JSON.stringify({ id: (row && row.id) || "", n: (row && row.n) || 0, note: (row && row.note) || "", clicks: (row && row.clicks) || "" }));
  } catch (error) {}
}

function issueTestShow(row) {
  if (!row || !row.id) return;
  let bar = document.getElementById("issue-test");
  if (!bar) {
    bar = document.createElement("div");
    bar.id = "issue-test";
    bar.innerHTML = `<p class="issue-test-note"></p><button type="button" data-issue-still>Still An Issue</button><button type="button" data-issue-fix>Fixed</button><button type="button" data-issue-back>Back to issues</button><p class="issue-test-say"></p>`;
    bar.addEventListener("click", (event) => {
      if (event.target.closest("[data-issue-still]")) issueTestMark("still");
      else if (event.target.closest("[data-issue-fix]")) issueTestMark("fixed");
      else if (event.target.closest("[data-issue-back]")) issueTestReturn();
    });
    issueTestDrag(bar);
    document.body.append(bar);
  }
  bar.dataset.id = row.id;
  const note = bar.querySelector(".issue-test-note");
  if (note) note.textContent = `${row.n ? `#${row.n}. ` : ""}${row.note ? `Testing. ${row.note}` : "Testing this report."}`;
  document.body.classList.add("issue-testing");
}

function issueTestDrag(bar) {
  const note = bar.querySelector(".issue-test-note");
  if (!note) return;
  note.addEventListener("pointerdown", (event) => {
    if (event.button != null && event.button !== 0) return;
    event.preventDefault();
    const box = bar.getBoundingClientRect();
    const dx = event.clientX - box.left;
    const dy = event.clientY - box.top;
    bar.style.right = "auto";
    bar.style.bottom = "auto";
    bar.classList.add("issue-test-drag");
    const place = (ev) => {
      const x = Math.max(8, Math.min(window.innerWidth - bar.offsetWidth - 8, ev.clientX - dx));
      const y = Math.max(8, Math.min(window.innerHeight - bar.offsetHeight - 8, ev.clientY - dy));
      bar.style.left = `${x}px`;
      bar.style.top = `${y}px`;
    };
    place(event);
    const move = (ev) => place(ev);
    const up = () => {
      bar.classList.remove("issue-test-drag");
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  });
}

function issueTestClear() {
  issueTestOn += 1;
  if (typeof fantasyState !== "undefined" && fantasyState) fantasyState.wire = null;
  const bar = document.getElementById("issue-test");
  if (bar) bar.remove();
  document.body.classList.remove("issue-testing");
  try { sessionStorage.removeItem("pod-issue-try"); } catch (error) {}
}

function issueTestOpenIssues() {
  if (location.pathname === "/fantasy") history.replaceState({ page: "home" }, "", "/");
  if (typeof openProfile === "function") openProfile();
  if (typeof showAdminTab === "function") showAdminTab("issues");
  if (typeof loadIssues === "function") loadIssues();
  const list = document.getElementById("admin-issues");
  if (list) setTimeout(() => list.scrollIntoView({ block: "start" }), 480);
}

function issueTestReturn() {
  issueTestClear();
  if (location.pathname === "/live") {
    try { sessionStorage.setItem("pod-issue-home", "issues"); } catch (error) {}
    location.href = "/";
    return;
  }
  issueTestOpenIssues();
}

async function issueTestMark(status) {
  const bar = document.getElementById("issue-test");
  const id = bar && bar.dataset.id;
  const button = bar && bar.querySelector(status === "still" ? "[data-issue-still]" : "[data-issue-fix]");
  const say = bar && bar.querySelector(".issue-test-say");
  if (!id) { issueTestReturn(); return; }
  if (button) button.disabled = true;
  try {
    const res = await fetch("/api/issues", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "status", id, status }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Could not save the status.");
    if (typeof paintIssues === "function") paintIssues(data);
  } catch (error) {
    if (button) button.disabled = false;
    if (say) say.textContent = String((error && error.message) || error);
    return;
  }
  issueTestReturn();
}

function issueTestHome() {
  let flag = "";
  try { flag = sessionStorage.getItem("pod-issue-home") || ""; } catch (error) {}
  if (flag !== "issues" || location.pathname === "/live") return;
  try { sessionStorage.removeItem("pod-issue-home"); } catch (error) {}
  let tries = 0;
  const wait = setInterval(() => {
    if (!document.querySelector('[data-admin-tab="issues"]') && ++tries < 40) return;
    clearInterval(wait);
    issueTestOpenIssues();
  }, 200);
}

function issueTry(row) {
  const page = String((row && row.page) || "/").split("?")[0];
  const doing = (row && row.doing) || "";
  const path = issueTryPath(doing);
  const token = ++issueTestOn;
  issueTestSave(row);
  issueTestShow(row);
  if (page === "/live") {
    location.href = "/live";
    return;
  }
  if (page === "/fantasy" || /fantasy/i.test(doing)) {
    if (typeof goFull === "function") goFull();
    if (typeof paintFantasy === "function") paintFantasy();
    if (location.pathname !== "/fantasy") history.pushState({ page: "fantasy" }, "", "/fantasy");
    issueTryTaps(row.clicks, row.note, token);
    return;
  }
  if (page === "/recommended" || /Parlay's Picks/.test(doing)) {
    if (typeof birdMenu === "function") birdMenu("rec");
    issueTryTaps(row.clicks, row.note, token);
    return;
  }
  if (typeof paintFind === "function") paintFind();
  let applied = false;
  const apply = () => {
    const board = document.querySelector("#desk-glass-in .find-board");
    if (applied || !board || board.querySelector(".bet-load") || !board.querySelector(".quick-add")) return false;
    applied = true;
    issueTryQuick(path);
    issueTryTaps(row.clicks, row.note, token);
    return true;
  };
  if (apply()) return;
  let tries = 0;
  const wait = setInterval(() => {
    if (token !== issueTestOn || apply() || ++tries > 25) clearInterval(wait);
  }, 200);
}

function issueTryBoot() {
  issueTestHome();
  let raw = "";
  try { raw = sessionStorage.getItem("pod-issue-try") || ""; } catch (error) {}
  if (!raw) return;
  let row = {};
  try { row = JSON.parse(raw); } catch (error) { return; }
  if (row.id) issueTestShow(row);
  if (location.pathname !== "/live") return;
  let tries = 0;
  const wait = setInterval(() => {
    const box = document.querySelector(".live-stand-box[data-stand='division']");
    if (!box && ++tries < 25) return;
    clearInterval(wait);
    if (box && /division/i.test(row.note || "") && !box.checked) box.click();
    issueTryTaps(row.clicks, "", issueTestOn);
  }, 200);
}

window.issueTry = issueTry;
issueTryBoot();
