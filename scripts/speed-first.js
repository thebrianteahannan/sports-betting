#!/usr/bin/env node
/** First-impression speed: guest APIs + optional signed-in board/choose. */
"use strict";

const fs = require("fs");
const path = require("path");
const { performance } = require("perf_hooks");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.join(__dirname, "speed-first-last.json");

function argVal(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : "";
}

const base = (process.argv[2] || "http://127.0.0.1:3000").replace(/\/$/, "");
const cookie = argVal("--cookie") || process.env.SPEED_COOKIE || "";
const isLocal = /127\.0\.0\.1|localhost/.test(base);

const budgets = {
  homeTtfb: { target: isLocal ? 400 : 800, hard: 2000 },
  me: { target: isLocal ? 300 : 600, hard: 2000 },
  sample: { target: isLocal ? 800 : 1500, hard: 3000 },
  notes: { target: isLocal ? 400 : 800, hard: 2000 },
  slate: { target: isLocal ? 500 : 1000, hard: 2500 },
  record: { target: isLocal ? 400 : 800, hard: 2000 },
  board: { target: isLocal ? 800 : 1500, hard: 4000 },
  choose: { target: isLocal ? 3000 : 8000, hard: 12000 },
  /** Decoded bytes for the blocking gate JS bundle (first impression). */
  gateJs: { target: isLocal ? 450000 : 450000, hard: 900000 },
};

function grade(ms, bud, row) {
  if (row && row.error) return "fail_hard";
  if (row && row.status === 0) return "fail_hard";
  if (ms == null || Number.isNaN(ms)) return "skip";
  if (ms > bud.hard) return "fail_hard";
  if (ms > bud.target) return "fail";
  return "pass";
}

async function timed(label, fn) {
  const t0 = performance.now();
  let status = 0;
  let bytes = 0;
  let error = "";
  let ttfb = null;
  try {
    const res = await fn();
    ttfb = res.ttfb;
    status = res.status;
    bytes = res.bytes;
  } catch (err) {
    error = String((err && err.message) || err);
  }
  const ms = Math.round(performance.now() - t0);
  return { label, ms, ttfb, status, bytes, error };
}

async function fetchOnce(urlPath, opts = {}) {
  const headers = Object.assign({}, opts.headers || {});
  if (cookie) headers.Cookie = cookie.startsWith("pod=") ? cookie : `pod=${cookie}`;
  const t0 = performance.now();
  const res = await fetch(base + urlPath, {
    method: opts.method || "GET",
    headers,
    body: opts.body,
    cache: "no-store",
  });
  const ttfb = Math.round(performance.now() - t0);
  const buf = Buffer.from(await res.arrayBuffer());
  return { status: res.status, bytes: buf.length, ttfb, text: buf.toString("utf8") };
}

