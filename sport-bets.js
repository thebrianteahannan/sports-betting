/** Recommended NFL and NHL props and parlays: which posted overs each player's recent games clear, and what the other team allows. */

const { goodProps, ticketsFrom, propRecords } = require("./script-bets");
const { iceGroup, footGroup } = require("./sport-boxes");
const { matchupPoints, MATCHUP_STEP } = require("./bet-kind");

const STATS = {
  NFL: [
    [/rushing \+ receiving/i, ["rushYds", "recYds"], "rushing + receiving yards"],
    [/passing yds|passing yards/i, ["passYds"], "passing yards"],
    [/passing tds/i, ["passTd"], "passing touchdowns"],
    [/receiving yds|receiving yards/i, ["recYds"], "receiving yards"],
    [/receptions/i, ["rec"], "receptions"],
    [/rushing yds|rushing yards/i, ["rushYds"], "rushing yards"],
  ],
  NHL: [
    [/shots on goal/i, ["shots"], "shots on goal"],
    [/points/i, ["goals", "ast"], "points"],
    [/assists/i, ["ast"], "assists"],
    [/goals/i, ["goals"], "goals"],
  ],
};
const MIN = { NFL: 4, NHL: 5 };
const WHO = { WR: "wide receivers", TE: "tight ends", RB: "running backs", F: "forwards", D: "defensemen" };

function last(name) { return String(name || "").split(" ").pop(); }
function fold(name) { return String(name || "").toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim(); }
function nice(value, sport) { return sport === "NFL" ? String(Math.round(value)) : (Math.round(value * 10) / 10).toFixed(1).replace(/\.0$/, ""); }

function readProp(sport, row) {
  const market = String(row.market || ""), label = String(row.label || "");
  if (/period|quarter|half|yard reception|under/i.test(`${market} ${label}`)) return null;
  const hit = STATS[sport].find(([test]) => test.test(market)) || STATS[sport].find(([test]) => test.test(label));
  if (!hit) return null;
  const plus = label.match(/(\d+)\+/) || market.match(/(\d+)\+/), over = label.match(/Over (\d+(?:\.\d+)?)/);
  const need = plus ? Number(plus[1]) : over ? Math.floor(Number(over[1])) + 1 : 0;
  if (!need) return null;
  return { need, stat: hit[2], keys: hit[1], word: hit[2], text: plus ? `${need}+ ${hit[2]}` : `Over ${over[1]} ${hit[2]}` };
}

