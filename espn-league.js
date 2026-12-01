/** Public ESPN league, shaped like a Sleeper roster pack and a playoff path. No cookies. */

const READ = "https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl";
const cache = new Map();

const POS = { 1: "QB", 2: "RB", 3: "WR", 4: "TE", 5: "K", 16: "DEF" };
const SLOT = [
  [0, "QB"],
  [2, "RB"],
  [4, "WR"],
  [6, "TE"],
  [23, "FLEX"],
  [3, "WRRB_FLEX"],
  [5, "REC_FLEX"],
  [7, "SUPER_FLEX"],
  [16, "DEF"],
  [17, "K"],
];
const BENCH = new Set([20, 21, 22]);
const STAT = { 3: "pass_yd", 4: "pass_td", 20: "pass_int", 24: "rush_yd", 25: "rush_td", 42: "rec_yd", 43: "rec_td", 53: "rec" };
const CLUB = {
  1: "ATL", 2: "BUF", 3: "CHI", 4: "CIN", 5: "CLE", 6: "DAL", 7: "DEN", 8: "DET", 9: "GB",
  10: "TEN", 11: "IND", 12: "KC", 13: "LV", 14: "LAR", 15: "MIA", 16: "MIN", 17: "NE", 18: "NO",
  19: "NYG", 20: "NYJ", 21: "PHI", 22: "ARI", 23: "PIT", 24: "LAC", 25: "SF", 26: "SEA", 27: "TB",
  28: "WSH", 29: "CAR", 30: "JAX", 33: "BAL", 34: "HOU",
};

function idOf(value) {
  const id = String(value || "").trim();
  if (!/^\d{1,12}$/.test(id)) throw new Error("Enter an ESPN league id.");
  return id;
}

function seasonOf(value) {
  const year = String(value || new Date().getFullYear());
  return /^\d{4}$/.test(year) ? year : String(new Date().getFullYear());
}

async function pull(leagueId, season, fresh) {
  const key = `${season}:${leagueId}`;
  const hit = cache.get(key);
  if (!fresh && hit && Date.now() - hit.at < 60 * 1000) return hit.data;
  const views = ["mTeam", "mRoster", "mSettings", "mMatchup", "mStandings"].map((view) => `view=${view}`).join("&");
  const bust = fresh ? `&t=${Date.now()}` : "";
  const url = `${READ}/seasons/${season}/segments/0/leagues/${leagueId}?${views}${bust}`;
  const res = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": "ParlayOfTheDay/1.0", ...(fresh ? { "Cache-Control": "no-cache" } : {}) },
    signal: AbortSignal.timeout(20000),
  });
  if (res.status === 401 || res.status === 403) throw new Error("This ESPN league is private.");
  if (res.status === 404) throw new Error("That ESPN league was not found.");
  if (!res.ok) throw new Error(`ESPN ${res.status}`);
  const data = await res.json();
  cache.set(key, { at: Date.now(), data });
  return data;
}

function teamTitle(team) {
  const named = String((team && team.name) || "").trim();
  if (named) return named;
  const location = String((team && team.location) || "").trim();
  const nick = String((team && team.nickname) || "").trim();
  return `${location} ${nick}`.trim() || `Team ${team && team.id}`;
}

function recordOf(team) {
  const bag = (team && team.record && team.record.overall) || {};
  const wins = Number(bag.wins) || 0;
  const losses = Number(bag.losses) || 0;
  const ties = Number(bag.ties) || 0;
  const pf = Number(bag.pointsFor) || 0;
  return { wins, losses, ties, pf, record: ties ? `${wins}-${losses}-${ties}` : `${wins}-${losses}` };
}

function scoringOf(items) {
  const scoring = {};
  (items || []).forEach((item) => {
    const key = STAT[item && item.statId];
    const points = Number(item && item.points);
    if (key && Number.isFinite(points)) scoring[key] = points;
  });
  if (scoring.pass_yd == null) scoring.pass_yd = 0.04;
  if (scoring.rush_yd == null) scoring.rush_yd = 0.1;
  if (scoring.rec_yd == null) scoring.rec_yd = 0.1;
  if (scoring.pass_td == null) scoring.pass_td = 4;
  if (scoring.rush_td == null) scoring.rush_td = 6;
  if (scoring.rec_td == null) scoring.rec_td = 6;
  if (scoring.rec == null) scoring.rec = 0;
  return scoring;
}