function parseAssets(html) {
  const css = [...html.matchAll(/<link[^>]+rel=["']stylesheet["'][^>]*href=["']([^"']+)["']/gi)].map((m) => m[1]);
  const js = [...html.matchAll(/<script[^>]+src=["']([^"']+)["']/gi)].map((m) => m[1]);
  return { css, js };
}

async function sizeAssets(urls) {
  let total = 0;
  let ok = 0;
  const sample = urls.slice(0, 40);
  const items = [];
  await Promise.all(sample.map(async (u) => {
    try {
      const abs = u.startsWith("http") ? u : base + (u.startsWith("/") ? u : `/${u}`);
      const t0 = performance.now();
      const res = await fetch(abs, { cache: "no-store" });
      const buf = Buffer.from(await res.arrayBuffer());
      const ms = Math.round(performance.now() - t0);
      total += buf.length;
      ok += 1;
      items.push({ url: u, bytes: buf.length, ms, status: res.status });
    } catch (error) {
      items.push({ url: u, bytes: 0, ms: null, status: 0, error: String((error && error.message) || error) });
    }
  }));
  return { sampled: sample.length, sized: ok, bytes: total, items };
}

function row(r, budKey) {
  const bud = budKey ? budgets[budKey] : null;
  const ms = budKey === "homeTtfb" ? r.ttfb : r.ms;
  const g = bud ? grade(ms, bud, r) : "—";
  const ttfb = r.ttfb != null ? `${r.ttfb}ms ttfb` : "";
  const err = r.error ? ` ERR ${r.error}` : "";
  return `${String(r.label).padEnd(22)} ${String(r.ms).padStart(5)}ms  ${String(r.status).padStart(3)}  ${String(r.bytes).padStart(8)}b  ${g.padEnd(9)} ${ttfb}${err}`;
}

async function runOnce(pass) {
  const t0 = performance.now();
  let homeBody;
  let homeErr = "";
  try { homeBody = await fetchOnce("/"); } catch (err) { homeErr = String((err && err.message) || err); homeBody = { status: 0, bytes: 0, ttfb: null, text: "" }; }
  const home = { label: "GET /", ms: Math.round(performance.now() - t0), ttfb: homeBody.ttfb, status: homeBody.status, bytes: homeBody.bytes, error: homeErr };
  const parsed = parseAssets(homeBody.text || "");
  const cssSize = await sizeAssets(parsed.css);
  const jsSize = await sizeAssets(parsed.js);

  const guestPaths = [
    ["/api/me", "me"],
    ["/api/notes", "notes"],
    ["/api/sample", "sample"],
    ["/api/slate", "slate"],
    ["/api/record", "record"],
  ];

  const serial = [];
  for (const [p, key] of guestPaths) {
    serial.push(Object.assign(await timed(p, () => fetchOnce(p)), { budget: key }));
  }

  const parallelStart = performance.now();
  const parallel = await Promise.all(guestPaths.map(([p, key]) => timed(p, () => fetchOnce(p)).then((r) => Object.assign(r, { budget: key }))));
  const parallelMs = Math.round(performance.now() - parallelStart);

  let board = null;
  let choose = null;
  if (cookie) {
    board = Object.assign(await timed("/api/board", () => fetchOnce("/api/board")), { budget: "board" });
    choose = Object.assign(await timed("/api/choose lookup", () => fetchOnce("/api/choose", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ list: "lookup", when: "today" }),
    })), { budget: "choose" });
  }

  return {
    pass,
    at: new Date().toISOString(),
    base,
    local: isLocal,
    cookie: Boolean(cookie),
    home: { ms: home.ms, ttfb: homeBody.ttfb, status: homeBody.status, bytes: homeBody.bytes, error: home.error },
    assets: {
      cssCount: parsed.css.length,
      jsCount: parsed.js.length,
      cssSampleBytes: cssSize.bytes,
      jsSampleBytes: jsSize.bytes,
      cssSampled: cssSize.sampled,
      jsSampled: jsSize.sampled,
      cssItems: cssSize.items,
      jsItems: jsSize.items,
    },
    serial,
    parallel,
    parallelMs,
    board,
    choose,
  };
}

function gateJsBytes(run) {
  const items = (run.assets && run.assets.jsItems) || [];
  const gate = items.find((it) => /\/bundle\.js(\?|$)/.test(it.url)) || items[0];
  return gate ? gate.bytes : null;
}

function verdict(run) {
  const checks = [];
  const push = (name, ms, key, rowData) => {
    const g = grade(ms, budgets[key], rowData);
    checks.push({ name, ms, budget: budgets[key], grade: g });
  };
  push("GET / TTFB", run.home.ttfb, "homeTtfb", run.home);
  for (const r of run.serial) push(r.label, r.ms, r.budget, r);
  if (run.board) push(run.board.label, run.board.ms, "board", run.board);
  if (run.choose) push(run.choose.label, run.choose.ms, "choose", run.choose);
  const gateBytes = gateJsBytes(run);
  if (gateBytes != null) push("gate bundle.js bytes", gateBytes, "gateJs");
  const failHard = checks.filter((c) => c.grade === "fail_hard");
  const fail = checks.filter((c) => c.grade === "fail");
  const pass = checks.filter((c) => c.grade === "pass");
  return { checks, failHard, fail, pass, ok: !failHard.length && !fail.length };
}

function printRun(run) {
  console.log(`\n=== ${run.base}  pass ${run.pass}  ${run.at} ===`);
  console.log(row({ label: "GET /", ms: run.home.ms, status: run.home.status, bytes: run.home.bytes, ttfb: run.home.ttfb, error: run.home.error }, "homeTtfb"));
  console.log(`assets                css ${run.assets.cssCount}  js ${run.assets.jsCount}  css ${run.assets.cssSampleBytes}b  js ${run.assets.jsSampleBytes}b`);
  for (const it of (run.assets.jsItems || []).concat(run.assets.cssItems || [])) {
    console.log(`  asset ${it.url}  ${it.bytes}b  ${it.ms}ms  ${it.status}${it.error ? " " + it.error : ""}`);
  }
  console.log("-- serial guest --");
  for (const r of run.serial) console.log(row(r, r.budget));
  console.log(`-- parallel guest (${run.parallelMs}ms wall) --`);
  for (const r of run.parallel) console.log(row(r, r.budget));
  if (run.board) console.log(row(run.board, "board"));
  if (run.choose) console.log(row(run.choose, "choose"));
  const v = verdict(run);
  console.log(`verdict: ${v.ok ? "PASS" : "FAIL"}  pass=${v.pass.length} fail=${v.fail.length} hard=${v.failHard.length}`);
  for (const c of [...v.failHard, ...v.fail]) {
    console.log(`  ${c.grade}  ${c.name}: ${c.ms}ms (target ${c.budget.target}, hard ${c.budget.hard})`);
  }
  return v;
}

async function main() {
  const runs = [];
  for (let i = 1; i <= 2; i += 1) {
    const run = await runOnce(i);
    run.verdict = printRun(run);
    runs.push(run);
  }
  const out = {
    base,
    local: isLocal,
    cookie: Boolean(cookie),
    budgets,
    runs,
  };
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2));
  console.log(`\nwrote ${OUT}`);
  const last = runs[runs.length - 1];
  process.exit(last.verdict.ok ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(2);
});
