/** Team bets that clear their price: tonight's spread, moneyline, and total against each team's recent final scores.
 * A team bet needs at least 8 games and a record 15 points over what the price needs, a stricter bar than player props.
 * Totals restyle each past game for the defense and pace of that night, then score it against tonight's matchup.
 * Moneylines and spreads restyle each past margin the same way, then score it against tonight's opponent.
 * Prior meetings between these two teams join that sample when they are not already in the last 10. */

const { betKind } = require("./bet-kind");

const EDGE = 0.15, MIN = 8;

function need(odds) { const o = Number(odds); return o > 0 ? 100 / (o + 100) : -o / (-o + 100); }
function pct(value) { return `${(Math.round(value * 1000) / 10).toFixed(1)}%`; }
function money(odds) { return odds > 0 ? `+${odds}` : String(odds); }
function wins(odds) { const o = Number(odds); return (5 * (o > 0 ? o / 100 : 100 / -o)).toFixed(2); }
function nick(name) { return String(name || "").split(" ").pop(); }
function n1(value) { return Number.isFinite(value) ? (Math.round(value * 10) / 10).toFixed(1).replace(/\.0$/, "") : ""; }

function sideOf(label, sides) {
  const text = String(label || "").toLowerCase();
  return sides.find((side) => text.startsWith(String(side.name || "").toLowerCase())) || sides.find((side) => text.split(/\s[+-]?\d/)[0].endsWith(nick(side.name).toLowerCase()));
}

function scorePair(row) {
  if (Array.isArray(row)) return { pts: Number(row[0]), allow: Number(row[1]) };
  return { id: row && row.id, foe: row && row.foe, pts: Number(row && row.pts), allow: Number(row && row.allow), pace: Number(row && row.pace), meet: !!(row && row.meet), qb: !!(row && row.qb), home: row && row.home, indoor: row && row.indoor, sky: row && row.sky };
}

function meetPace(box, team, foe, sport) {
  if (sport === "NBA") return Number(box && box.poss);
  if (sport === "NHL") return (Number(team && team.shots) || 0) + (Number(foe && foe.shots) || 0);
  return (Number(team && team.plays) || 0) + (Number(foe && foe.plays) || 0);
}

function meetScore(box, side, sport) {
  const team = ((box && box.teams) || []).find((row) => String(row.id) === String(side.id));
  const foe = ((box && box.teams) || []).find((row) => String(row.id) !== String(side.id));
  if (!team || !foe || !box.id) return null;
  return { id: String(box.id), foe: foe.id, pts: Number(team.pts), allow: Number(foe.pts), pace: meetPace(box, team, foe, sport), meet: true, home: team.homeAway === "home", indoor: box.indoor, sky: box.sky || null };
}

function qbScore(box, qbId, sport) {
  const team = ((box && box.teams) || []).find((row) => (row.people || []).some((one) => String(one.id) === String(qbId) && Number(one.passAtt) > 0));
  const foe = team && ((box && box.teams) || []).find((row) => row !== team);
  if (!team || !foe || !box.id) return null;
  return { id: String(box.id), foe: foe.id, pts: Number(team.pts), allow: Number(foe.pts), pace: meetPace(box, team, foe, sport), qb: true, home: team.homeAway === "home", indoor: box.indoor, sky: box.sky || null };
}

function sideGames(boxes, side, sport) {
  const rows = ((side && side.scores) || []).map(scorePair);
  const seen = new Set(rows.map((row) => String(row.id || "")).filter(Boolean));
  const extra = ((boxes && boxes.meet) || []).map((box) => meetScore(box, side, sport)).filter((row) => row && !seen.has(String(row.id)));
  extra.forEach((row) => seen.add(String(row.id)));
  const qbId = boxes && boxes.qbs && boxes.qbs[side === boxes.away ? "away" : "home"] && (boxes.qb || {})[side === boxes.away ? "away" : "home"];
  const qbRows = ((boxes && boxes.qbMeet) || []).map((box) => qbScore(box, qbId, sport)).filter((row) => row && !seen.has(String(row.id)));
  return rows.concat(extra, qbRows);
}

