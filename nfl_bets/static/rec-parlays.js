/** Parlays tab: 2 to 5 leg tickets built from the same players the Players tab counts. */

let recParlaySize = 0;
window.recParlayTeams = false;
let recParlayMade = { key: "", rows: [], best: null };
let recParlayBuilt = { key: "", value: null };
let recParlayStrats = [];

function recParlayRank(odds) {
  const n = Number(odds);
  if (!Number.isFinite(n) || !n) return null;
  return n > 0 ? n / 100 : 100 / Math.abs(n);
}

function recParlayChance(odds) {
  const n = Number(odds);
  if (!Number.isFinite(n) || !n) return null;
  return n < 0 ? Math.abs(n) / (Math.abs(n) + 100) : 100 / (n + 100);
}

function recParlayEdge(gap, price, ours) {
  if (typeof metalEdge === "function") return metalEdge(gap, price, ours);
  if (!Number.isFinite(gap) || gap < 0.5) return null;
  return Math.max(1, Math.min(9, Math.round(gap)));
}

function recParlayPlace(score, price, ours) {
  if (!score) return "out";
  if (typeof metalEdgeId === "function") return metalEdgeId(score, price, ours);
  if (score >= 8) return "golden";
  if (score >= 5) return "silver";
  return "bronze";
}

function recParlayWho(pick) {
  const who = String(pick.who || "").trim();
  if (who) return who;
  const cut = String(pick.label || "").split(/\s+(?:\d|Over\b|Under\b|Any)/)[0].trim();
  return cut || "This pick";
}

function recParlayLegs(board) {
  if (typeof startRecPool !== "function") return [];
  const pool = startRecPool(typeof leftGames === "function" ? leftGames() : []);
  return (pool.picks || []).map((pick) => {
    const hits = Number(pick.hits), n = Number(pick.n), book = recParlayChance(pick.odds);
    const floor = typeof recHitFloor === "number" ? recHitFloor : 0;
    const counted = !floor || (typeof recStyleBand === "function" && recStyleBand(pick) >= floor);
    if (!counted || !(n >= 5) || !Number.isFinite(hits) || book == null) return null;
    const pull = typeof edgePull === "function" ? edgePull(hits, n) : null;
    const rate = pull ? pull.pulled : hits / n;
    const gap = (rate - book) * 100;
    return { pick, rate, book, gap, who: recParlayWho(pick) };
  }).filter(Boolean).sort((a, b) => b.gap - a.gap);
}

function recParlayPools(legs) {
  const byLeague = new Map();
  const byGame = new Map();
  legs.forEach((leg) => {
    const sport = typeof homePickSport === "function" ? homePickSport(leg.pick) : "";
    const match = String(leg.pick.match || "");
    if (!byLeague.has(sport)) byLeague.set(sport, []);
    byLeague.get(sport).push(leg);
    if (!byGame.has(match)) byGame.set(match, []);
    byGame.get(match).push(leg);
  });
  const pools = [];
  byGame.forEach((group) => { if (group.length >= 2) pools.push(group); });
  byLeague.forEach((group) => { if (group.length >= 2) pools.push(group); });
  return pools;
}

function recParlayPrice(legs) {
  const dec = legs.reduce((p, leg) => {
    const rank = recParlayRank(leg.pick.odds);
    return rank == null ? NaN : p * (1 + rank);
  }, 1);
  if (!Number.isFinite(dec) || dec <= 1) return null;
  return dec >= 2 ? Math.round((dec - 1) * 100) : Math.round(-100 / (dec - 1));
}

function recParlayScore(legs) {
  const price = recParlayPrice(legs);
  const need = recParlayChance(price);
  if (need == null) return null;
  const ours = legs.reduce((p, leg) => p * leg.rate, 1);
  const gap = Math.round((ours - need) * 1000) / 10;
  const score = recParlayEdge(gap, price, ours);
  if (!score) return { price, need, ours, gap, score: null, place: "out", legs };
  return { price, need, ours, gap, score, place: recParlayPlace(score, price, ours), legs };
}

function recParlaySame(legs) {
  const seen = new Set();
  for (let i = 0; i < legs.length; i += 1) {
    const id = `${legs[i].who}|${legs[i].pick.market || ""}`;
    if (seen.has(id)) return true;
    seen.add(id);
  }
  return false;
}

function recParlayClear(row) {
  if (typeof corrCheck !== "function") return true;
  const hit = corrCheck(row.legs.map((leg) => leg.pick));
  return !(hit && (hit.rate === "conflict" || hit.rate === "low"));
}