function reasons(sport, foe, base, row) {
  const out = [], hard = [], against = {}, shifts = {}, tail = last(foe.name);
  const put = (key, gap, step, note) => {
    const points = matchupPoints(gap, step);
    if (points) shifts[key] = { points, note };
  };
  const check = (key, have, usual, step, noun, who) => {
    if (!Number.isFinite(have) || !Number.isFinite(usual)) return;
    const gap = have - usual;
    if (gap <= -step) { hard.push(key); against[key] = `The ${tail} hold ${who || "opponents"} to ${nice(have, sport)} ${noun} a game, ${nice(-gap, sport)} under usual.`; }
    else if (gap >= step) out.push({ uses: key, w: gap / step, text: `The ${tail} allow ${nice(have, sport)} ${noun} a game${who ? ` to ${who}` : ""}, ${nice(gap, sport)} more than usual.` });
  };
  if (sport === "NFL") {
    const group = footGroup(row.pos), slot = (foe.slots || {})[group] || {}, mid = (base.slots || {})[group] || {};
    if (WHO[group]) { check("recYds", slot.recYds, mid.recYds, 12, "receiving yards", WHO[group]); check("rec", slot.rec, mid.rec, 1.2, "catches", WHO[group]); }
    check("rushYds", foe.oppRushYds, base.oppRushYds, 15, "rushing yards");
    check("passYds", foe.oppPassYds, base.oppPassYds, 20, "passing yards");
    const pass = foe.oppPassYds - base.oppPassYds;
    put("passYds", pass, MATCHUP_STEP.pass, `${tail}' pass defense`);
    put("passTd", pass, MATCHUP_STEP.pass, `${tail}' pass defense`);
    let rush = foe.oppRushYds - base.oppRushYds;
    if (group === "RB" && slot.n >= 3 && Number.isFinite(slot.rushYds) && Number.isFinite(mid.rushYds) && Math.abs(slot.rushYds - mid.rushYds) >= MATCHUP_STEP.rush) rush = slot.rushYds - mid.rushYds;
    put("rushYds", rush, MATCHUP_STEP.rush, `${tail}' run defense`);
    if (WHO[group] && Number.isFinite(slot.recYds) && Number.isFinite(mid.recYds)) {
      put("recYds", slot.recYds - mid.recYds, group === "WR" ? MATCHUP_STEP.recWr : MATCHUP_STEP.recTe, `${tail}' coverage`);
      put("rec", slot.rec - mid.rec, MATCHUP_STEP.recCatch, `${tail}' coverage`);
    }
  } else {
    const group = iceGroup(row.pos), slot = (foe.slots || {})[group] || {}, mid = (base.slots || {})[group] || {};
    const shotStep = group === "D" ? 1 : 2;
    check("shots", slot.shots, mid.shots, shotStep, "shots on goal", WHO[group]);
    check("goals", foe.allow, base.allow, 0.4, "goals");
    check("ast", foe.allow, base.allow, 0.4, "goals");
    put("shots", slot.shots - mid.shots, shotStep, `${tail}' shot defense`);
    const goals = foe.allow - base.allow;
    put("goals", goals, 0.4, `${tail}' defense`);
    put("ast", goals, 0.4, `${tail}' defense`);
  }
  return { hard, against, shifts, list: out.sort((a, b) => b.w - a.w) };
}

function nflOut(list) {
  return new Set((list || []).filter((row) => row && /out|injured/.test(row.status)).map((row) => fold(row.name)));
}

function nflRole(name, row, team, gone) {
  const pos = String(row.pos || "").toUpperCase();
  const mates = Object.entries(team.players || {}).filter(([who]) => !gone.has(fold(who)));
  if (pos === "QB") {
    const lead = mates.filter(([, one]) => String(one.pos || "").toUpperCase() === "QB").sort((a, b) => (b[1].passAtt || 0) - (a[1].passAtt || 0))[0];
    return lead && lead[0] === name && (row.passAtt || 0) >= 15 ? "solid" : "";
  }
  if (pos === "RB" || pos === "FB") {
    const backs = mates.filter(([, one]) => /^(RB|FB)$/.test(String(one.pos || "").toUpperCase())).sort((a, b) => (b[1].rushAtt || 0) - (a[1].rushAtt || 0));
    const mine = row.rushAtt || 0;
    const lead = backs[0], second = backs[1];
    const split = lead && second && (lead[1].rushAtt || 0) < 12 && (second[1].rushAtt || 0) >= 8;
    if (lead && lead[0] === name && mine >= 12) return "solid";
    if (mine < 8 || (split && lead && lead[0] !== name)) return "thin";
    return "";
  }
  if (pos === "WR" || pos === "TE") {
    const mine = row.tgt || 0;
    if (mine >= 6) return "solid";
    if (mine > 0 && mine < 4) return "thin";
  }
  return "";
}

function nflUsage(name, team, list) {
  const want = fold(name);
  return (list || []).some((row) => {
    if (!row || !/out|injured/.test(row.status) || fold(row.next) !== want || row.ahead) return false;
    const was = (team.players || {})[row.name];
    return !!(was && (was.passAtt >= 15 || was.tgt >= 4 || was.rushAtt >= 8));
  });
}

function nflCushion(prop) {
  const avg = Number(prop.avg), line = Number(prop.reach), odds = Number(prop.odds);
  const stat = String(prop.stat || "");
  const blank = { on: false, room: null, pct: null };
  if (!Number.isFinite(avg) || !Number.isFinite(line) || line <= 0) return blank;
  if (/passing touchdowns/i.test(stat)) return blank;
  const room = avg - line, pct = room / line;
  const floor = /yard/i.test(stat) ? 10 : /reception/i.test(stat) ? 1 : null;
  const on = floor != null && odds <= 120 && odds >= -220 && room >= floor && pct >= 0.15;
  return { on, room: on ? room : null, pct: on ? pct : null };
}

