/** Props and parlays that follow the NBA game script: who the script likes, which posted over his last 10 clear, and 1 to 4 leg tickets from them. */

const STATS = {
  points: ["pts"], rebounds: ["reb"], assists: ["ast"], threes: ["tpm"], "made threes": ["tpm"],
  "pts + reb": ["pts", "reb"], "pts + ast": ["pts", "ast"], "pts + reb + ast": ["pts", "reb", "ast"], "reb + ast": ["reb", "ast"],
};
const WORDS = { points: "points", rebounds: "rebounds", assists: "assists", threes: "threes", "made threes": "threes", "pts + reb": "points + rebounds", "pts + ast": "points + assists", "pts + reb + ast": "points + rebounds + assists", "reb + ast": "rebounds + assists" };
const { betKind, betTag, betRole, betCushion, betCushionInfo, edgeGap, matchupPoints, matchupUse } = require("./bet-kind");
const KINDS = "Points|Rebounds|Assists|Made Threes|Threes|Pts \\+ Reb \\+ Ast|Pts \\+ Reb|Pts \\+ Ast|Reb \\+ Ast";

function n1(value) { return Number.isFinite(value) ? (Math.round(value * 10) / 10).toFixed(1).replace(/\.0$/, "") : ""; }
function last(name) { return String(name || "").split(" ").pop(); }
function fold(name) { return String(name || "").toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim(); }
function dec(odds) { const o = Number(odds); return o > 0 ? 1 + o / 100 : 1 + 100 / -o; }
function american(value) { return value >= 2 ? Math.round((value - 1) * 100) : -Math.round(100 / (value - 1)); }
function pct(value) { return `${(Math.round(value * 1000) / 10).toFixed(1)}%`; }

function readProp(row) {
  const market = String(row.market || ""), label = String(row.label || "");
  let hit = market.match(new RegExp(`^(\\d+)\\+ (${KINDS})$`, "i"));
  if (hit) { const stat = hit[2].toLowerCase(); return { need: Number(hit[1]), stat, text: `${hit[1]}+ ${WORDS[stat]}` }; }
  hit = market.match(new RegExp(` - (${KINDS})$`, "i"));
  const over = label.match(/ Over (\d+(?:\.\d+)?)/);
  if (hit && over) { const stat = hit[1].toLowerCase(); return { need: Math.floor(Number(over[1])) + 1, stat, text: `Over ${over[1]} ${WORDS[stat]}` }; }
  return null;
}

function reasons(team, foe, base, one, outs, both) {
  const out = [], slot = foe.slots[one.group] || {}, mid = base.slots[one.group] || {}, row = team.players[one.name] || {};
  const label = { G: "guards", F: "forwards", C: "centers" }[one.group] || "starters";
  const loose = foe.oppFta - base.oppFta, hard = [], against = {}, shifts = {};
  const put = (key, gap, step, note) => { const points = matchupPoints(gap, step); if (points) shifts[key] = { points, note }; };
  const defense = `${last(foe.name)}' defense`;
  if (one.starter && slot.n >= 5) [["pts", 1.5, "points"], ["reb", 0.7, "rebounds"], ["ast", 0.5, "assists"]].forEach(([key, step, word]) => {
    const gap = slot[key] - mid[key];
    if (!Number.isFinite(gap)) return;
    put(key, gap, step, defense);
    if (gap <= -step) { hard.push(key); against[key] = `The ${last(foe.name)} hold starting ${label} to ${n1(slot[key])} ${word} a night, ${n1(-gap)} under usual.`; }
    else if (gap >= step) out.push({ uses: key, w: gap / step, text: `The ${last(foe.name)} allow ${n1(slot[key])} ${word} a night to starting ${label}, ${n1(gap)} more than usual.` });
  });
  const threes = foe.oppTpa - base.oppTpa, paint = foe.oppPaint - base.oppPaint;
  put("tpm", threes, 2, `${last(foe.name)}' three-point defense`);
  if (threes <= -2) { hard.push("tpm"); against.tpm = `The ${last(foe.name)} hold opponents to ${n1(foe.oppTpa)} threes a game, ${n1(-threes)} under usual.`; }
  else if (threes >= 2) out.push({ uses: "tpm", w: threes / 1.5, text: `The ${last(foe.name)} let opponents take ${n1(foe.oppTpa)} threes a game, ${n1(threes)} more than usual.` });
  if (paint >= 4 && one.group !== "G") out.push({ uses: "pts", w: paint / 3, text: `The ${last(foe.name)} give up ${n1(foe.oppPaint)} points in the paint, ${n1(paint)} more than usual.` });
  if (row.fta >= 6 && loose >= 1) out.push({ uses: "pts", w: 2 + loose / 2, text: `He gets ${n1(row.fta)} free throws a game and the ${last(foe.name)} allow ${n1(loose)} more than usual. His points have a floor.` });
  const gone = outs.find((item) => item.next === one.name && /out|injured/.test(item.status) && (team.players[item.name] || {}).min >= 20);
  if (gone) out.push({ uses: "", w: 3, text: `${gone.name} is out, and his ${n1(team.players[gone.name].min)} minutes go to ${last(one.name)}.` });
  if (both) out.push({ uses: "", w: 1, text: "Both teams run, so every counting stat gets extra trips." });
  return { hard, against, shifts, list: out.sort((a, b) => b.w - a.w) };
}