function recParlayWalk(pool, n) {
  const keep = n === 2 ? 24 : 8;
  const out = [];
  const chosen = [];
  const worst = () => out.reduce((low, row) => Math.min(low, row.gap), Infinity);
  const walk = (start) => {
    if (chosen.length === n) {
      if (recParlaySame(chosen)) return;
      const row = recParlayScore(chosen);
      if (!row || !Number.isFinite(row.gap)) return;
      if (out.length >= keep && row.gap <= worst()) return;
      row.legs = chosen.slice();
      if (out.length < keep) out.push(row);
      else {
        let low = 0;
        for (let i = 1; i < out.length; i += 1) if (out[i].gap < out[low].gap) low = i;
        out[low] = row;
      }
      return;
    }
    for (let i = start; i < pool.length; i += 1) {
      chosen.push(pool[i]);
      walk(i + 1);
      chosen.pop();
    }
  };
  walk(0);
  const rows = out.filter(recParlayClear).sort((a, b) => b.gap - a.gap);
  return { rows, best: rows[0] || null };
}

function recParlayGames() {
  const games = typeof leftGames === "function" ? leftGames() : [];
  const league = typeof homeLeagueOn === "function" ? homeLeagueOn(games) : "";
  return new Set(games.filter((game) => (!league || game.sport === league) && (typeof startGameOk !== "function" || startGameOk(game.match))).map((game) => game.match).filter(Boolean));
}

function recParlayRecorded(bet) {
  const label = String((bet && bet.label) || "");
  if (/\b(quarter|qtr|half|period|inning)\b/i.test(label)) return false;
  const n = Number(bet && bet.games);
  const hits = Number(bet && bet.hits);
  return n >= 5 && Number.isFinite(hits);
}

function recParlayStackRow(name, stack, tier) {
  const bets = stack.bets || [];
  if (bets.length < 2 || bets.length > 5) return null;
  const no = typeof STACKS === "undefined" ? 0 : STACKS.findIndex((row) => row[0] === name) + 1;
  const legs = bets.map((bet) => {
    const n = Number(bet.games);
    const hits = Number(bet.hits);
    const book = recParlayChance(bet.odds);
    const recorded = recParlayRecorded(bet);
    return {
      who: recParlayWho({ label: bet.label }),
      rate: recorded ? hits / n : (book == null ? 0 : book),
      pick: { label: bet.label, odds: bet.odds, market: bet.market || "", match: bet.game || stack.game || "", hits: recorded ? hits : null, n: recorded ? n : null, text: bet.label },
    };
  });
  const linked = name === "Correlated stack";
  const scored = tier === "pick" ? recParlayScore(legs) : null;
  if (tier === "pick" && !linked && !(scored && scored.score)) return null;
  const price = recParlayPrice(legs);
  const row = scored && scored.score ? scored : { price, need: recParlayChance(price), ours: null, gap: 0, score: null, place: "known", legs };
  row.strategy = name;
  row.no = no;
  row.read = stack.read || stack.link || "";
  row.known = tier === "edge" || linked;
  if (linked && !row.score) row.place = "known";
  if (row.known) row.place = "known";
  return row;
}

function recParlayIsParlay(name) {
  const row = typeof STACKS === "undefined" ? null : STACKS.find((item) => item[0] === name);
  const tickets = row && row[2];
  if (!tickets || !tickets.length) return true;
  return tickets.some((ticket) => /parlay/i.test(ticket[0] || ""));
}

function recParlayStrategies(data) {
  const found = (data && data.found) || {};
  const rows = [];
  Object.entries(found).forEach(([name, stacks]) => {
    if (!recParlayIsParlay(name)) return;
    const grade = typeof STACK_GRADE === "undefined" ? null : STACK_GRADE[name];
    const tier = grade ? grade[0] : "";
    if (tier !== "edge" && tier !== "pick") return;
    const live = (stacks || []).filter((stack) => {
      const names = [stack.game, ...(stack.bets || []).map((bet) => bet.game)].filter(Boolean);
      if (typeof startFavOnly !== "undefined" && startFavOnly && typeof startFavGame === "function" && names.length && !names.some(startFavGame)) return false;
      return names.length && names.every((match) => recParlayLegOn({ pick: { match, kickoff: stack.kickoff || "" } }));
    });
    const fits = tier === "edge" || name === "Correlated stack" ? live : live.filter((stack) => stack.beats);
    fits.slice(0, 8).map((stack) => recParlayStackRow(name, stack, tier)).filter(Boolean).forEach((row) => rows.push(row));
  });
  return rows;
}

function recParlayStamp(rows) {
  rows.sort((a, b) => (Number(b.gap) || 0) - (Number(a.gap) || 0) || (b.known === a.known ? 0 : b.known ? -1 : 1) || a.legs.length - b.legs.length);
  const spots = ["golden", "silver", "bronze"];
  let ticket = 0;
  rows.forEach((row) => {
    if (row.known) row.place = "known";
    else if (!row.strategy && row.score) row.place = "ticket";
    else row.place = "close";
  });
  rows.forEach((row) => {
    if (row.place !== "ticket") return;
    row.place = spots[ticket++] || "close";
  });
  const known = rows.filter((row) => row.known && row.place === "known");
  const rest = rows.filter((row) => !known.includes(row));
  const tickets = rest.filter((row) => row.place === "golden" || row.place === "silver" || row.place === "bronze");
  const others = rest.filter((row) => !tickets.includes(row));
  return [...tickets, ...known, ...others];
}