function nflMarks(prop, row, team, gone, list, spot) {
  const stat = String(prop.stat || "");
  const rush = /rush/i.test(stat) && !/receiv/i.test(stat);
  const pass = /pass|receiv/i.test(stat);
  const yards = /yard/i.test(stat);
  const cushion = nflCushion(prop);
  return {
    sport: "NFL",
    role: nflRole(row.name, row, team, gone),
    flow: !!(spot.blowout && ((spot.fav && rush) || (spot.dog && pass && !/rushing \+/i.test(stat)))),
    weather: !!(spot.rough && rush),
    pace: !!(spot.fast && yards),
    usage: nflUsage(row.name, team, list),
    cushionSet: true,
    cushion: cushion.on,
    cushionRoom: cushion.room,
    cushionPct: cushion.pct,
  };
}

function nflSpot(boxes, game, weather) {
  const home = Number(game && game.spread && game.spread.homeLine);
  const blowout = Number.isFinite(home) && Math.abs(home) >= 6.5;
  const favHome = home < 0;
  const sky = String(weather || "");
  const wind = Number((sky.match(/wind (\d+) mph/i) || [])[1]);
  const temp = Number((sky.match(/(-?\d+) degrees/i) || [])[1]);
  const wet = Number((sky.match(/(\d+)% chance/i) || [])[1]);
  const { away, home: host, base } = boxes;
  return {
    blowout,
    fav: blowout ? last((favHome ? host : away).name) : "",
    dog: blowout ? last((favHome ? away : host).name) : "",
    rough: !/indoor|dome/i.test(sky) && (wind >= 15 || (Number.isFinite(temp) && temp <= 32) || wet >= 50),
    fast: !!(away && host && base && away.plays >= base.plays + 3 && host.plays >= base.plays + 3),
  };
}

function sportBets(sport, boxes, outs, props, game, weather) {
  if (!boxes || !STATS[sport] || !Array.isArray(props) || !props.length) return null;
  const { away, home, base } = boxes;
  const spot = sport === "NFL" ? nflSpot(boxes, game, weather) : null;
  const byWho = new Map();
  props.forEach((row) => {
    const prop = readProp(sport, row);
    if (!prop || !row.who) return;
    const key = fold(row.who);
    if (!byWho.has(key)) byWho.set(key, []);
    byWho.get(key).push({ prop, odds: Number(row.odds), label: row.label, market: row.market });
  });
  const picks = [], records = [];
  [[away, home, (outs && outs.away) || []], [home, away, (outs && outs.home) || []]].forEach(([team, foe, gone]) => {
    const outSet = nflOut(gone);
    const side = spot ? { ...spot, fav: spot.fav === last(team.name), dog: spot.dog === last(team.name) } : null;
    Object.entries(team.players || {}).forEach(([name, row]) => {
      if (row.games < MIN[sport] || gone.some((item) => fold(item.name) === fold(name) && /out|doubtful|injured/.test(item.status))) return;
      const rows = byWho.get(fold(name));
      if (!rows) return;
      const read = reasons(sport, foe, base, row);
      records.push(...propRecords(rows, row.log || []));
      const tag = { who: name, team: last(team.name), pos: row.pos || "", ...(sport === "NFL" ? { sport: "NFL" } : {}) };
      const mark = (prop) => (sport === "NFL" ? { ...tag, ...prop, ...nflMarks({ ...prop }, { ...row, name }, team, outSet, gone, side) } : { ...tag, ...prop });
      const strict = goodProps(rows, row.log || [], read, false).map(mark);
      const loose = goodProps(rows, row.log || [], read, true).map(mark);
      if (strict.length || loose.length) picks.push({ team: tag.team, strict, loose });
    });
  });
  const out = ticketsFrom(picks, away, home) || { picks: [] };
  out.records = records;
  return records.length || (out.picks && out.picks.length) ? out : null;
}

module.exports = { sportBets };
