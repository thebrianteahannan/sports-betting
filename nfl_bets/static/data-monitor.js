/** Admin Data tab. A short line first. Slide for the rest. A running job counts up on the screen. */

const dataMonitorZoom = new Map();

function dataMonitorKey(job) {
  return `${job.place || ""}|${job.id || ""}`;
}

function dataMonitorSpan(ms) {
  const s = Math.max(1, Math.round(Number(ms) / 1000));
  if (s < 90) return s === 1 ? "1 second" : `${s} seconds`;
  const m = Math.max(1, Math.round(s / 60));
  return m === 1 ? "1 minute" : `${m} minutes`;
}

function dataMonitorClock(at) {
  const n = Number(at);
  if (!Number.isFinite(n) || !n) return "";
  return new Date(n).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" });
}

function dataMonitorShort(job) {
  if (job.running && job.startedAt) {
    const gone = Date.now() - Number(job.startedAt);
    const usual = Number(job.usualMs) || 0;
    const been = `Has been going for ${dataMonitorSpan(gone)}.`;
    if (!usual) return `${been} No usual time yet.`;
    const finish = dataMonitorClock(Number(job.startedAt) + usual);
    return `${been} It usually takes ${dataMonitorSpan(usual)}. It should finish about ${finish}.`;
  }
  return job.status || "Has not reported yet.";
}

function dataMonitorBar(job) {
  const usual = Number(job.usualMs) || 0;
  if (!job.running || !job.startedAt || !usual) return 0;
  return Math.max(4, Math.min(100, Math.round(((Date.now() - Number(job.startedAt)) / usual) * 100)));
}

function dataMonitorApply(card, job, level) {
  const n = Math.max(0, Math.min(2, Math.round(Number(level) || 0)));
  const say = card.querySelector(".data-short");
  const bar = card.querySelector(".data-run-bar");
  const fill = bar && bar.querySelector("i");
  const mid = card.querySelector(".data-mid");
  const more = card.querySelector(".data-more");
  if (say) say.textContent = dataMonitorShort(job);
  say.className = `data-short${job.fresh ? " up" : job.waiting ? "" : " down"}`;
  if (bar) bar.hidden = !dataMonitorBar(job);
  if (fill) fill.style.width = `${dataMonitorBar(job)}%`;
  if (mid) mid.hidden = n < 1;
  if (more) more.hidden = n < 2;
  card.dataset.run = job.running ? "1" : "";
  card.dataset.started = job.running ? String(job.startedAt || "") : "";
  card.dataset.usual = String(job.usualMs || "");
}

function dataMonitorCard(job) {
  const key = dataMonitorKey(job);
  const card = document.createElement("article");
  card.className = "data-job";
  card.dataset.key = key;
  const head = document.createElement("div");
  head.className = "data-head";
  const title = document.createElement("b");
  title.textContent = job.name || "Process";
  const zoom = document.createElement("label");
  zoom.className = "data-zoom";
  const input = document.createElement("input");
  input.type = "range";
  input.min = "0";
  input.max = "2";
  input.step = "1";
  input.value = String(dataMonitorZoom.get(key) || 0);
  input.setAttribute("aria-label", `Show more about ${job.name || "this process"}`);
  zoom.append(input);
  head.append(title, zoom);
  const say = document.createElement("p");
  say.className = "data-short";
  const bar = document.createElement("div");
  bar.className = "data-run-bar";
  bar.hidden = true;
  bar.append(document.createElement("i"));
  const mid = document.createElement("div");
  mid.className = "data-mid";
  mid.hidden = true;
  [job.where, job.interval].filter(Boolean).forEach((line) => {
    const p = document.createElement("p");
    p.textContent = line;
    mid.append(p);
  });
  const more = document.createElement("div");
  more.className = "data-more";
  more.hidden = true;
  [job.process, job.data, job.screens].filter(Boolean).forEach((line) => {
    const p = document.createElement("p");
    p.textContent = line;
    more.append(p);
  });
  card.append(head, say, bar, mid, more);
  const apply = () => {
    const next = Math.max(0, Math.min(2, Math.round(Number(input.value) || 0)));
    dataMonitorZoom.set(key, next);
    dataMonitorApply(card, job, next);
  };
  input.addEventListener("input", apply);
  input.addEventListener("change", apply);
  if (typeof rowSlide === "function") rowSlide(input);
  dataMonitorApply(card, job, dataMonitorZoom.get(key) || 0);
  return card;
}

function dataMonitorTick() {
  document.querySelectorAll("#admin-data .data-job[data-run='1']").forEach((card) => {
    const job = {
      running: true,
      fresh: true,
      startedAt: Number(card.dataset.started) || 0,
      usualMs: Number(card.dataset.usual) || 0,
      status: "",
    };
    const level = dataMonitorZoom.get(card.dataset.key) || 0;
    dataMonitorApply(card, job, level);
  });
}

function paintDataMonitor(data) {
  const say = document.getElementById("admin-data-say");
  const list = document.getElementById("admin-data-list");
  const jobs = (data && data.jobs) || [];
  if (say) say.textContent = "Slide a card to read where it runs and what it writes.";
  if (!list) return;
  const seen = new Set();
  jobs.forEach((job) => {
    const key = dataMonitorKey(job);
    seen.add(key);
    const old = list.querySelector(`[data-key="${CSS.escape(key)}"]`);
    const card = dataMonitorCard(job);
    if (old) old.replaceWith(card);
    else list.append(card);
  });
  [...list.querySelectorAll(".data-job")].forEach((card) => {
    if (!seen.has(card.dataset.key)) card.remove();
  });
}

function pullDataMonitor() {
  return fetch("/api/admin/monitor", { cache: "no-store" }).then((response) => (response.ok ? response.json() : null)).then((data) => { if (data) paintDataMonitor(data); }).catch(() => {});
}

function loadDataMonitor() {
  pullDataMonitor();
  if (document.body.dataset.dataWatch) return;
  document.body.dataset.dataWatch = "1";
  setInterval(dataMonitorTick, 1000);
  setInterval(() => {
    const pane = document.getElementById("admin-data");
    if (!pane || pane.hidden) return;
    pullDataMonitor();
  }, 5000);
}

window.loadDataMonitor = loadDataMonitor;