function recParlayJoin(rows) {
  const keyOf = (row) => row.legs.map((leg) => String(leg.pick.label || "").toLowerCase()).sort().join("~");
  const merged = rows.slice();
  const have = new Map(merged.map((row) => [keyOf(row), row]));
  recParlayStrats.forEach((row) => {
    const prior = have.get(keyOf(row));
    if (prior) {
      prior.strategy = row.strategy;
      prior.no = row.no;
      prior.read = row.read;
      prior.known = row.known || prior.known;
      return;
    }
    have.set(keyOf(row), row);
    merged.push(row);
  });
  return recParlayStamp(merged);
}

function recParlayRanked(board) {
  const all = recParlayLegs(board);
  const floor = typeof recHitFloor === "number" ? recHitFloor : 0;
  const key = `${floor}|` + all.map((leg) => `${leg.pick.label}|${leg.pick.odds}|${leg.pick.hits}|${leg.pick.match}`).join("~");
  if (recParlayMade.key !== key || !recParlayMade.pool) {
    let raw = [];
    let best = null;
    const seen = new Set();
    recParlayPools(all).forEach((pool) => {
      [2, 3, 4, 5].forEach((n) => {
        const cap = n === 2 ? 12 : n === 3 ? 9 : n === 4 ? 8 : 7;
        const use = pool.length > cap ? pool.slice(0, cap) : pool;
        if (use.length < n) return;
        const found = recParlayWalk(use, n);
        found.rows.slice(0, n === 2 ? 80 : 12).forEach((row) => {
          const id = row.legs.map((leg) => String(leg.pick.label || "").toLowerCase()).sort().join("~");
          if (seen.has(id)) return;
          seen.add(id);
          raw.push(row);
        });
        if (found.best && (!best || found.best.gap > best.gap)) best = found.best;
      });
    });
    raw.sort((a, b) => (Number(b.gap) || 0) - (Number(a.gap) || 0));
    raw = raw.slice(0, 3);
    recParlayMade = { key, raw, best: raw[0] || best, pool: all };
  }
  return recParlayMade;
}

function recParlayTeamLeg(leg) {
  const pick = (leg && leg.pick) || {};
  const label = String(pick.label || pick.text || "");
  if (typeof stackLegKind === "function" && stackLegKind(label, pick.match || "") === "team") return true;
  return /\b(alt(?:ernate)?\s+total|team total|total pts|total points|moneyline|spread)\b/i.test(label);
}

function recParlayTeamRow(row) {
  const legs = (row && row.legs) || [];
  return legs.length > 0 && legs.every(recParlayTeamLeg);
}

function recParlayKick(pick) {
  const kick = Date.parse(pick && pick.kickoff || "");
  if (Number.isFinite(kick)) return kick;
  const match = String((pick && pick.match) || "");
  const lists = [typeof homeGamesList !== "undefined" ? homeGamesList : [], typeof startWeekGames !== "undefined" ? startWeekGames : [], (window.state && state.board && state.board.games) || []];
  const game = lists.flat().find((row) => row && row.match === match);
  return game ? Date.parse(game.kickoff || "") : NaN;
}

function recParlayLegOn(leg) {
  const pick = (leg && leg.pick) || {};
  const match = String(pick.match || "");
  if (!match) return false;
  const games = recParlayGames();
  if (games.has(match)) return true;
  const kick = recParlayKick(pick);
  if (!Number.isFinite(kick) || typeof whenBucket !== "function") return false;
  if (whenBucket(kick, match) !== (typeof startSpan === "string" ? startSpan : "next")) return false;
  const league = typeof homeLeague === "string" ? homeLeague : "";
  if (league && typeof homePickSport === "function") {
    const sport = homePickSport(pick);
    if (sport && sport !== league) return false;
  }
  return true;
}

function recParlayFit(row) {
  if (recParlaySize && (row.legs || []).length !== recParlaySize) return false;
  if (!window.recParlayTeams && recParlayTeamRow(row)) return false;
  return true;
}

function recParlayMatePool(sport) {
  const now = Date.now();
  return ((typeof homeRecs !== "undefined" && homeRecs && homeRecs.picks) || []).map((pick) => {
    const hits = Number(pick.hits), n = Number(pick.n), book = recParlayChance(pick.odds);
    const kick = Date.parse(pick.kickoff || "");
    const pickSport = typeof homePickSport === "function" ? homePickSport(pick) : (pick.sport || "");
    if (typeof homeSidePick === "function" && homeSidePick(pick)) return null;
    if (!(n >= 5) || !Number.isFinite(hits) || book == null || (Number.isFinite(kick) && kick <= now)) return null;
    if (sport && pickSport && pickSport !== sport) return null;
    const pull = typeof edgePull === "function" ? edgePull(hits, n) : null;
    const rate = pull ? pull.pulled : hits / n;
    const gap = (rate - book) * 100;
    if (!(gap > 0)) return null;
    return { pick, rate, book, gap, who: recParlayWho(pick) };
  }).filter(Boolean).sort((a, b) => b.gap - a.gap);
}