function meetBit(n, qb) { return `${n ? ", and their meetings" : ""}${qb ? ", and these quarterbacks" : ""}`; }

function passer(team) {
  return ((((team && team.people) || []).filter((one) => Number(one.passAtt) > 0).sort((a, b) => b.passAtt - a.passAtt)[0]) || {}).name || "";
}

function meetQbSay(boxes) {
  const bits = ((boxes && boxes.meet) || []).map((box) => {
    const away = ((box && box.teams) || []).find((team) => String(team.id) === String(boxes.away.id));
    const home = ((box && box.teams) || []).find((team) => String(team.id) === String(boxes.home.id));
    const left = passer(away), right = passer(home);
    if (!left || !right || !away || !home) return "";
    const win = Number(away.pts) > Number(home.pts) ? nick(away.name) : Number(home.pts) > Number(away.pts) ? nick(home.name) : "tie";
    return `${left} vs ${right}, ${win}`;
  }).filter(Boolean);
  return bits.length ? `In these meetings: ${bits.join("; ")}.` : "";
}

function tonightSky(weather) {
  const sky = String(weather || "");
  if (!sky || /indoor|dome/i.test(sky)) return null;
  const temp = Number((sky.match(/(-?\d+) degrees/) || [])[1]);
  const wind = Number((sky.match(/(?:wind|gusts) (\d+) mph/) || [])[1]);
  const wet = Number((sky.match(/(\d+)% chance/) || [])[1]);
  if (!Number.isFinite(temp) && !Number.isFinite(wind) && !Number.isFinite(wet)) return null;
  return { temp, wind, wet: Number.isFinite(wet) && wet >= 40 };
}

function splitSay(games, hit, weather, name, total) {
  const bits = [];
  if (!total) {
    const away = games.filter((game) => game.home === false), home = games.filter((game) => game.home === true);
    if (away.length) bits.push(`On the road ${away.filter(hit).length} of ${away.length}`);
    if (home.length) bits.push(`at home ${home.filter(hit).length} of ${home.length}`);
  }
  const sky = tonightSky(weather);
  if (sky) {
    const outdoor = games.filter((game) => game.indoor === false && game.sky && Number.isFinite(Number(game.sky.temp)));
    const add = (label, rows) => { if (rows.length) bits.push(`in ${label} games ${rows.filter(hit).length} of ${rows.length}`); };
    if (Number.isFinite(sky.temp) && sky.temp <= 32) add("cold", outdoor.filter((game) => game.sky.temp <= 32));
    if (Number.isFinite(sky.temp) && sky.temp >= 85) add("hot", outdoor.filter((game) => game.sky.temp >= 85));
    if (Number.isFinite(sky.wind) && sky.wind >= 15) add("windy", outdoor.filter((game) => game.sky.wind >= 15));
    if (sky.wet) add("wet", outdoor.filter((game) => Number(game.sky.precip) >= 0.02));
    if (!(sky.temp <= 32) && !(sky.temp >= 85) && !(sky.wind >= 15) && !sky.wet) add("mild outdoor", outdoor.filter((game) => game.sky.temp > 32 && game.sky.temp < 85 && !(game.sky.wind >= 15) && !(Number(game.sky.precip) >= 0.02)));
  }
  if (!bits.length) return "";
  const line = bits.map((bit) => bit.replace(/^./, (ch) => ch.toUpperCase())).join(". ");
  return total ? `${line}.` : `${line} for the ${name}.`;
}

