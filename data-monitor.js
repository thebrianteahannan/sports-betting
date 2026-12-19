/** Heartbeats from the checker and from each site process. The admin tab reads them back. */

const JOBS = [
  {
    id: "board",
    checker: true,
    name: "FanDuel board",
    process: "python -m nfl_bets.refresh, from loop.sh",
    interval: "Every 10 minutes, and once when the container starts. A missed pull tries again in 30 seconds.",
    intervalSec: 600,
    data: "Writes the games, the parlay cards, and the strategy tickets. Publishes the board and the archive.",
    screens: "Games, History, and Build a bet.",
  },
  {
    id: "news",
    checker: true,
    name: "News",
    process: "python -m nfl_bets.refresh, then the beat pull",
    interval: "Every 10 minutes. A file younger than 8 minutes is kept and published again. A missed pull tries again in 30 seconds.",
    intervalSec: 600,
    data: "Writes the beat notes for clubs with an open game.",
    screens: "News.",
  },
  {
    id: "live",
    name: "Live scores",
    process: "node server.js, the live timer",
    interval: "Every 20 seconds while live tracking is on.",
    intervalSec: 20,
    data: "Pulls the ESPN scoreboard and box scores for the games in progress.",
    screens: "Live Games.",
  },
  {
    id: "picks",
    name: "Picks",
    process: "node server.js, the warm timer",
    interval: "Every 10 minutes.",
    intervalSec: 600,
    data: "Refreshes the pick list, keeps props for games inside two hours, notes when props first post, seeds and prunes the price log, rebuilds the price clocks, then grades settled picks.",
    screens: "Players, Games, Quick Add, and History.",
  },
  {
    id: "fair",
    name: "Other books",
    process: "node server.js, the fair timer",
    interval: "Every 30 minutes.",
    intervalSec: 1800,
    data: "Writes the fair price from the other books onto the picks.",
    screens: "The story line on a pick.",
  },
  {
    id: "dive",
    name: "Pick dive",
    process: "node server.js, the warm timer",
    interval: "Every 10 minutes, with the picks.",
    intervalSec: 600,
    data: "Gathers the matchup, coach, weather, role, and news facts for every recommended player prop still ahead, and keeps only the findings that change that bet.",
    screens: "The line under a recommended pick.",
  },
  {
    id: "prices",
    name: "Price points",
    process: "node server.js, when a game's props are pulled",
    interval: "When a page asks.",
    intervalSec: 0,
    data: "Stores a price point when the number changes.",
    screens: "The price chart on a pick.",
  },
];

function place() {
  return process.env.MONITOR_PLACE === "mac" ? "mac" : "live";
}

function placeName(name) {
  if (name === "mac-nfl-bets") return "Mac, Docker container nfl-bets, port 8793";
  if (name === "mac") return "Mac, Docker container sportsbetting, port 3000";
  if (name === "live") return "Live site";
  return "The Mac site or the live site";
}

function when(at) {
  const n = Number(at);
  if (!Number.isFinite(n) || !n) return "";
  return `${new Date(n).toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" })} ET`;
}

function isRunning(job, beat) {
  const started = Number(beat && beat.startedAt) || 0;
  const usual = Number(beat && beat.usualMs) || 0;
  const cap = Math.max(usual * 3, job.intervalSec ? job.intervalSec * 2000 : 120000, 120000);
  return !!(beat && beat.run && started && Date.now() - started < cap);
}

function chooseBeat(job, hits) {
  if (!hits.length) return null;
  const running = hits.filter((row) => isRunning(job, row));
  const pool = running.length ? running : hits;
  return pool.slice().sort((a, b) => (Number(b.at) || 0) - (Number(a.at) || 0))[0];
}

function whereOf(job, hits, beat) {
  if (job.checker) return placeName((beat && beat.place) || "mac-nfl-bets");
  const places = [];
  hits.forEach((row) => {
    if (row.place && !places.includes(row.place)) places.push(row.place);
  });
  if (places.length > 1) return places.map(placeName).join(" and ");
  if (beat && beat.place) return placeName(beat.place);
  return placeName("");
}