function recParlayDressLinked(rows, pool) {
  const taken = new Set();
  const words = ["zero", "one", "two", "three", "four", "five"];
  const word = (n) => words[n] || String(n);
  const last = (name) => String(name || "").split(" ").filter((bit) => bit && !/^(jr|sr|ii|iii|iv|v)$/i.test(bit)).pop() || name;
  rows.forEach((row) => {
    if (row.strategy !== "Correlated stack") return;
    if (!row.pair) row.pair = (row.legs || []).slice(0, 2);
    if (row.pair.length < 2) return;
    const games = new Set(row.pair.map((leg) => String(leg.pick.match || "")));
    const whos = new Set(row.pair.map((leg) => String(leg.who || "").toLowerCase()));
    const sport = (row.pair[0].pick && row.pair[0].pick.sport) || (typeof homePickSport === "function" ? homePickSport(row.pair[0].pick) : "");
    const onSpan = (pool || []).filter((leg) => leg.gap > 0 && recParlayLegOn(leg));
    const open = (onSpan.length ? onSpan : recParlayMatePool(sport)).filter((leg) => {
      const who = String(leg.who || "").toLowerCase();
      const match = String(leg.pick.match || "");
      return who && match && !whos.has(who) && !games.has(match);
    });
    const fresh = open.filter((leg) => !taken.has(String(leg.who || "").toLowerCase()));
    const extras = [];
    (fresh.length ? fresh : open).forEach((leg) => {
      if (extras.length >= 2) return;
      if (!recParlayClear({ legs: row.pair.concat(extras, [leg]) })) return;
      extras.push(leg);
    });
    if (!extras.length) return;
    extras.forEach((leg) => taken.add(String(leg.who || "").toLowerCase()));
    row.legs = row.pair.concat(extras);
    row.price = recParlayPrice(row.legs);
    row.need = recParlayChance(row.price);
    const pair = row.pair.map((leg) => last(leg.who)).join(" and ");
    const more = extras.length === 1 ? "One more" : "Two more";
    row.read = `${pair} are one leg. ${more}, and this pays like a ${word(row.legs.length)}-leg.`;
  });
  return rows;
}

function recParlayCashOn(legs) {
  const league = typeof homeLeague === "string" ? homeLeague : "";
  return (legs || []).some((pick) => {
    if (typeof startPickSpanOk === "function" && !startPickSpanOk(pick)) return false;
    if (league && pick.sport && pick.sport !== league) return false;
    if (typeof startGameOk === "function" && !startGameOk(pick.match)) return false;
    if (typeof startFavOnly !== "undefined" && startFavOnly && typeof startFavGame === "function" && !startFavGame(pick.match)) return false;
    return true;
  });
}

function recParlayCashRows() {
  if (typeof cashTickets !== "function") return [];
  return cashTickets().filter((ticket) => ticket.legs.length >= 2 && recParlayCashOn(ticket.legs)).map((ticket) => {
    const legs = ticket.legs.map((pick) => ({ who: pick.who, rate: (Number(pick.chance) || 0) / 100, pick }));
    const price = Number.isFinite(ticket.price) ? ticket.price : recParlayPrice(legs);
    return {
      place: "cash",
      strategy: ticket.name,
      read: ticket.say,
      chance: ticket.chance,
      strategyHit: typeof cashBand === "function" ? cashBand(ticket.chance) : 0,
      price,
      need: recParlayChance(price),
      ours: null,
      gap: 0,
      score: null,
      legs,
    };
  });
}

function recParlayBuild(board) {
  const made = recParlayRanked(board);
  const games = typeof startPickGames !== "undefined" ? [...startPickGames].sort().join(",") : "";
  const liveKey = typeof strategyLiveKey === "function" ? strategyLiveKey() : "";
  const mates = typeof homeRecs !== "undefined" && homeRecs && homeRecs.picks ? homeRecs.picks.length : 0;
  const boardAt = (window.state && state.board && state.board.updatedAt) || "";
  const key = `${made.key}|${mates}|${(recParlayStrats || []).length}|${liveKey}|${typeof startSpan === "string" ? startSpan : ""}|${typeof homeLeague === "string" ? homeLeague : ""}|${games}|${typeof startFavOnly !== "undefined" && startFavOnly ? 1 : 0}|${boardAt}`;
  if (recParlayBuilt.key === key && recParlayBuilt.value) return recParlayBuilt.value;
  const rows = recParlayDressLinked(recParlayJoin(made.raw || []).filter((row) => {
    const legs = row.pair && row.pair.length ? row.pair : row.legs;
    return (legs || []).every(recParlayLegOn);
  }), made.pool);
  const have = new Set(rows.map((row) => row.legs.map((leg) => String(leg.pick.label || "").toLowerCase()).sort().join("~")));
  (typeof strategyLiveRows === "function" ? strategyLiveRows() : []).forEach((row) => {
    if (!(row.legs || []).every(recParlayLegOn)) return;
    const id = row.legs.map((leg) => String(leg.pick.label || "").toLowerCase()).sort().join("~");
    if (have.has(id)) return;
    have.add(id);
    rows.push(row);
  });
  const cashRows = recParlayCashRows().filter((row) => {
    const id = row.legs.map((leg) => String(leg.pick.label || "").toLowerCase()).sort().join("~");
    if (have.has(id)) return false;
    have.add(id);
    return true;
  });
  rows.unshift(...cashRows);
  const value = { ...made, rows };
  recParlayBuilt = { key, value };
  return value;
}

