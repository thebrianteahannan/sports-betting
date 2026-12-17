/** Admin Data tab. Polls the heartbeats the processes leave behind. */

function dataMonitorCard(job) {
  const tone = job.fresh ? "up" : job.waiting ? "" : "down";
  const status = `<p class="${tone}">${esc(job.status || "")}</p>`;
  const lines = [job.where, job.process, job.interval, job.data, job.screens].filter(Boolean).map((line) => `<p>${esc(line)}</p>`).join("");
  return `<article class="data-job"><b>${esc(job.name || "Process")}</b>${status}${lines}</article>`;
}

function paintDataMonitor(data) {
  const say = document.getElementById("admin-data-say");
  const list = document.getElementById("admin-data-list");
  const jobs = (data && data.jobs) || [];
  if (say) say.textContent = jobs.length ? "Each card is one process. A green line is on time. A red line is late or failed." : "No processes have reported yet.";
  if (list) list.innerHTML = jobs.map(dataMonitorCard).join("");
}

function pullDataMonitor() {
  return fetch("/api/admin/monitor", { cache: "no-store" }).then((response) => (response.ok ? response.json() : null)).then((data) => { if (data) paintDataMonitor(data); }).catch(() => {});
}

function loadDataMonitor() {
  pullDataMonitor();
  if (document.body.dataset.dataWatch) return;
  document.body.dataset.dataWatch = "1";
  setInterval(() => {
    const pane = document.getElementById("admin-data");
    if (!pane || pane.hidden) return;
    pullDataMonitor();
  }, 15000);
}

window.loadDataMonitor = loadDataMonitor;
