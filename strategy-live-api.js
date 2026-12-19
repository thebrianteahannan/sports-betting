/** Cache tonight's strategy parlays. The Python builders hit FanDuel, so this waits ten minutes between pulls. */

const { spawn } = require("child_process");
const path = require("path");

let cache = { at: 0, cards: [] };
let pending = null;

function strategyLive(games) {
  if (cache.at && Date.now() - cache.at < 10 * 60 * 1000) return Promise.resolve({ cards: cache.cards });
  if (pending) return pending;
  pending = new Promise((resolve) => {
    const child = spawn("python3", ["-m", "nfl_bets.strategy_live"], { cwd: path.join(__dirname) });
    let out = "";
    let err = "";
    let settled = false;
    const finish = (cards) => { if (settled) return; settled = true; pending = null; resolve({ cards }); };
    child.stdout.on("data", (chunk) => { out += chunk; });
    child.stderr.on("data", (chunk) => { err += chunk; });
    child.on("error", (error) => {
      console.error("strategy live:", error && error.message);
      finish(cache.cards);
    });
    child.on("close", () => {
      try {
        const parsed = JSON.parse(out || "{}");
        cache = { at: Date.now(), cards: Array.isArray(parsed.cards) ? parsed.cards : [] };
      } catch (error) {
        if (err) console.error("strategy live:", err.slice(0, 400));
        cache = { at: Date.now(), cards: cache.cards };
      }
      finish(cache.cards);
    });
    try { child.stdin.end(JSON.stringify(Array.isArray(games) ? games : [])); } catch (error) { finish(cache.cards); }
  });
  return pending;
}

module.exports = { strategyLive };