function goodProps(rows, log, read, loose, star) {
  const found = [];
  rows.forEach(({ prop, odds, label, market }) => {
    const keys = prop.keys || STATS[prop.stat];
    if (!keys || !Number.isFinite(Number(odds)) || odds < -500 || odds > 250) return;
    const against = keys.map((key) => read.hard.includes(key) && read.against[key]).find(Boolean) || "";
    if (keys.some((key) => read.hard.includes(key)) && !star) return;
    const why = read.list.find((item) => !item.uses || keys.includes(item.uses));
    const sums = log.map((game) => keys.reduce((sum, key) => sum + (Number(game[key]) || 0), 0)), hits = sums.filter((value) => value >= prop.need).length;
    const chance = (hits + 0.5) / (log.length + 1), need = 1 / dec(odds), edge = chance - need;
    if (hits / log.length < (loose ? 0.55 : 0.6) || edge < (loose ? 0 : 0.02)) return;
    const score = edge + 0.25 * chance + (why ? 0.1 + Math.min(why.w, 4) * 0.02 : 0);
    const picked = ((read.shifts && keys.map((key) => read.shifts[key]).filter((item) => item && item.points)) || []).sort((a, b) => Math.abs(b.points) - Math.abs(a.points))[0];
    found.push({ text: prop.text, stat: prop.stat, keys, word: prop.word, reach: prop.need, avg: sums.reduce((a, b) => a + b, 0) / sums.length, odds: Number(odds), label, market, hits, n: log.length, chance, need, edge, score, why: why ? why.text : "", against, matchupShift: picked ? picked.points : 0, matchupNote: picked ? picked.note : "" });
  });
  return found.sort((a, b) => b.score - a.score);
}

function propRecords(rows, log) {
  if (!log.length) return [];
  return rows.map(({ prop, label, market }) => {
    const keys = prop.keys || STATS[prop.stat];
    if (!keys) return null;
    return { label, market, hits: log.filter((game) => keys.reduce((sum, key) => sum + (Number(game[key]) || 0), 0) >= prop.need).length, n: log.length };
  }).filter(Boolean);
}

function sign(odds) { return odds > 0 ? `+${odds}` : String(odds); }

function pullClause(n, pulled, used, gap, shift, note) {
  const stretch = Number(n) === 1 ? "Pull that game toward a longer run" : "Pull that hot stretch toward a longer run";
  const chance = shift
    ? `add 20 games at that rate, to ${pct(pulled)}. The ${note || "matchup"} ${shift < 0 ? `takes ${n1(Math.abs(shift))} points off it` : `adds ${n1(shift)} points`}, and the chance we use is ${pct(used)}`
    : `add 20 games at that rate, and the chance we use is ${pct(used)}`;
  if (gap >= 10) return `${stretch}, ${chance}, still ${n1(gap)} points above the price. That stretch ran too hot to trust.`;
  if (gap >= 3) return `${stretch}, ${chance}, still ${n1(gap)} points above the price.`;
  if (gap > 0.05) return `${stretch}, ${chance}, which sits ${n1(gap)} points above the price.`;
  if (gap < -0.05) return `${stretch}, ${chance}, which comes up ${n1(Math.abs(gap))} points short of the price.`;
  return `${stretch}, ${chance}, which lands on the price.`;
}