function qbVsSay(boxes, extra) {
  const gone = (side) => new Set((((extra && extra.outs && extra.outs[side]) || []).filter((row) => /^(out|doubtful|injured reserve)$/i.test(row.status || "")).map((row) => row.name)));
  const pick = (side) => ((boxes.qbs && boxes.qbs[side]) || []).find((row) => !gone(side).has(row.name)) || ((boxes.qbs && boxes.qbs[side]) || [])[0];
  const away = pick("away"), home = pick("home");
  if (!away || !home) return "";
  const games = (boxes.qbMeet || []).map((box) => {
    const left = ((box.teams || []).find((team) => (team.people || []).some((one) => String(one.id) === String(away.id))) || {});
    const right = ((box.teams || []).find((team) => team !== left && (team.people || []).some((one) => String(one.id) === String(home.id))) || {});
    if (!Number.isFinite(Number(left.pts)) || !Number.isFinite(Number(right.pts))) return null;
    return Number(left.pts) > Number(right.pts) ? 1 : Number(left.pts) < Number(right.pts) ? -1 : 0;
  }).filter((row) => row != null);
  const a = away.name.split(" ").pop(), b = home.name.split(" ").pop();
  if (!games.length) return `${a} and ${b} have not started against each other.`;
  const wins = games.filter((row) => row === 1).length, losses = games.filter((row) => row === -1).length, ties = games.length - wins - losses;
  return `${a} is ${ties ? `${wins}-${losses}-${ties}` : `${wins}-${losses}`} against ${b}.`;
}

function expectedSide(off, def) {
  const a = Number(off && off.pts), b = Number(def && def.allow);
  if (Number.isFinite(a) && Number.isFinite(b)) return (a + b) / 2;
  if (Number.isFinite(a)) return a;
  if (Number.isFinite(b)) return b;
  return null;
}

function expectedTotal(team, foe) {
  const a = expectedSide(team, foe), b = expectedSide(foe, team);
  return Number.isFinite(a) && Number.isFinite(b) ? a + b : null;
}

function expectedMargin(team, foe, pace, mid) {
  const mine = scalePace(expectedSide(team, foe), pace, mid);
  const theirs = scalePace(expectedSide(foe, team), pace, mid);
  return Number.isFinite(mine) && Number.isFinite(theirs) ? mine - theirs : null;
}

function samplePace(boxes, sport) {
  const base = boxes && boxes.base;
  if (sport === "NBA") return Number(base && base.pace);
  if (sport === "NHL") return (Number(base && base.shots) || 0) + (Number(base && base.oppShots) || 0);
  return (Number(base && base.plays) || 0) + (Number(base && base.oppPlays) || 0);
}

function tonightPace(boxes, sport) {
  if (sport === "NBA") {
    const a = Number(boxes.away && boxes.away.pace), b = Number(boxes.home && boxes.home.pace);
    return Number.isFinite(a) && Number.isFinite(b) ? (a + b) / 2 : samplePace(boxes, sport);
  }
  if (sport === "NHL") return (Number(boxes.away && boxes.away.shots) || 0) + (Number(boxes.home && boxes.home.shots) || 0);
  return (Number(boxes.away && boxes.away.plays) || 0) + (Number(boxes.home && boxes.home.plays) || 0);
}

function scalePace(total, pace, mid) {
  if (!(total > 0) || !(pace > 0) || !(mid > 0)) return total;
  return total * (pace / mid);
}

function roughNight(weather) {
  const sky = String(weather || "");
  const wind = Number((sky.match(/wind (\d+) mph/i) || [])[1]);
  const temp = Number((sky.match(/(-?\d+) degrees/i) || [])[1]);
  const wet = Number((sky.match(/(\d+)% chance/i) || [])[1]);
  return !/indoor|dome/i.test(sky) && (wind >= 15 || (Number.isFinite(temp) && temp <= 32) || wet >= 50);
}

function boardRow(board, id) {
  if (!board || id == null || id === "") return null;
  return board.get(String(id)) || null;
}