function recParlayKept(row) {
  const floor = typeof recHitFloor === "number" ? recHitFloor : 0;
  if (!floor) return true;
  if (row && row.strategyHit && row.strategyHit >= floor) return true;
  return typeof recStyleBand === "function" && recStyleBand(row) >= floor;
}

function recParlaySeen(rows, apply) {
  const level = typeof recDial === "number" ? recDial : 2;
  const see = (list, at) => list.filter((row) => recParlayRankOf(row.place, row) <= at);
  const shown = see(rows, level);
  if (shown.length || !rows.length) return shown;
  const best = typeof recDialBest === "function" ? recDialBest(recParlayDialCounts(rows)) : null;
  const at = best == null ? level : best;
  if (apply && at !== level && typeof recDialApply === "function") recDialApply(at, { quiet: true });
  return see(rows, apply && typeof recDial === "number" ? recDial : at);
}

function recParlayCount(board) {
  const rows = recParlayBuild(board).rows.filter(recParlayFit);
  const floor = typeof recHitFloor === "number" ? recHitFloor : 0;
  const open = floor ? rows.filter(recParlayKept).slice(0, 12) : rows;
  return recParlaySeen(open, false).length;
}

function recParlayName(place) {
  if (place === "golden") return "Golden parlay";
  if (place === "silver") return "Silver parlay";
  if (place === "bronze") return "Bronze parlay";
  return "";
}