function storyCash(odds) {
  const o = Number(odds);
  if (!Number.isFinite(o) || !o) return "";
  const win = o > 0 ? (5 * o) / 100 : (5 * 100) / Math.abs(o);
  const cents = Math.round(win * 100) / 100;
  return `$${Math.abs(cents - Math.round(cents)) < 0.005 ? Math.round(cents) : cents.toFixed(2)}`;
}

function howPick(pick) {
  const rate = pick.hits / pick.n;
  const row = edgeGap(pick.hits, pick.n, pick.need);
  const base = row ? row.pulled : rate;
  const moved = matchupUse(base, pick.matchupShift);
  const used = moved ? moved.used : base;
  const price = row ? row.price : Number(pick.need);
  const gap = Math.round((used - price) * 1000) / 10;
  const needN = Number(pick.need);
  const fairGap = pick.fairEx && pick.fair > 0 && pick.fair < 1 && pick.fairBooks >= 2 && needN > 0 && needN < 1 ? (pick.fair - needN) * 100 : null;
  const fairLeft = fairGap == null ? "" : fairGap > 0.05 ? ` This price is ${n1(fairGap)} points better than those books.` : fairGap < -0.05 ? ` This price is ${n1(Math.abs(fairGap))} points short of those books.` : " This price lands on those books.";
  const fairBit = fairGap == null ? "" : ` The other books, with FanDuel left out and the juice removed, put it at ${pct(pick.fair)} across ${pick.fairBooks} books.${fairLeft}`;
  const pulled = ` ${pullClause(pick.n, base, used, gap, moved && moved.shift, pick.matchupNote)}${fairBit}`;
  const role = pick.sport === "NFL" ? "" : pick.role === "solid"
    ? (pick.starter ? " He starts and his minutes have held, so the opportunity is locked in." : " His minutes have held without a start, so the opportunity looks steady.")
    : pick.role === "thin"
      ? " His minutes are thin, so the opportunity can vanish even if the matchup looks right."
      : "";
  const info = pick.cushionSet ? { on: !!pick.cushion, avg: Number(pick.avg), line: Number(pick.reach), room: Number(pick.avg) - Number(pick.reach), pct: Number(pick.reach) > 0 ? (Number(pick.avg) - Number(pick.reach)) / Number(pick.reach) : 0 } : (typeof betCushionInfo === "function" ? betCushionInfo(pick) : null);
  const cushion = info && info.on
    ? ` His average sits ${n1(info.room)} above the line, so a quiet night can still cash.`
    : pick.cushion
      ? ` His average sits ${n1(pick.avg - pick.reach)} above the line, so a quiet night can still cash.`
      : "";
  const nfl = String(pick.sport || "").toUpperCase() === "NFL";
  const roleLine = pick.role === "thin"
    ? (nfl ? " The touches are easy to take away." : role)
    : pick.role === "solid"
      ? (nfl ? " He has the job and the touches have held." : role)
      : role;
  const prop = String(pick.text || pick.label || `${n1(pick.reach)} ${pick.word || WORDS[pick.stat] || ""}`).replace(/\breceptions\b/ig, "catches").replace(/\s+/g, " ").trim();
  const cash = storyCash(pick.odds);
  const open = `${prop ? `${prop} at ` : ""}${sign(pick.odds)} only has to happen ${pct(pick.need)} of the time${cash ? `, and $5 returns ${cash}` : ""}.`;
  const unit = String(pick.word || WORDS[pick.stat] || "").replace(/\breceptions\b/ig, "catches");
  const record = `He has averaged ${n1(pick.avg)}${unit ? ` ${unit}` : ""} and gotten there in ${pick.hits} of his last ${pick.n}.`;
  return `${open} ${record} ${pulled.trim()}${roleLine}${cushion}${pick.why ? ` The script backs it: ${pick.why}` : ""}${pick.against ? ` The matchup works against it: ${pick.against}` : ""}`;
}