function restyleTotals(boxes, board, sport, weather) {
  if (!board || !boxes || !boxes.away || !boxes.home) return null;
  const mid = samplePace(boxes, sport);
  let tonight = expectedTotal(boxes.away, boxes.home);
  tonight = scalePace(tonight, tonightPace(boxes, sport), mid);
  if (sport === "NFL" && roughNight(weather) && Number.isFinite(tonight)) tonight -= 3;
  if (!Number.isFinite(tonight)) return null;
  const games = [];
  const seen = new Set(), meetIds = new Set();
  [boxes.away, boxes.home].forEach((side) => {
    const other = side === boxes.away ? boxes.home.id : boxes.away.id;
    (side.scores || []).forEach((raw) => {
      const row = scorePair(raw);
      if (row.id) seen.add(String(row.id));
      const foe = boardRow(board, row.foe);
      if (!foe || !Number.isFinite(row.pts) || !Number.isFinite(row.allow)) return;
      let expected = expectedTotal(side, foe);
      expected = scalePace(expected, row.pace, mid);
      if (!Number.isFinite(expected)) return;
      if (String(row.foe) === String(other) && row.id) meetIds.add(String(row.id));
      games.push({ restyled: tonight + (row.pts + row.allow - expected), raw: row.pts + row.allow, foeAllow: Number(foe.allow), side: nick(side.name), home: row.home, indoor: row.indoor, sky: row.sky });
    });
  });
  (boxes.meet || []).forEach((box) => {
    if (!box || !box.id || seen.has(String(box.id))) return;
    const row = meetScore(box, boxes.away, sport);
    const foe = row && boardRow(board, row.foe);
    if (!row || !foe || !Number.isFinite(row.pts) || !Number.isFinite(row.allow)) return;
    let expected = expectedTotal(boxes.away, foe);
    expected = scalePace(expected, row.pace, mid);
    if (!Number.isFinite(expected)) return;
    seen.add(String(box.id));
    meetIds.add(String(box.id));
    games.push({ restyled: tonight + (row.pts + row.allow - expected), raw: row.pts + row.allow, foeAllow: Number(foe.allow), side: nick(boxes.away.name), home: row.home, indoor: row.indoor, sky: row.sky });
  });
  let qb = 0;
  (boxes.qbMeet || []).forEach((box) => {
    if (!box || !box.id || seen.has(String(box.id))) return;
    const row = qbScore(box, boxes.qb && boxes.qb.away, sport);
    const foeTeam = row && ((box.teams || []).find((team) => String(team.id) === String(row.foe)));
    const sideTeam = row && ((box.teams || []).find((team) => String(team.id) !== String(row.foe)));
    const foe = row && boardRow(board, row.foe);
    if (!row || !foe || !sideTeam || !foeTeam || !Number.isFinite(row.pts) || !Number.isFinite(row.allow)) return;
    let expected = expectedTotal(boxes.away, foe);
    expected = scalePace(expected, row.pace, mid);
    if (!Number.isFinite(expected)) return;
    seen.add(String(box.id));
    qb += 1;
    games.push({ restyled: tonight + (row.pts + row.allow - expected), raw: row.pts + row.allow, foeAllow: Number(foe.allow), side: nick(boxes.away.name), home: row.home, indoor: row.indoor, sky: row.sky });
  });
  return { tonight, games, meet: meetIds.size, qb };
}

function restyleMargins(boxes, board, sport) {
  if (!board || !boxes || !boxes.away || !boxes.home) return null;
  const mid = samplePace(boxes, sport), pace = tonightPace(boxes, sport), pack = {};
  [[boxes.away, boxes.home], [boxes.home, boxes.away]].forEach(([side, foe]) => {
    const tonight = expectedMargin(side, foe, pace, mid);
    if (!Number.isFinite(tonight)) return;
    const games = [];
    const rows = sideGames(boxes, side, sport);
    rows.forEach((row) => {
      const past = boardRow(board, row.foe);
      if (!past || !Number.isFinite(row.pts) || !Number.isFinite(row.allow)) return;
      const expected = expectedMargin(side, past, row.pace, mid);
      if (!Number.isFinite(expected)) return;
      games.push({ restyled: tonight + (row.pts - row.allow - expected), raw: row.pts - row.allow, home: row.home, indoor: row.indoor, sky: row.sky });
    });
    pack[String(side.id)] = { tonight, games, rows, meet: rows.filter((row) => row.meet || String(row.foe) === String(foe.id)).length, qb: rows.filter((row) => row.qb).length };
  });
  return pack;
}