function slotsOf(counts) {
  const slots = [];
  SLOT.forEach(([slot, name]) => {
    const n = Number(counts && counts[slot]) || 0;
    for (let i = 0; i < n; i += 1) slots.push(name);
  });
  return slots.length ? slots : ["QB", "RB", "RB", "WR", "WR", "TE", "FLEX", "DEF", "K"];
}

function playerOf(entry) {
  const pool = entry && entry.playerPoolEntry;
  const player = (pool && pool.player) || {};
  const posId = Number(player.defaultPositionId);
  const pos = POS[posId] || "";
  const team = CLUB[Number(player.proTeamId)] || "";
  const name = String(player.fullName || "").trim();
  if (!player.id || !name) return null;
  const id = `e${player.id}`;
  const injury = String(player.injuryStatus || "");
  return {
    id,
    espnId: player.id,
    name: pos === "DEF" && team ? `${team} D/ST` : name,
    pos,
    team,
    status: injury,
    injury,
    fantasy: pos === "DEF" ? ["DEF"] : (pos ? [pos] : []),
    slot: Number(entry.lineupSlotId),
    stats: player.stats || [],
  };
}

function applied(stats, source, week) {
  const rows = (stats || []).filter((row) => row && row.statSourceId === source && row.statSplitTypeId === 1);
  const hit = rows.find((row) => week && row.scoringPeriodId === week) || rows[rows.length - 1];
  const total = Number(hit && hit.appliedTotal);
  return Number.isFinite(total) ? total : null;
}

function sidePoints(side) {
  const live = Number(side && (side.totalPoints ?? side.points));
  const proj = Number(side && (side.totalProjectedPoints ?? side.projectedPoints));
  return {
    pts: Number.isFinite(live) ? live : 0,
    proj: Number.isFinite(proj) ? proj : null,
  };
}

async function load(leagueId, season, opts = {}) {
  const raw = await pull(idOf(leagueId), seasonOf(season || opts.season), !!opts.fresh);
  const settings = raw.settings || {};
  const schedule = raw.schedule || [];
  const playoffWeek = Number(settings.scheduleSettings && settings.scheduleSettings.matchupPeriodCount) + 1 || 15;
  const week = Number(raw.scoringPeriodId) || Number(raw.status && raw.status.currentMatchupPeriod) || null;
  return {
    raw,
    id: String(raw.id || leagueId),
    season: String(raw.seasonId || seasonOf(season)),
    name: String((settings.name) || "ESPN league"),
    week,
    spots: Number(settings.scheduleSettings && settings.scheduleSettings.playoffTeamCount) || 0,
    playoffWeek,
    scoring: scoringOf(settings.scoringSettings && settings.scoringSettings.scoringItems),
    slots: slotsOf(settings.rosterSettings && settings.rosterSettings.lineupSlotCounts),
    teams: (raw.teams || []).map((team) => ({ ...recordOf(team), id: Number(team.id), name: teamTitle(team), roster: team.roster })),
    schedule,
  };
}

function rosterPack(loaded, teamId, week) {
  const mine = (loaded.teams || []).find((team) => String(team.id) === String(teamId));
  if (!mine) throw new Error("Pick a team in that league.");
  const entries = ((mine.roster && mine.roster.entries) || []).map(playerOf).filter(Boolean);
  const bySlot = new Map();
  entries.forEach((row) => {
    const list = bySlot.get(row.slot) || [];
    list.push(row);
    bySlot.set(row.slot, list);
  });
  const starters = [];
  loaded.slots.forEach((name) => {
    const slotId = (SLOT.find((pair) => pair[1] === name) || [])[0];
    const list = bySlot.get(slotId) || [];
    const row = list.shift();
    starters.push(row ? row.id : "0");
  });
  const reserve = entries.filter((row) => row.slot === 21).map((row) => row.id);
  const projections = {};
  entries.forEach((row) => {
    const pts = applied(row.stats, 1, week || loaded.week);
    if (pts != null) projections[row.id] = { pts_ppr: pts };
  });
  const players = entries.map((row) => ({ ...row, taxi: row.slot === 22 }));
  return {
    sport: "NFL",
    season: loaded.season,
    week: week || loaded.week,
    source: "espn",
    league: {
      league_id: loaded.id,
      name: loaded.name,
      season: loaded.season,
      status: "in_season",
      source: "espn",
      teamId: String(mine.id),
      scoring_settings: loaded.scoring,
      slots: loaded.slots,
    },
    owner: { user_id: String(mine.id), display_name: mine.name, team_name: mine.name },
    roster: { roster_id: mine.id, starters, reserve, taxi: [], players, taken: entries.map((row) => row.id) },
    projections,
    note: "Roster is not saved. Pull again anytime.",
  };
}