function howTicket(legs, kind, teams) {
  const name = (pick) => last(pick.who), rec = (pick) => `${name(pick)} ${pick.hits} of ${pick.n}`;
  const edged = legs.filter((pick) => pick.why).length;
  const byWhy = new Map();
  legs.filter((pick) => pick.why).forEach((pick) => byWhy.set(pick.why, (byWhy.get(pick.why) || []).concat(name(pick))));
  const and = (list) => (list.length < 3 ? list.join(" and ") : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`);
  const edge = edged ? ` Matchup edges: ${[...byWhy].map(([why, names]) => `${and(names)}: ${why}`).join(" ")}` : "";
  if (legs.length === 1) return `Of the ${legs[0].team} props, ${name(legs[0])}'s record beats its price by the most: ${legs[0].hits} of ${legs[0].n} against the ${pct(legs[0].need)} the price needs.${legs[0].why ? ` The script backs it: ${legs[0].why}` : ""}`;
  if (kind === "both") return `${name(legs[0])} has the most reliable ${legs[0].team} prop and ${name(legs[1])} the most reliable ${legs[1].team} prop${legs.length > 2 ? `, then ${legs.slice(2).map(rec).join(" and ")} add the next best records from either side` : ""}. Every leg's record clears its own break-even.${edge}`;
  return `The ${legs.length} ${teams} props with the best hit records: ${legs.map(rec).join(", ")}. Every leg's record clears its own break-even.${edge}`;
}

function ticket(legs) {
  const price = legs.reduce((sum, leg) => sum * dec(leg.odds), 1);
  return { odds: american(price), wins: Math.round(5 * (price - 1) * 100) / 100, need: pct(1 / price) };
}

function starNames(boxes) {
  const stars = new Set();
  [boxes.away, boxes.home].forEach((team) => {
    const rows = Object.entries(team.players).filter(([, row]) => row.games >= 2), top = Math.max(0, ...rows.map(([, row]) => Number(row.pts) || 0));
    rows.forEach(([name, row]) => { const pts = Number(row.pts) || 0; if (pts >= 18 || (top && pts === top)) stars.add(fold(name)); });
  });
  return stars;
}

function scriptBets(game, boxes, fives, outs, props) {
  // Same quality bar for everyone. "Only star players" is a who-filter, not a looser bar.
  const all = betsFrom(game, boxes, fives, outs, props, true);
  if (!all) return null;
  const stars = starNames(boxes), only = props.filter((row) => stars.has(fold(row.who)));
  all.stars = only.length ? betsFrom(game, boxes, fives, outs, only, true) : null;
  return all;
}

function betsFrom(game, boxes, fives, outs, props, star) {
  if (!boxes || !Array.isArray(props) || !props.length) return null;
  const { away, home, base } = boxes;
  const both = away.pace >= base.pace + 1.5 && home.pace >= base.pace + 1.5;
  const byWho = new Map();
  props.forEach((row) => { const prop = readProp(row); if (!prop || !row.who) return; const key = fold(row.who); if (!byWho.has(key)) byWho.set(key, []); byWho.get(key).push({ prop, odds: Number(row.odds), label: row.label, market: row.market }); });
  const picks = [], records = [];
  [[away, home, fives.away, outs.away], [home, away, fives.home, outs.home]].forEach(([team, foe, five, gone]) => {
    const starters = new Set(five.map((one) => one.name));
    Object.entries(team.players).forEach(([name, row]) => {
      if (row.games < 6 || row.min < 20 || gone.some((item) => item.name === name && /out|doubtful|injured/.test(item.status))) return;
      const rows = byWho.get(fold(name));
      if (!rows) return;
      const one = five.find((item) => item.name === name) || { name, group: /C/.test(row.pos || "") ? "C" : /G/.test(row.pos || "") ? "G" : "F" };
      one.starter = starters.has(name);
      const read = reasons(team, foe, base, one, gone, both);
      records.push(...propRecords(rows, row.log || []));
      const role = betRole({ starter: one.starter, min: row.min });
      const tag = { who: name, team: last(team.name), pos: one.spot || row.pos || "", starter: one.starter, min: row.min, role, sport: "NBA" };
      const withCushion = (prop) => {
        const info = betCushionInfo(prop);
        return { ...tag, ...prop, cushion: info.on, cushionRoom: info.on ? info.room : null, cushionPct: info.on ? info.pct : null };
      };
      const strict = goodProps(rows, row.log || [], read, false, star).map(withCushion);
      const loose = goodProps(rows, row.log || [], read, true, star).map(withCushion);
      if (strict.length || loose.length) picks.push({ team: tag.team, strict, loose });
    });
  });
  const out = ticketsFrom(picks, away, home) || { picks: [] };
  out.records = records;
  return records.length || (out.picks && out.picks.length) ? out : null;
}

function ticketsFrom(picks, away, home) {
  const rank = (a, b) => (b.why ? 1 : 0) - (a.why ? 1 : 0) || b.score - a.score;
  const sure = (rows) => rows.slice().sort((a, b) => b.chance - a.chance);
  const teams = [away, home].map((team) => {
    const mine = picks.filter((pick) => pick.team === last(team.name));
    let rows = mine.filter((pick) => pick.strict.length).map((pick) => pick.strict[0]).sort(rank);
    if (rows.length < 4) rows = rows.concat(mine.filter((pick) => !pick.strict.length).map((pick) => pick.loose[0]).sort(rank));
    if (rows.length < 4) mine.forEach((pick) => { const first = pick.strict[0] || pick.loose[0], more = (pick.strict.length > 1 ? pick.strict : pick.loose).find((prop) => prop.stat !== first.stat && !prop.keys.some((key) => first.keys.includes(key))); if (more && rows.length < 4) rows.push(more); });
    return rows.slice(0, 5);
  });
  const top = teams.flat();
  if (!top.length) return null;
  top.forEach((pick) => {
    const info = betCushionInfo(pick);
    pick.cushion = info.on;
    pick.cushionRoom = info.on ? info.room : null;
    pick.cushionPct = info.on ? info.pct : null;
    Object.assign(pick, betTag(pick));
  });
  // Prefer steady-role props when building tickets so thin minutes sit further down.
  const byRole = (a, b) => (b.role === "solid" ? 1 : 0) - (a.role === "solid" ? 1 : 0) || (a.role === "thin" ? 1 : 0) - (b.role === "thin" ? 1 : 0);
  const ok = (rows) => rows.filter((pick) => pick.tier === "rec").sort(byRole), good = teams.map(ok), pool = good.flat();
  const build = (legs, kind, teamName) => { const price = ticket(legs); return { size: legs.length, legs: legs.map((pick) => top.indexOf(pick)), how: howTicket(legs, kind, teamName), kind: betKind(price.odds), ...price }; };
  const groups = teams.map((all, side) => {
    if (!all.length) return null;
    const rows = good[side], teamName = last([away, home][side].name);
    if (!rows.length) return { name: teamName, parlays: [] };
    const single = rows.slice().sort((a, b) => byRole(a, b) || (b.chance - b.need) - (a.chance - a.need))[0];
    return { name: teamName, parlays: [1, 2, 3, 4].filter((size) => size <= rows.length).map((size) => build(size === 1 ? [single] : sure(rows).slice(0, size), "team", teamName)) };
  }).filter(Boolean);
  if (good[0].length && good[1].length) {
    const lead = [sure(good[0])[0], sure(good[1])[0]], rest = sure(pool).filter((pick) => !lead.includes(pick));
    groups.push({ name: "Both teams", parlays: [2, 3, 4].filter((size) => size <= pool.length).map((size) => build(lead.concat(rest.slice(0, size - 2)), "both")) });
  }
  return {
    picks: top.map(({ chance, score, edge, min, ...rest }) => ({
      ...rest,
      how: howPick(rest),
      need: pct(rest.need),
      avg: Number.isFinite(Number(rest.avg)) ? Number(rest.avg) : undefined,
      reach: Number.isFinite(Number(rest.reach)) ? Number(rest.reach) : undefined,
      cushionRoom: rest.cushion ? rest.cushionRoom : null,
      cushionPct: rest.cushion ? rest.cushionPct : null,
    })),
    groups,
  };
}

module.exports = { scriptBets, readProp, goodProps, ticketsFrom, propRecords };
