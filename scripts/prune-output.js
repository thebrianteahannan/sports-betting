#!/usr/bin/env node
/** One-shot prune of local output archives that grow without bound. */
"use strict";

const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const HISTORY = path.join(ROOT, "output", "history");
const HISTORY_KEEP_MS = 60 * 24 * 3600000;

function pruneHistory() {
  let removed = 0;
  let bytes = 0;
  const cutoff = Date.now() - HISTORY_KEEP_MS;
  try {
    for (const name of fs.readdirSync(HISTORY)) {
      if (!name.endsWith(".json")) continue;
      const full = path.join(HISTORY, name);
      let mtime = 0;
      try { mtime = fs.statSync(full).mtimeMs; } catch (error) { continue; }
      if (mtime >= cutoff) continue;
      try {
        bytes += fs.statSync(full).size;
        fs.unlinkSync(full);
        removed += 1;
      } catch (error) {}
    }
  } catch (error) {}
  return { removed, bytes };
}

function main() {
  const archive = require(path.join(ROOT, "price-archive.js")).prune(3);
  const history = pruneHistory();
  console.log(JSON.stringify({ archive, history }, null, 2));
}

main();