function teams(loaded) {
  return (loaded.teams || []).map((team) => ({
    id: team.id,
    name: team.name,
    record: team.record,
  }));
}

function gamesOf(loaded) {
  const games = [];
  (loaded.schedule || []).forEach((row) => {
    const week = Number(row.matchupPeriodId);
    const home = row.home && row.home.teamId;
    const away = row.away && row.away.teamId;
    const playoff = row.playoffTierType && row.playoffTierType !== "NONE";
    if (!week) return;
    if (home != null && away != null) games.push({ week, a: Number(home), b: Number(away), playoff, winners: row.playoffTierType === "WINNERS_BRACKET" });
    else if (home != null) games.push({ week, a: Number(home), bye: true, playoff });
    else if (away != null) games.push({ week, a: Number(away), bye: true, playoff });
  });
  return games;
}

function matchup(loaded, teamId) {
  const mine = (loaded.teams || []).find((team) => String(team.id) === String(teamId));
  if (!mine) return { league_id: loaded.id, name: loaded.name, source: "espn", skip: true };
  const week = loaded.week;
  const game = gamesOf(loaded).find((row) => row.week === week && !row.playoff && (row.a === mine.id || row.b === mine.id) && !row.bye);
  const raw = (loaded.schedule || []).find((row) => Number(row.matchupPeriodId) === week && ((row.home && Number(row.home.teamId) === mine.id) || (row.away && Number(row.away.teamId) === mine.id)));
  const home = raw && raw.home && Number(raw.home.teamId) === mine.id;
  const me = sidePoints(home ? raw.home : raw && raw.away);
  const them = sidePoints(home ? raw && raw.away : raw && raw.home);
  const oppId = game ? (game.a === mine.id ? game.b : game.a) : null;
  const opp = oppId != null ? (loaded.teams || []).find((team) => team.id === oppId) : null;
  if (!game || !opp) return { league_id: loaded.id, name: loaded.name, source: "espn", bye: true, record: mine.record };
  return {
    league_id: loaded.id,
    name: loaded.name,
    source: "espn",
    opponent: opp.name,
    pts: me.pts,
    proj: me.proj,
    oppPts: them.pts,
    oppProj: them.proj,
    record: mine.record,
  };
}

function pathFor(loaded, teamId, week) {
  const mine = (loaded.teams || []).find((team) => String(team.id) === String(teamId));
  if (!mine) return { error: "Pick a team in that league." };
  const teams = (loaded.teams || []).map((team) => ({ id: team.id, name: team.name, wins: team.wins, losses: team.losses, ties: team.ties, pf: team.pf }));
  const now = Number(week || loaded.week) || 1;
  const games = gamesOf(loaded);
  if (loaded.playoffWeek && now >= loaded.playoffWeek) {
    const made = games.some((row) => row.winners && (row.a === mine.id || row.b === mine.id));
    const place = teams.slice().sort((a, b) => b.wins - a.wins || b.ties - a.ties || b.pf - a.pf || a.name.localeCompare(b.name)).findIndex((team) => team.id === mine.id) + 1;
    const record = mine.ties ? `${mine.wins}-${mine.losses}-${mine.ties}` : `${mine.wins}-${mine.losses}`;
    return {
      ready: true,
      path: {
        summary: `${record}. ${made ? "You made the playoffs." : "You missed the playoffs."}`,
        brief: made ? "In." : "Out.",
        place,
        teams: teams.length,
        lines: [`You finished ${record}, ${place} of ${teams.length}.${loaded.spots ? ` ${loaded.spots} teams get in.` : ""} ${made ? "You are in." : "You are out."}`],
      },
    };
  }
  const left = games.filter((row) => !row.playoff && !row.bye && row.week >= now && (!loaded.playoffWeek || row.week < loaded.playoffWeek));
  return { ready: false, teams, games: left, meId: mine.id, spots: loaded.spots, weeks: [...new Set(left.map((row) => row.week))] };
}

module.exports = { load, rosterPack, teams, matchup, pathFor };