function recParlayCard(board, row) {
  const card = document.createElement("button");
  card.type = "button";
  card.className = `desk-game desk-rec rec-parlay-card m-${row.place}`;
  card.dataset.legs = String((row.legs || []).length);
  card.dataset.sport = (row.legs[0] && (row.legs[0].pick.sport || (typeof homePickSport === "function" ? homePickSport(row.legs[0].pick) : ""))) || "";
  card.dataset.team = recParlayTeamRow(row) ? "1" : "";
  card.dataset.place = row.place || "";
  if (row.record) card.dataset.record = "1";
  card.dataset.recRank = String(recParlayRankOf(row.place, row));
  const band = (typeof recStyleBand === "function" ? recStyleBand(row) : 0) || row.strategyHit || 0;
  if (band) card.dataset.styleHit = String(band);
  else delete card.dataset.styleHit;
  if (row.place === "golden") { card.dataset.recGolden = "1"; card.classList.add("desk-rec-golden"); }
  if (row.place === "silver") { card.dataset.recSilver = "1"; card.classList.add("desk-rec-silver"); }
  if (row.place === "bronze") card.classList.add("desk-rec-bronze");
  if (row.place === "golden" || row.place === "silver" || row.place === "bronze") card.dataset.recMetal = "1";
  if (row.place === "known" || row.place === "close") card.dataset.recClose = "1";
  if (row.place === "edge") card.dataset.recHot = "1";
  const stylePct = typeof recStylePct === "function" ? recStylePct(row) : null;
  const styleShown = stylePct != null ? stylePct : (row.ours > 0 ? Math.round(row.ours * 100) : null);
  const styleHit = styleShown == null ? "" : `<i class="style-hit" title="The hit rate filter uses this.">Hit ${styleShown}%</i>`;
  const price = Number.isFinite(row.price) ? (row.price > 0 ? `+${row.price}` : String(row.price)) : "";
  const need = Number(row.need) > 0 ? `${(row.need * 100).toFixed(1)}%` : "";
  const cash = (row.score || row.record || row.place === "cash") && typeof findCash === "function" ? findCash(row.price) : "";
  const rock = (typeof usesBook === "function" ? usesBook("hardrock") : window.memberBook === "hardrock") ? `<i class="px rock" hidden></i>` : "";
  const games = row.legs.map((leg) => String(leg.pick.match || ""));
  const named = [...new Set(games.filter(Boolean))];
  const game = named.length === 1 ? named[0] : (typeof gameShortList === "function" ? gameShortList(named.map((match) => ({ match }))) : named.join(", "));
  const who = row.legs.map((leg) => leg.who).filter(Boolean);
  const strategy = row.strategy ? `${row.strategyCode ? `${row.strategyCode} ` : row.no ? `ST-${String(row.no).padStart(2, "0")} ` : ""}${row.strategy}` : "";
  const title = strategy || who.slice(0, 3).join(", ") + (who.length > 3 ? ` +${who.length - 3}` : "") || recParlayName(row.place) || "Parlay";
  const ticket = row.place === "golden" ? "Golden Ticket" : row.place === "silver" ? "Silver Ticket" : row.place === "bronze" ? "Bronze Ticket" : "";
  const tag = ticket === "Golden Ticket" ? "desk-rec-golden-tag" : ticket === "Silver Ticket" ? "desk-rec-silver-tag" : ticket === "Bronze Ticket" ? "desk-rec-bronze-tag" : "";
  const knownSay = row.read || (typeof STACK_GRADE !== "undefined" && STACK_GRADE[row.strategy] && STACK_GRADE[row.strategy][1]) || "Known edge.";
  const gap = Number(row.gap), gapSay = gap ? `${Math.abs(gap).toFixed(1)} points ${gap > 0 ? "over" : "short of"} FanDuel's ${need}.` : "";
  const read = row.place === "cash" ? (row.read || "Built to cash.") : row.record ? row.read : row.place === "known" ? knownSay : gapSay;
  const bookSay = row.strategy && typeof strategyRecordSay === "function" ? strategyRecordSay(row.strategy) : null;
  const stackHtml = bookSay ? `<span class="desk-rec-stack ${bookSay.tone}">${esc(bookSay.text)}</span>` : "";
  const readText = bookSay && read === bookSay.text ? "" : read;
  const lead = row.place === "cash" ? "Built to cash" : tag ? "" : (row.strategy === "Correlated stack" ? "Strategy" : row.known ? "Known edge" : row.strategy ? "Strategy" : "Parlay");
  const legs = row.legs.map((leg) => {
    const shown = Number(leg.pick.odds) > 0 ? `+${leg.pick.odds}` : String(leg.pick.odds);
    const label = typeof homeRecTitle === "function" ? homeRecTitle(leg.pick) : `${leg.who} ${leg.pick.text || leg.pick.label || ""}`;
    const line = Number(leg.pick.n) >= 5 ? `${label} ${shown}, hit ${leg.pick.hits} of ${leg.pick.n}` : `${label} ${shown}`;
    const rockBit = rock ? `<i class="px rock" hidden></i>` : "";
    return `<li data-rock="${esc(`${leg.pick.match || ""}|${leg.pick.label || leg.pick.text || ""}|${leg.pick.market || ""}`)}" data-player="${esc(leg.who || "")}">${esc(line)}${rockBit}</li>`;
  }).join("");
  card.innerHTML = `<span class="desk-rec-name">${esc(title)}</span><span class="desk-rec-go"><span class="desk-rec-bet">Bet it</span></span><span class="desk-rec-pay rec-parlay-pay">${styleHit}${price ? `<i class="px">${esc(price)}</i>` : ""}${need ? `<i class="pct">${esc(need)}</i>` : ""}${cash ? `<i class="pay">$5 profits ${esc(cash)}</i>` : ""}${rock}</span><span class="desk-rec-how">${esc(lead)}${tag ? `<i class="${tag}">${esc(ticket)}</i>` : ""}${stackHtml}</span><span class="desk-rec-legs">${esc(game || `${row.legs.length} legs`)}</span><span class="desk-rec-read">${esc(readText)}</span><ul class="rec-parlay-legs">${legs}</ul>`;
  const go = card.querySelector(".desk-rec-bet");
  go.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (go.classList.contains("on")) {
      if (typeof birdMenu === "function") birdMenu("manage");
      else if (typeof paintFind === "function") { window.saveGone = false; window.saveShut = false; paintFind(); }
      return;
    }
    if (document.body.classList.contains("needs-member")) {
      const join = document.getElementById("gate-join");
      if (join) join.click();
      return;
    }
    const hits = row.legs.map((leg) => recParlayHit(board, leg.pick));
    if (hits.some((leg) => !leg) || typeof startRandomAdd !== "function") return;
    window.parlayNote = row.record && row.read ? { strategy: row.strategy, strategyCode: row.strategyCode || "", strategyRead: row.read } : null;
    if (!startRandomAdd(board, hits, 5, true)) { window.parlayNote = null; return; }
    go.textContent = "Added to My Bets";
    go.classList.add("on");
  });
  return card;
}

function recParlayHit(board, pick) {
  const hit = typeof startHit === "function" ? startHit(board, pick) : null;
  if (hit) return hit;
  const label = String(pick.label || "").toLowerCase();
  const match = String(pick.match || "");
  const person = (board.people || []).find((who) => (who.bets || []).some((bet) => String(bet.label || "").toLowerCase() === label && (!match || bet.match === match)));
  const bet = person && person.bets.find((row) => String(row.label || "").toLowerCase() === label && (!match || row.match === match));
  if (person && bet) return { person, bet };
  return { person: { key: label, name: recParlayWho(pick), bets: [] }, bet: { label: pick.label, odds: pick.odds, market: pick.market || "", match } };
}

function recParlayRankOf(place, row) {
  if (row && row.record) return 0;
  if (place === "cash" || place === "golden" || place === "silver" || place === "bronze") return 0;
  if (place === "edge") return 1;
  if (place === "known") return 2;
  if (place === "close") return 3;
  return 5;
}

function recParlayDialCounts(rows) {
  const ranks = [0, 0, 0, 0, 0, 0];
  let golden = 0;
  (rows || []).forEach((row) => {
    const place = row && row.place;
    if (place === "golden") golden += 1;
    ranks[recParlayRankOf(place, row)] += 1;
  });
  return { golden, ranks, all: ranks.reduce((sum, n) => sum + n, 0) };
}