function styleSay(pack, boxes, board, over, rawHits, hits) {
  const awayFoe = boardRow(board, boxes.home.id), homeFoe = boardRow(board, boxes.away.id);
  const note = [];
  [[boxes.away, awayFoe, nick(boxes.home.name)], [boxes.home, homeFoe, nick(boxes.away.name)]].forEach(([side, tonight, foeName]) => {
    const past = (side.scores || []).map((raw) => boardRow(board, scorePair(raw).foe)).filter((row) => row && Number.isFinite(row.allow));
    if (!past.length || !tonight || !Number.isFinite(tonight.allow)) return;
    const avg = past.reduce((sum, row) => sum + row.allow, 0) / past.length;
    if (avg <= tonight.allow - 2) note.push(`The ${nick(side.name)} played defenses that allowed ${n1(tonight.allow - avg)} fewer points than the ${foeName}`);
    else if (avg >= tonight.allow + 2) note.push(`The ${nick(side.name)} played defenses that allowed ${n1(avg - tonight.allow)} more points than the ${foeName}`);
  });
  const moved = hits !== rawHits ? ` After the defenses and pace, the ${over ? "over" : "under"} still hits in ${hits} of those games.` : " After the defenses and pace, the count holds.";
  return `${note.join(". ")}${note.length ? "." : ""}${moved}`.trim();
}

function marginSay(sides, read, board, rawHits, hits) {
  const side = sides.find((row) => row.name === read.who), foe = sides.find((row) => row !== side);
  const tonight = foe && boardRow(board, foe.id);
  const past = ((side && side.scores) || []).map((raw) => boardRow(board, scorePair(raw).foe)).filter((row) => row && Number.isFinite(row.allow));
  const note = [];
  if (past.length && tonight && Number.isFinite(tonight.allow)) {
    const avg = past.reduce((sum, row) => sum + row.allow, 0) / past.length;
    if (avg <= tonight.allow - 2) note.push(`The ${nick(side.name)} played defenses that allowed ${n1(tonight.allow - avg)} fewer points than the ${nick(foe.name)}`);
    else if (avg >= tonight.allow + 2) note.push(`The ${nick(side.name)} played defenses that allowed ${n1(avg - tonight.allow)} more points than the ${nick(foe.name)}`);
  }
  const word = /^spread$/i.test(read.market) ? "cover" : "win";
  const moved = hits !== rawHits ? ` After the defenses and pace, the ${word} still hits in ${hits} of those games.` : " After the defenses and pace, the count holds.";
  return `${note.join(". ")}${note.length ? "." : ""}${moved}`.trim();
}

function readLine(row, sides, style, margins) {
  const market = String(row.market || ""), label = String(row.label || "");
  if (/^total$/i.test(market)) {
    const hit = label.match(/^(Over|Under) (\d+(?:\.\d+)?)$/i);
    if (!hit || !style || !style.games.length) return null;
    const line = Number(hit[2]), over = /over/i.test(hit[1]);
    const rawHits = style.games.filter((game) => (over ? game.raw > line : game.raw < line)).length;
    const hits = style.games.filter((game) => (over ? game.restyled > line : game.restyled < line)).length;
    return { team: "Game total", who: "", text: `${hit[1]} ${line}`, hits, n: style.games.length, rawHits, meet: style.meet || 0, qb: style.qb || 0, say: (h, n) => `The total went ${over ? "over" : "under"} ${line} in ${h} of ${n} games after the defenses and pace${meetBit(style.meet, style.qb)}` };
  }
  if (!/^(spread|moneyline)$/i.test(market)) return null;
  const side = sideOf(label, sides);
  const pack = side && margins && margins[String(side.id)];
  if (!side || !pack || !pack.games.length) return null;
  const games = pack.rows || [];
  const name = nick(side.name);
  if (/moneyline/i.test(market)) {
    const rawHits = games.filter((game) => game.pts > game.allow).length;
    const hits = pack.games.filter((game) => game.restyled > 0).length;
    return { team: name, who: side.name, text: "to win", hits, n: pack.games.length, rawHits, meet: pack.meet || 0, qb: pack.qb || 0, market, say: (h, n) => `The ${name} won ${h} of ${n} after the defenses and pace${meetBit(pack.meet, pack.qb)}` };
  }
  const line = Number((label.slice(String(side.name).length).match(/[+-]?\d+(?:\.\d+)?/) || [])[0]);
  if (!Number.isFinite(line)) return null;
  const sign = line > 0 ? `+${line}` : String(line);
  const rawHits = games.filter((game) => game.pts - game.allow + line > 0).length;
  const hits = pack.games.filter((game) => game.restyled + line > 0).length;
  return { team: name, who: side.name, text: sign, hits, n: pack.games.length, rawHits, meet: pack.meet || 0, qb: pack.qb || 0, market, say: (h, n) => `The ${name} covered ${sign} in ${h} of ${n} after the defenses and pace${meetBit(pack.meet, pack.qb)}` };
}

