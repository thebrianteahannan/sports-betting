/** Path to the playoffs for one Sleeper team. Records, remaining matchups, and the wins that clinch. */

const SLEEPER = "https://api.sleeper.app/v1";

async function sleeperGet(path) {
  const res = await fetch(`${SLEEPER}${path}`, {
    headers: { Accept: "application/json", "User-Agent": "ParlayOfTheDay/1.0" },
    signal: AbortSignal.timeout(20000),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Sleeper ${res.status}`);
  return res.json();
}

function weekOf(state) {
  const coming = Number(state && (state.leg || state.week));
  const shown = Number(state && state.display_week);
  if (Number.isFinite(coming) && Number.isFinite(shown) && coming === shown + 1) return coming;
  return Number(shown || coming) || null;
}

function pointsOf(bag) {
  const whole = Number(bag && bag.fpts) || 0;
  const dec = Number(bag && bag.fpts_decimal) || 0;
  return whole + (dec > 0 && dec < 1 ? dec : dec / 100);
}

function recordOf(team) {
  return team.ties ? `${team.wins}-${team.losses}-${team.ties}` : `${team.wins}-${team.losses}`;
}

function placeWord(n) {
  const v = Number(n) || 0;
  const tail = v % 100;
  const suf = tail >= 11 && tail <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[v % 10] || "th");
  return `${v}${suf}`;
}

function teamName(user) {
  const named = user && user.metadata && String(user.metadata.team_name || "").trim();
  return named || (user && (user.display_name || user.username)) || "Opponent";
}

function joinList(rows) {
  if (!rows.length) return "";
  if (rows.length === 1) return rows[0];
  if (rows.length === 2) return `${rows[0]} and ${rows[1]}`;
  return `${rows.slice(0, -1).join(", ")}, and ${rows[rows.length - 1]}`;
}

function pairWeek(week, rows) {
  const by = new Map();
  (rows || []).forEach((row) => {
    if (row.matchup_id == null) return;
    const list = by.get(row.matchup_id) || [];
    list.push(row.roster_id);
    by.set(row.matchup_id, list);
  });
  const games = [];
  by.forEach((ids) => {
    if (ids.length >= 2) games.push({ week, a: ids[0], b: ids[1] });
    else if (ids.length === 1) games.push({ week, a: ids[0], bye: true });
  });
  return games;
}

function rankTeams(teams) {
  return teams.slice().sort((a, b) => b.wins - a.wins || b.ties - a.ties || b.pf - a.pf || a.name.localeCompare(b.name));
}

function byeThisRound(bracket, rosterId, round) {
  const rows = Array.isArray(bracket) ? bracket : [];
  const id = Number(rosterId);
  const plays = rows.some((row) => Number(row.r) === round && row.t1 != null && row.t2 != null && (Number(row.t1) === id || Number(row.t2) === id));
  if (plays) return false;
  return rows.some((row) => Number(row.r) > round && (Number(row.t1) === id || Number(row.t2) === id));
}

function byeCount(spots) {
  const n = Number(spots) || 0;
  if (n < 4) return 0;
  let size = 1;
  while (size < n) size *= 2;
  return size - n;
}

function clinchMark(teams, games, me, chances, spots) {
  const left = chances.length;
  let lock = null;
  let soft = null;
  if (!(spots > 0) || left > 12) return { lock, soft, skipped: true };
  for (let k = 0; k <= left; k += 1) {
    const worst = worstCase(teams, games, me, chances, k, spots);
    if (soft == null && worst.ahead.length < spots) soft = k;
    if (lock == null && worst.ahead.length + worst.ties.length < spots) lock = k;
  }
  return { lock, soft };
}

function byeLine(teams, me, chances, play, bye, spots) {
  if (!play || play.skipped || !me) return "";
  const seeds = byeCount(spots);
  const cap = me.wins + chances.length;
  const ahead = teams.filter((team) => team.id !== me.id && team.wins > cap).length;
  if (spots > 0 && ahead >= spots) return "You're out.";
  if (!seeds) return play.lock === 0 ? "No bye in this league. You're in." : "No bye in this league. You still need a win.";
  if (bye.lock === 0) return "Bye is locked. Wait for the playoffs.";
  if (ahead < seeds) return "Still fighting for the bye.";
  if (play.lock === 0) return "You're in. Wait for the playoffs.";
  return "The bye is gone. You still need a win.";
}

function eachSubset(rows, k, on) {
  const picked = [];
  const walk = (at, left) => {
    if (!left) { on(picked); return; }
    for (let i = at; i <= rows.length - left; i += 1) {
      picked.push(rows[i]);
      walk(i + 1, left - 1);
      picked.pop();
    }
  };
  if (k === 0) on([]);
  else walk(0, k);
}

function ceiling(team, games, meId, taken) {
  let wins = team.wins;
  let beat = taken.get(team.id) || 0;
  games.forEach((game) => {
    if (game.bye) return;
    if (game.median) {
      if (game.team === team.id) wins += 1;
      return;
    }
    const opp = game.a === team.id ? game.b : game.b === team.id ? game.a : null;
    if (opp == null) return;
    if (opp === meId && beat > 0) { beat -= 1; return; }
    wins += 1;
  });
  return wins;
}

function worstCase(teams, games, me, mine, k, spots) {
  let worst = null;
  eachSubset(mine, k, (picked) => {
    const taken = new Map();
    picked.forEach((game) => {
      if (game.opp == null) return;
      taken.set(game.opp, (taken.get(game.opp) || 0) + 1);
    });
    const myFinal = me.wins + k;
    const maxes = teams.filter((team) => team.id !== me.id).map((team) => ({ ...team, max: ceiling(team, games, me.id, taken) }));
    const ahead = maxes.filter((team) => team.max > myFinal);
    const ties = maxes.filter((team) => team.max === myFinal);
    const key = ahead.length * 1000 + ties.length;
    if (!worst || key > worst.key) worst = { key, ahead, ties, myFinal };
  });
  return worst || { ahead: [], ties: [], myFinal: me.wins + k };
}

function shortSay(winOut, spots) {
  const ahead = (winOut.ahead || []).slice().sort((a, b) => b.wins - a.wins || b.max - a.max);
  const blocker = ahead[0];
  if (!blocker) return "Win out and the teams outside can still tie you. Points decide it.";
  if (ahead.length >= spots) {
    const need = ahead.length - (spots - 1);
    const canFall = ahead.filter((team) => team.wins <= winOut.myFinal);
    const lead = canFall[0] || blocker;
    const verb = need === 1 ? "has" : "have";
    if (!canFall.length) return `Win out and you finish with ${winOut.myFinal} wins. ${ahead.length} teams are already past that, starting with ${blocker.name} (${recordOf(blocker)}).`;
    return `Win out and you finish with ${winOut.myFinal} wins. ${ahead.length} teams can still finish ahead of that. ${need} of them ${verb} to fall short, starting with ${lead.name} (${recordOf(lead)}).`;
  }
  if (blocker.wins > winOut.myFinal) return `Win out and you finish with ${winOut.myFinal} wins. ${blocker.name} (${recordOf(blocker)}) is already at ${blocker.wins}, so they stay ahead.`;
  const room = blocker.max - blocker.wins;
  const drops = blocker.max - winOut.myFinal;
  if (drops > room) return `Win out and you finish with ${winOut.myFinal} wins. ${blocker.name} (${recordOf(blocker)}) still finishes ahead even if they lose out.`;
  return `Win out and you finish with ${winOut.myFinal} wins. ${blocker.name} (${recordOf(blocker)}) can still reach ${blocker.max}. They have to lose ${drops} of their last ${room} or they finish ahead of that.`;
}

function gameSay(game, names) {
  const opp = names.get(game.opp);
  return `${opp.name} (${recordOf(opp)}) in week ${game.week}`;
}

function buildPath(teams, games, meId, spots, info) {
  const ranked = rankTeams(teams);
  const me = ranked.find((team) => team.id === meId);
  if (!me) return { error: "That team is not on this roster." };
  const place = ranked.findIndex((team) => team.id === meId) + 1;
  const mine = games
    .filter((game) => !game.bye && !game.median && (game.a === meId || game.b === meId))
    .map((game) => ({ week: game.week, opp: game.a === meId ? game.b : game.a }))
    .sort((a, b) => a.week - b.week || a.opp - b.opp);
  const medianSlots = [];
  if (info && info.median) {
    const seen = new Set();
    games.forEach((game) => { if (!game.bye && !game.median) seen.add(game.week); });
    const weeks = info.weeks && info.weeks.length ? info.weeks : [...seen];
    weeks.forEach((week) => {
      teams.forEach((team) => {
        if (team.id !== meId) games.push({ week, median: true, team: team.id });
      });
      medianSlots.push({ week, median: true });
    });
  }
  const chances = mine.concat(medianSlots);
  const names = new Map(teams.map((team) => [team.id, team]));
  const left = chances.length;
  const lines = [];
  const peers = ranked.filter((team) => team.wins === me.wins && team.ties === me.ties);
  const top = ranked.findIndex((team) => team.wins === me.wins && team.ties === me.ties) + 1;
  const where = peers.length > 1 ? `tied for ${placeWord(top)}` : placeWord(place);
  const leftSay = info && info.median
    ? `${mine.length} matchups left, plus a win or a loss against the median each week`
    : `${mine.length} ${mine.length === 1 ? "game" : "games"} left`;
  lines.push(`You are ${recordOf(me)}, ${where} of ${teams.length}. ${spots} make the playoffs. ${leftSay}.`);

  const play = clinchMark(teams, games, me, chances, spots);
  const lock = play.lock;
  const soft = play.soft;
  const seeds = byeCount(spots);
  const say = byeLine(teams, me, chances, play, clinchMark(teams, games, me, chances, seeds), spots);
  if (say) lines.push(say);

  const winOut = left <= 12 ? worstCase(teams, games, me, chances, left, spots) : null;
  if (lock === 0) lines.push(left ? "You are in. Losing the rest still leaves you inside." : "You are in.");
  else if (lock != null && lock === left) lines.push(left === 1 ? "Win your last game and you clinch." : `Win all ${left} and you clinch.`);
  else if (lock != null) lines.push(`Win ${lock} of your last ${left} and you clinch, even if every team you do not play wins out.`);
  else if (soft != null && soft < left) lines.push(`Win ${soft} of your last ${left} and you are in unless a tie on wins goes against you. That tie comes down to points.`);
  else if (soft != null && soft === left) lines.push(left === 1 ? "Win your last game and you are in unless a tie on wins goes against you." : `Win all ${left} and you are in unless a tie on wins goes against you.`);
  else if (winOut) lines.push(shortSay(winOut, spots));

  if (mine.length) lines.push(`You play ${joinList(mine.map((game) => gameSay(game, names)))}.`);

  if (lock != null && lock > 0 && lock < left) {
    const flips = [];
    mine.forEach((game) => {
      const rest = chances.filter((row) => row !== game);
      if (rest.length > 12) return;
      const won = worstCase(teams, games, me, rest, rest.length, spots);
      const safe = won.ahead.length + won.ties.length < spots;
      if (safe) return;
      const opp = names.get(game.opp);
      flips.push(`Beat ${opp.name} in week ${game.week}. Lose that one and you can be caught even if you win the rest.`);
    });
    flips.slice(0, 2).forEach((line) => lines.push(line));
  }

  if ((lock == null || lock > left) && winOut) {
    const blocker = winOut.ahead.slice().sort((a, b) => b.wins - a.wins || b.max - a.max)[0];
    if (blocker) {
      const theirs = games.find((game) => !game.bye && !game.median && game.a !== meId && game.b !== meId && (game.a === blocker.id || game.b === blocker.id));
      const room = blocker.max - blocker.wins;
      const drops = blocker.max - winOut.myFinal;
      if (theirs && drops <= room && blocker.wins <= winOut.myFinal) {
        const oppId = theirs.a === blocker.id ? theirs.b : theirs.a;
        const opp = names.get(oppId);
        const enough = blocker.max - 1 <= winOut.myFinal;
        const bit = enough
          ? `A loss there ${blocker.max - 1 < winOut.myFinal ? "leaves them short of you" : "ties them with you, and points decide it"}.`
          : `They have to lose ${drops} of their last ${room}, and that is one of them.`;
        lines.push(`${blocker.name} plays ${opp.name} (${recordOf(opp)}) in week ${theirs.week}. ${bit}`);
      }
    }
  }

  const summary = lock === 0
    ? `${recordOf(me)}, ${where}. You are in.`
    : lock != null
      ? `${recordOf(me)}, ${where}. Win ${lock} of ${left}.`
      : `${recordOf(me)}, ${where}. Win out is not enough.`;
  const brief = lock === 0
    ? "In."
    : lock != null
      ? (lock === 1 ? "Win 1 to clinch." : `Win ${lock} to clinch.`)
      : left === 0
        ? "Out."
        : soft != null
          ? (soft === 1 ? "Win 1, then points." : `Win ${soft}, then points.`)
          : "Win out is not enough.";
  return {
    summary,
    brief,
    record: recordOf(me),
    place,
    teams: teams.length,
    spots,
    left,
    clinch: lock,
    byeLine: say,
    lines,
  };
}

async function oneLeague(user, leagueId, week) {
  const [league, users, rosters] = await Promise.all([
    sleeperGet(`/league/${encodeURIComponent(leagueId)}`),
    sleeperGet(`/league/${encodeURIComponent(leagueId)}/users`),
    sleeperGet(`/league/${encodeURIComponent(leagueId)}/rosters`),
  ]);
  if (!league) return { error: "That league did not load." };
  const settings = league.settings || {};
  const spots = Number(settings.playoff_teams) || 0;
  const start = Number(settings.playoff_week_start) || 15;
  const mine = (rosters || []).find((row) => String(row.owner_id) === String(user.user_id));
  if (!mine) return { error: "You are not on this league." };
  const byUser = new Map((users || []).map((row) => [String(row.user_id), row]));
  const teams = (rosters || []).map((row) => {
    const bag = row.settings || {};
    return {
      id: row.roster_id,
      name: teamName(byUser.get(String(row.owner_id))),
      wins: Number(bag.wins) || 0,
      losses: Number(bag.losses) || 0,
      ties: Number(bag.ties) || 0,
      pf: pointsOf(bag),
    };
  });
  if (week && week >= start) {
    const me = teams.find((team) => team.id === mine.roster_id);
    const place = rankTeams(teams).findIndex((team) => team.id === mine.roster_id) + 1;
    const bracket = await sleeperGet(`/league/${encodeURIComponent(leagueId)}/winners_bracket`).catch(() => []);
    const field = new Set();
    (Array.isArray(bracket) ? bracket : []).forEach((row) => {
      if (row && row.t1 != null) field.add(Number(row.t1));
      if (row && row.t2 != null) field.add(Number(row.t2));
    });
    const made = field.size ? field.has(Number(mine.roster_id)) : (spots > 0 ? place <= spots : null);
    const finish = `You finished ${recordOf(me)}, ${placeWord(place)} of ${teams.length}.`;
    const cut = spots > 0 ? (spots === 1 ? " 1 team gets in." : ` ${spots} teams get in.`) : "";
    const call = made == null ? "The playoffs are on." : made ? "You made the playoffs." : "You missed the playoffs.";
    const verdict = made == null ? ` The playoffs started in week ${start}.` : made ? " You are in." : " You are out.";
    const brief = made == null ? "" : made ? "In." : "Out.";
    const round = week - start + 1;
    const onBye = byeThisRound(bracket, mine.roster_id, round);
    const byeLine = made === false ? "You missed the playoffs." : onBye ? "You have the bye this week." : "Playoffs are on.";
    return { summary: `${recordOf(me)}. ${call}`, brief, byeLine, place, teams: teams.length, lines: [`${finish}${cut}${verdict}`, byeLine] };
  }
  const weeks = [];
  for (let at = week || start; at < start; at += 1) weeks.push(at);
  const boards = await Promise.all(weeks.map((at) => sleeperGet(`/league/${encodeURIComponent(leagueId)}/matchups/${at}`).catch(() => [])));
  const games = weeks.flatMap((at, i) => pairWeek(at, boards[i]));
  const median = Number(settings.league_average_match) === 1;
  if (!games.length) {
    const me = teams.find((team) => team.id === mine.roster_id);
    const place = rankTeams(teams).findIndex((team) => team.id === me.id) + 1;
    return {
      summary: `${recordOf(me)}. Schedule is still posting.`,
      place,
      teams: teams.length,
      lines: [`You are ${recordOf(me)}. Sleeper has not posted the rest of the schedule, so the clinch number is not in yet.`],
    };
  }
  return buildPath(teams, games, mine.roster_id, spots, { median, weeks });
}

async function playoffPath(body) {
  const state = await sleeperGet("/state/nfl");
  const season = String((body && body.season) || (state && (state.league_season || state.season)) || new Date().getFullYear());
  const week = weekOf(state);
  const name = String((body && (body.user || body.username)) || "").trim().replace(/^@/, "");
  if (!name) throw new Error("Enter a Sleeper username.");
  const user = await sleeperGet(`/user/${encodeURIComponent(name)}`);
  if (!user || !user.user_id) throw new Error("No Sleeper user with that name.");
  const leagueId = String((body && (body.leagueId || body.league)) || "");
  if (!leagueId) throw new Error("Pick a league.");
  const path = await oneLeague(user, leagueId, week);
  return { leagueId, week, path };
}

module.exports = { playoffPath, buildPath };