function recParlayTune(box) {
  if (!box) return;
  box.dataset.legs = String(recParlaySize || 0);
  box.dataset.teams = window.recParlayTeams ? "1" : "";
  const list = box.querySelector(".rec-parlay-list");
  const cards = list ? (list._cards || [...list.children]) : [];
  if (list) list._cards = cards;
  const shown = cards.filter((card) => (!recParlaySize || card.dataset.legs === String(recParlaySize)) && (window.recParlayTeams || card.dataset.team !== "1"));
  if (list && (list.childElementCount !== shown.length || shown.some((card, i) => list.children[i] !== card))) list.replaceChildren(...shown);
  const counts = recParlayDialCounts(shown.map((card) => ({ place: card.dataset.place, record: card.dataset.record === "1" })));
  const tab = document.querySelector(".desk-games-tab.on .desk-tab-n");
  const level = typeof recDial === "number" ? recDial : 2;
  const visible = typeof recDialShowingOf === "function" ? recDialShowingOf(level, counts.ranks) : counts.all;
  if (tab && tab.parentElement && tab.parentElement.textContent.startsWith("Parlays")) tab.textContent = String(visible);
  if (typeof recDialCountPaint === "function") recDialCountPaint(counts);
  if (typeof startFilterRefresh === "function") startFilterRefresh();
  const empty = box.querySelector(":scope > .rec-parlay-empty");
  if (shown.length) { if (empty) empty.remove(); }
  else if (!empty && !box.querySelector(":scope > .rec-dial-empty")) box.append(Object.assign(document.createElement("p"), { className: "desk-games-note rec-parlay-empty", textContent: recParlaySize ? `There are no ${recParlaySize}-leg recommended parlays.` : "No parlays at this leg count." }));
  if (typeof recDialSeat === "function") recDialSeat(counts);
}

const recParlayRockPrices = new Map();
let recParlayRockTimer = 0;
let recParlayRockBatch = [];
const recParlayRockCards = new Set();

function recParlayRockShown(odds) {
  const n = Number(odds);
  if (!Number.isFinite(n) || !n) return "";
  return n > 0 ? `+${n}` : String(n);
}

function recParlayRockPaint() {
  recParlayRockCards.forEach((card) => {
    if (!card.isConnected) { recParlayRockCards.delete(card); return; }
    const legs = [...card.querySelectorAll(".rec-parlay-legs li")];
    const prices = legs.map((item) => recParlayRockPrices.get(item.dataset.rock || ""));
    legs.forEach((item, index) => {
      const bit = item.querySelector(".px.rock");
      const shown = recParlayRockShown(prices[index]);
      if (!bit) return;
      bit.hidden = !shown;
      bit.textContent = shown ? `Hard Rock ${shown}` : "";
    });
    const spot = card.querySelector(".rec-parlay-pay .px.rock");
    const ready = prices.length && prices.every((odds) => Number.isFinite(Number(odds)) && Number(odds));
    if (!spot) return;
    const price = ready ? recParlayPrice(prices.map((odds) => ({ pick: { odds } }))) : null;
    const shown = recParlayRockShown(price);
    spot.hidden = !shown;
    spot.textContent = shown ? `Hard Rock ${shown}` : "";
  });
}

function recParlayRockSend() {
  const legs = recParlayRockBatch.splice(0);
  const fresh = legs.filter((leg) => !recParlayRockPrices.has(`${leg.match}|${leg.label}|${leg.market}`));
  fresh.forEach((leg) => recParlayRockPrices.set(`${leg.match}|${leg.label}|${leg.market}`, null));
  if (!fresh.length) { recParlayRockPaint(); return; }
  const chunks = [];
  for (let i = 0; i < fresh.length; i += 24) chunks.push(fresh.slice(i, i + 24));
  Promise.all(chunks.map((chunk) => fetch("/api/choose", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ list: "rock", legs: chunk }) }).then((res) => (res.ok ? res.json() : {})).catch(() => ({})))).then((parts) => {
    parts.forEach((data) => (data.prices || []).forEach((row) => { if (row && row.key) recParlayRockPrices.set(row.key, row.odds || ""); }));
    recParlayRockPaint();
  });
}

function recParlayRock() {
  return;
}