async function teamBets(boxes, lines, extra) {
  if (!boxes || !boxes.away || !boxes.home || !Array.isArray(lines)) return [];
  const sport = String((extra && extra.sport) || boxes.sport || "");
  let board = null;
  if (sport) {
    try { board = await require("./game-script").leagueTable(sport); } catch (error) { board = null; }
  }
  if (sport === "NFL" && boxes.qbs) {
    const gone = (side) => new Set((((extra && extra.outs && extra.outs[side]) || []).filter((row) => /^(out|doubtful|injured reserve)$/i.test(row.status || "")).map((row) => row.name)));
    const pick = (side) => ((boxes.qbs[side] || []).find((row) => !gone(side).has(row.name)) || (boxes.qbs[side] || [])[0] || {}).id;
    boxes.qb = { away: pick("away"), home: pick("home") };
  }
  const style = restyleTotals(boxes, board, sport, extra && extra.weather);
  const margins = restyleMargins(boxes, board, sport);
  let note = "";
  if (sport === "NFL") {
    let coaches = "";
    try { coaches = await require("./game-read").coachNote("football/nfl", boxes.away, boxes.home); } catch (error) { coaches = ""; }
    note = [meetQbSay(boxes), qbVsSay(boxes, extra), coaches].filter(Boolean).join(" ");
  }
  const sides = [boxes.away, boxes.home], best = new Map();
  lines.slice(0, 60).forEach((row) => {
    const odds = Number(row.odds);
    if (!Number.isFinite(odds) || odds >= 150) return;
    const read = readLine(row, sides, style, margins);
    if (!read || read.n < MIN) return;
    const bar = need(odds), edge = read.hits / read.n - bar;
    if (edge < EDGE) return;
    const market = String(row.market), now = best.get(market);
    if (now && now.edge >= edge) return;
    const over = /^over\b/i.test(read.text);
    const styleBit = /^total$/i.test(market) ? ` ${styleSay(style, boxes, board, over, read.rawHits, read.hits)}` : /^(spread|moneyline)$/i.test(market) ? ` ${marginSay(sides, read, board, read.rawHits, read.hits)}` : "";
    const line = Number((String(read.text || "").match(/-?\d+(?:\.\d+)?/) || [])[0]);
    const hit = /^total$/i.test(market)
      ? (game) => (/^over\b/i.test(read.text) ? game.restyled > line : game.restyled < line)
      : /^spread$/i.test(market)
        ? (game) => game.restyled + line > 0
        : (game) => game.restyled > 0;
    const pack = /^total$/i.test(market) ? (style && style.games) || [] : (((margins && margins[String((sides.find((side) => side.name === read.who) || {}).id)]) || {}).games) || [];
    const split = splitSay(pack, hit, extra && extra.weather, nick(read.who || read.team), /^total$/i.test(market));
    const sideNote = [split, /^(spread|moneyline)$/i.test(market) ? note : ""].filter(Boolean).join(" ");
    const how = `${read.say(read.hits, read.n)} (${Math.round((read.hits / read.n) * 100)}%).${styleBit}${sideNote ? ` ${sideNote}` : ""} At ${money(odds)} the bet needs ${pct(bar)}. $5 wins $${wins(odds)}.`;
    best.set(market, { edge, pick: { label: row.label, market, odds, who: read.who, team: read.team, text: read.text, hits: read.hits, n: read.n, rawHits: read.rawHits, meet: read.meet || 0, qb: read.qb || 0, note: sideNote, need: pct(bar), kind: betKind(odds), basis: "math", tier: "rec", how, sport } });
  });
  return [...best.values()].sort((a, b) => b.edge - a.edge).map((row) => row.pick);
}

module.exports = { teamBets };
