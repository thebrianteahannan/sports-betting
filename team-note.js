/** Points a game for the two teams on a spread, a total, or a moneyline. */

function one(n) {
  if (!Number.isFinite(n)) return "";
  const v = Math.round(n * 10) / 10;
  return String(v).replace(/\.0$/, "");
}

function nick(name) {
  return String(name || "").split(" ").pop();
}

function sideStat(team) {
  const name = nick(team.name);
  const pts = one(team.pts);
  const allow = one(team.allow);
  return {
    say: pts ? `The ${name} average ${pts} a game` : "",
    stats: [
      pts ? { label: `${name} Pts/Game`, value: pts, tag: "Steady" } : null,
      allow ? { label: `${name} Allowed/Game`, value: allow, tag: "Steady" } : null,
    ].filter(Boolean),
  };
}

async function boxesFor(sport, away, home) {
  if (sport === "NFL" || sport === "NHL") return require("./sport-boxes").sportBoxes(sport, away, home);
  if (sport === "NBA") return require("./game-boxes").gameBoxes(away, home);
  return null;
}

async function teamNote(body, board) {
  const match = String((body && body.match) || "");
  const game = ((board && board.games) || []).find((row) => row.match === match);
  const parts = match.split(/\s+@\s+/);
  if (parts.length !== 2) return { line: "" };
  const sport = (game && game.sport) || (body && body.sport) || "";
  let boxes = null;
  try { boxes = await boxesFor(sport, parts[0], parts[1]); } catch (error) { boxes = null; }
  if (!boxes || !boxes.away || !boxes.home) return { line: "" };
  const away = sideStat(boxes.away);
  const home = sideStat(boxes.home);
  const games = Math.min(Number(boxes.away.games) || 0, Number(boxes.home.games) || 0);
  const blob = `${(body && body.market) || ""} ${(body && body.label) || ""}`;
  const total = Number((String(body.label || "").match(/\d+(?:\.\d+)?/) || [])[0]);
  const bits = [away.say, home.say].filter(Boolean);
  let line = bits.length ? `${bits.join(". ")}.` : "";
  if (line && /\btotal\b/i.test(blob) && !/team total/i.test(blob) && Number.isFinite(boxes.away.pts) && Number.isFinite(boxes.home.pts)) {
    const both = one(boxes.away.pts + boxes.home.pts);
    const side = /\bunder\b/i.test(blob) ? "under" : "over";
    line += ` Together that is ${both}${Number.isFinite(total) ? `, and the ${side} is ${one(total)}` : ""}.`;
  }
  return { line, span: games ? `Last ${games} games.` : "", stats: away.stats.concat(home.stats) };
}

module.exports = { teamNote };