function recParlayPaint(board, box) {
  box.querySelectorAll(":scope > .rec-parlay-list, :scope > .desk-games-note:not(.rec-dial-empty), :scope > .rec-parlay-empty").forEach((node) => node.remove());
  const made = recParlayBuild(board);
  const shown = made.rows.filter(recParlayFit);
  box.dataset.legs = String(recParlaySize || 0);
  box.dataset.teams = window.recParlayTeams ? "1" : "";
  const counts = recParlayDialCounts(shown);
  if (typeof recDialCountPaint === "function") recDialCountPaint(counts);
  const floor = typeof recHitFloor === "number" ? recHitFloor : 0;
  const open = made.rows.filter((row) => recParlayKept(row));
  const stackJob = window.gameStackJob;
  if (!open.length && stackJob && stackJob.promise && !stackJob.done) return;
  if (!open.length) {
    const say = floor
      ? (typeof recHitSay === "function" ? recHitSay() : `Nothing on the board hits ${floor}% and is still up.`)
      : (made.pool || []).length ? "None of these parlays clear a ticket, and no strategy on the board is a known edge or a good pick that beats the price." : "A parlay needs two recommended picks that beat FanDuel, or a strategy that is already a known edge.";
    box.append(Object.assign(document.createElement("p"), { className: "desk-games-note", textContent: say }));
    return;
  }
  const list = document.createElement("div");
  list.className = "rec-parlay-list";
  const placeOrder = { cash: -1, golden: 0, silver: 1, bronze: 2, edge: 3, known: 4, close: 5 };
  const byMoney = (a, b) => (b.legs || []).reduce((sum, leg) => sum + ((typeof recStyleRead === "function" && recStyleRead(leg.pick) || {}).cash || 0), 0) - (a.legs || []).reduce((sum, leg) => sum + ((typeof recStyleRead === "function" && recStyleRead(leg.pick) || {}).cash || 0), 0);
  const cashFirst = (a, b) => (a.place === "cash" ? 0 : 1) - (b.place === "cash" ? 0 : 1);
  const pool = open.filter((row) => row.place === "cash" || row.place === "golden" || row.place === "silver" || row.place === "bronze" || row.place === "known" || row.place === "close" || row.place === "edge");
  const ranked = pool.slice().sort((a, b) => cashFirst(a, b) || (floor ? byMoney(a, b) : (placeOrder[a.place] ?? 9) - (placeOrder[b.place] ?? 9) || (Number(b.score) || 0) - (Number(a.score) || 0)));
  (floor ? ranked.slice(0, 12) : ranked).forEach((row) => list.append(recParlayCard(board, row)));
  const tab = document.querySelector(".desk-games-tab.on .desk-tab-n");
  if (tab && tab.parentElement && tab.parentElement.textContent.startsWith("Parlays")) tab.textContent = String(list.childElementCount);
  if (!list.childElementCount) {
    box.append(Object.assign(document.createElement("p"), { className: "desk-games-note", textContent: floor && typeof recHitSay === "function" ? recHitSay() : "No parlays at this leg count." }));
    return;
  }
  box.append(list);
  recParlayRock(list);
  const next = box.querySelector("button.rec-dial-next") || (typeof recDialNext === "function" ? recDialNext() : null);
  if (next) box.append(next);
  recParlayTune(box);
}

function recParlayBody(board) {
  const box = document.createElement("div");
  box.className = "rec-parlay";
  const sizes = document.createElement("div");
  sizes.className = "rec-hit rec-parlay-sizes";
  sizes.append(Object.assign(document.createElement("i"), { textContent: "Legs" }));
  [[0, "All"], [2, "2"], [3, "3"], [4, "4"], [5, "5"]].forEach(([n, label]) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    if (recParlaySize === n) button.className = "on";
    button.addEventListener("click", () => {
      recParlaySize = n;
      sizes.querySelectorAll("button").forEach((node) => { if (node !== team) node.classList.toggle("on", node === button); });
      recParlayTune(box);
    });
    sizes.append(button);
  });
  const team = document.createElement("button");
  team.type = "button";
  team.textContent = "Team props";
  if (window.recParlayTeams) team.className = "on";
  team.addEventListener("click", () => {
    window.recParlayTeams = !window.recParlayTeams;
    team.classList.toggle("on", !!window.recParlayTeams);
    recParlayTune(box);
  });
  sizes.append(team);
  box.append(sizes);
  if (typeof recDialEmptyNote === "function") box.append(recDialEmptyNote());
  recParlayPaint(board, box);
  recParlayLoadStacks(board);
  return [box];
}

function recParlayLoadStacks(board) {
  if (typeof recDialDrag !== "undefined" && recDialDrag) return;
  const level = typeof recDial === "number" ? recDial : 2;
  if (level < 2 || typeof gameStackData !== "function") return;
  const games = typeof leftGames === "function" ? leftGames() : [];
  if (!games.length) return;
  const host = board && board.isConnected ? board : document.querySelector("#desk-glass-in .find-board");
  gameStackData(false, games).then((data) => {
    if (!host || !host.isConnected || (typeof startTab !== "undefined" && startTab !== "parlays")) return;
    if (typeof recDialDrag !== "undefined" && recDialDrag) return;
    const next = recParlayStrategies(data);
    const sig = next.map((row) => `${row.strategy}|${(row.legs || []).map((leg) => leg.pick && leg.pick.label).join("~")}`).join("|");
    if (recParlayLoadStacks.sig === sig) return;
    recParlayLoadStacks.sig = sig;
    recParlayStrats = next;
    recParlayBuilt = { key: "", value: null };
    const box = host.querySelector(".rec-parlay");
    if (box) recParlayPaint(host, box);
  });
}