function join(job, beat) {
  const at = Number(beat && beat.at) || 0;
  const age = at ? Date.now() - at : Infinity;
  const ask = !job.intervalSec;
  const started = Number(beat && beat.startedAt) || 0;
  const usual = Number(beat && beat.usualMs) || 0;
  const running = isRunning(job, beat);
  let fresh = false;
  let waiting = !beat;
  let status = "Has not reported yet.";
  if (running) {
    waiting = false;
    fresh = true;
    status = "In progress.";
  } else if (beat && ask) {
    waiting = false;
    fresh = beat.ok !== false;
    status = beat.ok === false
      ? `When a page asks. ${beat.note || "The last write failed."}`
      : `When a page asks. Last write ${when(at)}.`;
  } else if (beat && beat.ok === false) {
    waiting = false;
    status = beat.note ? `Failed. ${beat.note}` : "The last pass failed.";
  } else if (beat && beat.run && started) {
    waiting = false;
    status = `Started at ${when(started)} and did not finish.`;
  } else if (beat && age > job.intervalSec * 2000) {
    waiting = false;
    status = `Quiet. Last run ${when(at)}.`;
  } else if (beat) {
    fresh = true;
    waiting = false;
    status = `Last run ${when(at)}. On time.${beat.note ? ` ${beat.note}` : ""}`;
  }
  return {
    id: job.id,
    place: (beat && beat.place) || "",
    name: job.name,
    where: beat && beat.place ? placeName(beat.place) : (job.checker ? placeName("mac-nfl-bets") : placeName("")),
    process: job.process,
    interval: job.interval,
    data: job.data,
    screens: job.screens,
    fresh,
    waiting,
    running,
    startedAt: running ? started : 0,
    ranAt: started,
    lastAt: at,
    intervalSec: job.intervalSec || 0,
    usualMs: usual,
    status,
  };
}

async function beats() {
  const { kv } = require("./live-recs");
  const rows = await kv(`?k=like.${encodeURIComponent("bets/monitor/")}*&select=k,v`);
  return (rows || []).map((row) => {
    const value = row && row.v && typeof row.v === "object" ? row.v : {};
    const parts = String((row && row.k) || "").split("/");
    return { ...value, place: value.place || parts[2] || "", id: value.id || parts[3] || "" };
  }).filter((row) => row.id);
}

async function view() {
  let rows = [];
  try { rows = await beats(); } catch (error) { rows = []; }
  const byJob = new Map();
  rows.forEach((row) => {
    const list = byJob.get(row.id) || [];
    list.push(row);
    byJob.set(row.id, list);
  });
  const jobs = [];
  JOBS.forEach((job) => {
    const hits = (byJob.get(job.id) || []).filter((row) => !job.checker || row.place === "mac-nfl-bets");
    const beat = chooseBeat(job, hits);
    const card = join(job, beat);
    card.where = whereOf(job, hits, beat);
    jobs.push(card);
  });
  return { jobs };
}

async function priorOf(id) {
  const here = place();
  const { kv } = require("./live-recs");
  const rows = await kv(`?k=eq.${encodeURIComponent(`bets/monitor/${here}/${id}`)}&select=v`);
  const value = rows && rows[0] && rows[0].v;
  return value && typeof value === "object" ? value : {};
}

async function writeBeat(id, body) {
  const here = place();
  const { kv } = require("./live-recs");
  await kv("", { method: "POST", prefer: "resolution=merge-duplicates,return=minimal", body: { k: `bets/monitor/${here}/${id}`, v: { id, place: here, ...body } } });
}

async function begin(id) {
  try {
    const prior = await priorOf(id);
    const now = Date.now();
    await writeBeat(id, { at: now, ok: true, run: true, startedAt: now, usualMs: Number(prior.usualMs) || 0, note: "" });
  } catch (error) {
    console.error("monitor begin failed:", id, error && error.message);
  }
}

async function mark(id, ok, note) {
  try {
    const prior = await priorOf(id);
    const now = Date.now();
    const started = prior.run && Number(prior.startedAt) ? Number(prior.startedAt) : 0;
    const took = started && now > started ? now - started : 0;
    let usual = Number(prior.usualMs) || 0;
    if (took > 80 && took < 30 * 60000) usual = usual ? Math.round(usual * 0.7 + took * 0.3) : took;
    await writeBeat(id, { at: now, ok: !!ok, run: false, startedAt: started || now, finishedAt: now, tookMs: took, usualMs: usual, note: String(note || "").slice(0, 180) });
  } catch (error) {
    console.error("monitor mark failed:", id, error && error.message);
  }
}

module.exports = { view, mark, begin };
