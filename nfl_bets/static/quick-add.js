/** Quick add above Recommended: today/week → league → team or player → player → prop → value → current or new bet. */
const QUICK_WHEN = [["live", "Live"], ["next", "Upcoming Today"], ["tomorrow", "Tomorrow"], ["week", "All This Week"]];
const quickAdd = { when: "next", sport: "", team: "", side: "", player: "", prop: "", value: "", q: "", td: false, tdPick: false, tdPicked: new Map() };
let quickAddHideDef = true;
try { quickAddHideDef = localStorage.getItem("quickAddHideDef") !== "0"; } catch (error) {}

function quickAddReset(keep) {
  const when = keep && keep.when ? quickAdd.when : "next";
  const sport = keep && keep.sport ? quickAdd.sport : "";
  quickAdd.when = when;
  quickAdd.sport = sport;
  quickAdd.team = "";
  quickAdd.side = "";
  quickAdd.player = "";
  quickAdd.prop = "";
  quickAdd.value = "";
  quickAdd.valuesMore = false;
  quickAdd.valueZoom = new Map();
  quickAdd.q = "";
  quickAdd.added = "";
  quickAdd.td = false;
  quickAdd.tdPick = false;
  quickAdd.tdPicked = new Map();
}

function quickAddPick(key, side) {
  if (key !== quickAdd.player) quickAdd.added = "";
  if (side != null) quickAdd.side = side;
  quickAdd.player = key || "";
  quickAdd.prop = "";
  quickAdd.value = "";
  quickAdd.valuesMore = false;
  quickAdd.valueZoom = new Map();
}

function quickAddPeople(board) {
  return (board && board.people) || [];
}

function quickAddSpan(when) {
  return when === "tomorrow" || when === "week" ? "week" : "today";
}

function quickAddWeekFresh() {
  const part = typeof findParts !== "undefined" && findParts.week;
  return part && part.data && Date.now() - part.at < 30 * 60 * 1000 ? part : null;
}

function quickAddPullWeek(board, paint) {
  // Upcoming today still needs the week pack for late boards that only land on the full slate.
  if (!board || (!quickAdd.q.trim() && !quickAdd.player && quickAdd.when !== "tomorrow" && quickAdd.when !== "week" && quickAdd.when !== "next")) return false;
  const part = quickAddWeekFresh();
  if (part && board.people && board.people.quickWeekAt === part.at) return false;
  if (board.quickWeek === "in") return true;
  if (part) {
    if (typeof mergeFindWeek === "function") mergeFindWeek(board, part.data);
    if (board.people) board.people.quickWeekAt = part.at;
    return false;
  }
  if (board.quickWeek === "miss" || typeof loadFind !== "function") return false;
  board.quickWeek = "in";
  loadFind("week").then((more) => {
    board.quickWeek = "";
    if (!board.isConnected) return;
    if (typeof mergeFindWeek === "function") mergeFindWeek(board, more);
    const at = typeof findParts !== "undefined" && findParts.week && findParts.week.at;
    if (board.people && at) board.people.quickWeekAt = at;
    paint();
  }).catch(() => {
    board.quickWeek = "miss";
    if (board.isConnected) paint();
  });
  return true;
}

function quickAddWhenHit(game, when) {
  if (typeof whenBucket !== "function") return true;
  const bucket = whenBucket(Date.parse(game.kickoff || ""), game.match);
  return when === "week" ? /^(live|next|tomorrow|week)$/.test(bucket) : bucket === when;
}

function quickAddGameRows(people, when) {
  if (typeof loadedGames !== "function") return [];
  if (when !== "week") return loadedGames(people, quickAddSpan(when)) || [];
  const seen = new Set(), rows = [];
  [...(loadedGames(people, "today") || []), ...(loadedGames(people, "week") || [])].forEach((game) => {
    const key = `${game.match}|${game.kickoff}`;
    if (seen.has(key)) return;
    seen.add(key);
    rows.push(game);
  });
  return rows;
}

function quickAddScope(people, when) {
  if (!when || !people.length) return [];
  const games = quickAddGameRows(people, when).filter((game) => quickAddWhenHit(game, when));
  const keys = new Set(games.map((game) => `${game.match}|${game.kickoff}`));
  if (!keys.size) return [];
  return people.map((person) => {
    const bets = (person.bets || []).filter((bet) => keys.has(`${bet.match}|${bet.kickoff}`));
    return bets.length ? { ...person, bets } : null;
  }).filter(Boolean);
}

function quickAddSports(people) {
  return [...new Set(people.flatMap((person) => (person.bets || []).map((bet) => bet.sport).filter(Boolean)))].sort();
}

function quickAddOnSport(bet, sport) {
  return !sport || bet.sport === sport;
}

function quickAddDoneList(sport) {
  if (typeof startGamesFor !== "function") return [];
  return startGamesFor("done").filter((game) => game && String(game.match || "").trim() && (!sport || game.sport === sport))
    .sort((a, b) => Date.parse(a.kickoff || a.when || "") - Date.parse(b.kickoff || b.when || "") || String(a.match).localeCompare(String(b.match)));
}

function quickAddRosterReady(game, sport) {
  const bag = game && quickAddGameRosters.get(quickAddRosterBag(game, sport));
  if (!bag) return false;
  const sides = quickAddGameSides(game);
  return sides.length > 0 && sides.every((side) => bag.has(side));
}

function quickAddPastPeople(game, sport, have) {
  const bag = game && quickAddGameRosters.get(quickAddRosterBag(game, sport));
  if (!bag) return [];
  const q = quickAdd.q.trim().toLowerCase();
  const seen = new Set((have || []).map((person) => quickAddBare(person.name)));
  const out = [];
  bag.forEach((set) => {
    set.forEach((name) => {
      if (q && !String(name).toLowerCase().includes(q)) return;
      const bare = quickAddBare(name);
      if (!bare || seen.has(bare)) return;
      seen.add(bare);
      out.push({ key: bare, name, kind: "player", bets: [], past: true });
    });
  });
  return out;
}

function quickAddGames(people, sport, when) {
  const want = when || quickAdd.when || "next";
  if (want === "done") return quickAddDoneList(sport);
  if (want === "live" && typeof startGamesFor === "function") {
    return startGamesFor("live").filter((game) => game && String(game.match || "").trim() && quickAddOnSport(game, sport))
      .sort((a, b) => Date.parse(a.kickoff || a.when || "") - Date.parse(b.kickoff || b.when || "") || String(a.match).localeCompare(String(b.match)));
  }
  const rows = quickAddGameRows(people, want);
  const live = want === "week" && typeof startGamesFor === "function" ? startGamesFor("live").filter((game) => game && String(game.match || "").trim() && quickAddOnSport(game, sport)) : [];
  const seen = new Set(rows.map((game) => `${game.match}|${game.kickoff || ""}`));
  live.forEach((game) => { const key = `${game.match}|${game.kickoff || game.when || ""}`; if (!seen.has(key)) { seen.add(key); rows.push(game); } });
  return rows.filter((game) => quickAddOnSport(game, sport) && String(game.match || "").trim() && quickAddWhenHit(game, want))
    .sort((a, b) => Date.parse(a.kickoff || a.when || "") - Date.parse(b.kickoff || b.when || "") || String(a.match).localeCompare(String(b.match)));
}

function quickAddGameKey(game) {
  return `${game.match}|${game.kickoff || ""}`;
}

function quickAddGameSay(game) {
  if (typeof gameShort === "function") return gameShort(game.match) || game.match;
  return String(game.match || "");
}

function quickAddLogoSrc(name) {
  if (typeof homeLogosLoad === "function") homeLogosLoad();
  const logos = (typeof homeLogos !== "undefined" && homeLogos) || {};
  if (logos[name]) return logos[name];
  const tail = ` ${String(name || "").split(" ").pop()}`, near = Object.keys(logos).filter((key) => key.endsWith(tail));
  return near.length === 1 ? logos[near[0]] : "";
}

function quickAddLogoImg(name) {
  const logo = quickAddLogoSrc(name);
  if (!logo) return "";
  const dark = logo.replace("/500/", "/500-dark/");
  return `<img class="desk-team-logo" src="${esc(dark)}" alt="" loading="lazy"${dark !== logo ? ` onerror="this.onerror=null;this.src='${esc(logo)}'"` : ""}>`;
}

function quickAddGameWhen(game) {
  const at = Date.parse((game && game.kickoff) || "");
  if (!Number.isFinite(at)) return "";
  const when = new Date(at);
  const zone = { timeZone: "America/New_York" };
  const clock = when.toLocaleTimeString("en-US", { ...zone, hour: "numeric", minute: "2-digit" });
  const day = when.toLocaleDateString("en-CA", zone);
  const today = new Date().toLocaleDateString("en-CA", zone);
  const week = day === today ? "" : when.toLocaleDateString("en-US", { ...zone, weekday: "short" });
  return [week, `${clock} ET`].filter(Boolean).join(" ");
}

function quickAddGameHtml(game) {
  const sides = String(game.match || "").split(/\s+@\s+/);
  const when = quickAddGameWhen(game);
  const clock = when ? `<i class="qa-when">${esc(when)}</i>` : "";
  if (sides.length !== 2) return `${esc(quickAddGameSay(game))}${clock}`;
  return sides.map((side) => {
    const code = typeof gameShortTeam === "function" ? gameShortTeam(side) : side;
    return `${quickAddLogoImg(side)}<span>${esc(code)}</span>`;
  }).join(`<i class="at">@</i>`) + clock;
}

function quickAddBetRec(bet) {
  if (!bet) return false;
  if (typeof legIsRec === "function" && legIsRec(bet)) return true;
  if (typeof scriptRecAll !== "undefined" && scriptRecAll.has(`${bet.label}|${bet.market}`)) return true;
  const picks = (typeof homeRecs !== "undefined" && homeRecs && homeRecs.picks) || [];
  return picks.some((pick) => pick.label === bet.label && String(pick.market || "") === String(bet.market || ""));
}

function quickAddPersonRec(person, sport, gameKey) {
  return (person.bets || []).some((bet) => quickAddOnPick(bet, sport, gameKey) && quickAddBetRec(bet));
}

function quickAddGameRecs(people, game, sport) {
  const key = quickAddGameKey(game);
  const seen = new Set();
  let n = 0;
  (people || []).forEach((person) => {
    if (!person || person.kind !== "player") return;
    (person.bets || []).forEach((bet) => {
      if (!quickAddOnPick(bet, sport, key) || !quickAddBetRec(bet)) return;
      const id = `${bet.label}|${bet.market}|${bet.odds}`;
      if (seen.has(id)) return;
      seen.add(id);
      n += 1;
    });
  });
  return n;
}

function quickAddGameRec(people, game, sport) {
  return quickAddGameRecs(people, game, sport) > 0;
}

function quickAddPropRec(person, prop, sport, gameKey) {
  return (person.bets || []).some((bet) => {
    if (!quickAddOnPick(bet, sport, gameKey) || !quickAddBetRec(bet)) return false;
    const key = person.kind === "team" ? quickAddTeamPropKey(bet) : (typeof legSwapStat === "function" ? legSwapStat(person, bet) : "");
    return key === prop;
  });
}

function quickAddOnGame(person, gameKey, sport) {
  if (!gameKey) return true;
  const [match, kickoff] = String(gameKey).split("|");
  return (person.bets || []).some((bet) => {
    if (!Number(bet.odds) || !quickAddOnSport(bet, sport)) return false;
    if (match && bet.match !== match) return false;
    if (kickoff && bet.kickoff !== kickoff) return false;
    return true;
  });
}

function quickAddBare(name) {
  const raw = typeof plainName === "function" ? plainName(String(name || "").replace(/, out$/, "")) : String(name || "").toLowerCase();
  return raw.replace(/ (jr|sr|ii|iii|iv|v)$/, "");
}

function quickAddSamePlayer(a, b) {
  const left = quickAddBare(a), right = quickAddBare(b);
  if (!left || !right) return false;
  if (left === right) return true;
  const aw = left.split(" "), bw = right.split(" ");
  if (aw.length < 2 || bw.length < 2 || aw[aw.length - 1] !== bw[bw.length - 1]) return false;
  const af = aw.slice(0, -1).join(" "), bf = bw.slice(0, -1).join(" ");
  const short = af.length <= bf.length ? af : bf;
  const long = af.length <= bf.length ? bf : af;
  return short.length >= 3 && long.startsWith(short);
}

function quickAddOnSide(person, side, game, people) {
  if (!side) return true;
  const club = quickAddResolveSide(person, game, quickAdd.sport, people) || quickAddPersonClub(person, game);
  if (!club) return false;
  return quickAddClubMatch(side, club) || quickAddClubMatch(club, side) || quickAddFold(side) === quickAddFold(club);
}

function quickAddSideOn(person) {
  if (!quickAdd.side || !person) return false;
  return quickAddClubMatch(quickAdd.side, person.name) || quickAddClubMatch(person.name, quickAdd.side) || quickAddFold(quickAdd.side) === quickAddFold(person.name);
}

function quickAddPlayers(people, sport, gameKey, game, anySide) {
  const q = quickAdd.q.trim().toLowerCase();
  return people.filter((person) => {
    if (person.kind !== "player" || /^(any other|any quarter|either team|both teams|no )/i.test(person.name || "") || /\bto\b/i.test(person.name || "")) return false;
    if (q && !person.name.toLowerCase().includes(q)) return false;
    if (person.past) return anySide ? true : quickAddOnSide(person, quickAdd.side, game, people);
    const bets = (person.bets || []).filter((bet) => Number(bet.odds) && quickAddOnSport(bet, sport));
    if (!bets.length) return false;
    if (!quickAddOnGame(person, gameKey, sport)) return false;
    return anySide ? true : quickAddOnSide(person, quickAdd.side, game, people);
  }).sort((a, b) => Number(quickAddPersonRec(b, sport, gameKey)) - Number(quickAddPersonRec(a, sport, gameKey)) || a.name.localeCompare(b.name));
}

function quickAddTeams(people, sport, gameKey) {
  if (!gameKey) return [];
  const q = quickAdd.q.trim().toLowerCase();
  const [match] = String(gameKey).split("|");
  const sides = String(match || "").split(/\s+@\s+/).map((side) => side.trim()).filter(Boolean);
  return people.filter((person) => {
    if (person.kind !== "team") return false;
    if (q && !person.name.toLowerCase().includes(q)) return false;
    if (!sides.some((side) => side === person.name || quickAddClubMatch(side, person.name) || quickAddClubMatch(person.name, side))) return false;
    return (person.bets || []).some((bet) => Number(bet.odds) && quickAddOnPick(bet, sport, gameKey));
  }).sort((a, b) => {
    const ai = sides.findIndex((side) => side === a.name || quickAddClubMatch(side, a.name));
    const bi = sides.findIndex((side) => side === b.name || quickAddClubMatch(side, b.name));
    return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi) || a.name.localeCompare(b.name);
  });
}

function quickAddSideNick(side) {
  return typeof whereNick === "function" ? whereNick(side) : String(side || "").split(" ").pop();
}

function quickAddClubMatch(side, nick) {
  const left = String(side || "").trim();
  const team = String(nick || "").trim();
  if (!left || !team) return false;
  const fold = (text) => String(text || "").toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();
  const a = fold(left), b = fold(team);
  if (!a || !b) return false;
  if (a === b) return true;
  const nickA = fold(quickAddSideNick(left));
  const nickB = fold(quickAddSideNick(team));
  // Match full name to nickname either way — never test a side against its own nick alone.
  if (nickA && (b === nickA || b.endsWith(` ${nickA}`))) return true;
  if (nickB && (a === nickB || a.endsWith(` ${nickB}`))) return true;
  if (nickA && nickB && nickA === nickB) return true;
  const codeA = typeof gameShortTeam === "function" ? fold(gameShortTeam(left)) : "";
  const codeB = typeof gameShortTeam === "function" ? fold(gameShortTeam(team)) : "";
  if (codeA && b === codeA) return true;
  if (codeB && a === codeB) return true;
  if (codeA && codeB && codeA === codeB) return true;
  return false;
}

function quickAddFold(text) {
  return String(text || "").toLowerCase();
}

function quickAddGameSides(game) {
  return String((game && game.match) || "").split(/\s+@\s+/).map((side) => side.trim()).filter(Boolean);
}

function quickAddSideHit(sides, club) {
  const want = String(club || "").trim();
  if (!want || !sides || !sides.length) return "";
  const hits = sides.filter((side) => quickAddClubMatch(side, want));
  return hits.length === 1 ? hits[0] : "";
}

function quickAddClubLookup(person) {
  const bare = quickAddBare(person && person.name);
  if (!bare) return String((person && person.team) || "").trim();
  // Exact full-name only. Last-name fuzzy parks Josh Allen under Miami when Kaytron Allen is on that roster.
  if (typeof clubOf !== "undefined") {
    const direct = clubOf.get(bare);
    if (direct) return String(direct).trim();
  }
  return String((person && person.team) || "").trim();
}

function quickAddPersonClub(person, game) {
  const sides = quickAddGameSides(game);
  const nick = quickAddClubLookup(person);
  if (sides.length) {
    const hit = quickAddSideHit(sides, nick);
    if (hit) return hit;
  }
  if (nick && !/^other$/i.test(nick)) return nick;
  return "";
}

function quickAddRosterBag(game, sport) {
  return `${sport || ""}|${quickAddGameKey(game || {})}`;
}

function quickAddTdSide(people, person, game) {
  const sides = quickAddGameSides(game);
  if (sides.length !== 2 || !person || !people) return "";
  const want = quickAddBare(person.name);
  if (!want) return "";
  const spot = `${game.match}|${game.kickoff || ""}`;
  if (people.tdBook && people.tdBook.who) {
    let club = people.tdBook.who.get(`${want}|${spot}`);
    if (!club) {
      for (const [key, value] of people.tdBook.who) {
        if (!key.endsWith(`|${spot}`)) continue;
        const player = key.slice(0, key.length - spot.length - 1);
        if (player === want || player.startsWith(`${want} `) || want.startsWith(`${player} `)) {
          club = value;
          break;
        }
      }
    }
    const hit = club ? quickAddSideHit(sides, club) : "";
    if (hit) return hit;
  }
  const hits = [];
  people.forEach((row) => {
    if (!row || row.kind !== "team") return;
    const side = quickAddSideHit(sides, row.name);
    if (!side) return;
    (row.bets || []).forEach((bet) => {
      if (bet.match !== game.match) return;
      if (game.kickoff && bet.kickoff && bet.kickoff !== game.kickoff) return;
      if (!/td scorer$|to score a td$/i.test(String(bet.market || ""))) return;
      const label = quickAddBare(bet.label);
      if (label === want || label.startsWith(`${want} `) || want.startsWith(`${label} `)) hits.push(side);
    });
  });
  const unique = [...new Set(hits)];
  return unique.length === 1 ? unique[0] : "";
}

function quickAddResolveSide(person, game, sport, people) {
  const sides = quickAddGameSides(game);
  if (sides.length !== 2) return quickAddPersonClub(person, game);
  const fromTd = quickAddTdSide(people, person, game);
  if (fromTd) return fromTd;
  const known = quickAddPersonClub(person, game);
  const knownSide = known && sides.find((side) => side === known || quickAddClubMatch(side, known) || quickAddClubMatch(known, side));
  if (knownSide) return knownSide;
  const bare = quickAddBare(person && person.name);
  const bag = quickAddGameRosters.get(quickAddRosterBag(game, sport || quickAdd.sport || game.sport));
  if (bag && sides.every((side) => bag.has(side))) {
    const hits = sides.filter((side) => [...bag.get(side)].some((one) => quickAddSamePlayer(one, person.name)));
    if (hits.length === 1) return hits[0];
  }
  return "";
}

const quickAddDefPos = new Set(["CB", "S", "FS", "SS", "DB", "LB", "ILB", "OLB", "MLB", "DT", "DE", "DL", "NT", "EDGE"]);

function quickAddIsDefense(person) {
  if (!person) return false;
  if (/defense|special teams/i.test(person.name || "")) return true;
  return quickAddDefPos.has(String(quickAddPersonPos(person) || "").toUpperCase());
}

function quickAddPersonPos(person) {
  if (person && person.pos) return String(person.pos).trim();
  const bare = quickAddBare(person && person.name);
  return (typeof clubSpot !== "undefined" && bare && clubSpot.get(bare)) || "";
}

function quickAddPersonSay(person) {
  if (person && person.kind === "team") return person.name;
  const pos = quickAddPersonPos(person);
  return pos ? `${person.name} · ${pos}` : person.name;
}

function quickAddPlayerGroups(players, sport, gameKey, game, people) {
  const order = quickAddGameSides(game);
  const groups = new Map();
  const loose = [];
  players.forEach((person) => {
    const club = order.length === 2 ? quickAddResolveSide(person, game, sport, people) : quickAddPersonClub(person, game);
    if (!club) { loose.push(person); return; }
    const key = club.toLowerCase();
    if (!groups.has(key)) groups.set(key, { club, people: [] });
    groups.get(key).people.push(person);
  });
  const rows = [...groups.values()].filter((row) => row.people.length);
  rows.forEach((row) => {
    row.people.sort((a, b) => Number(quickAddPersonRec(b, sport, gameKey)) - Number(quickAddPersonRec(a, sport, gameKey)) || a.name.localeCompare(b.name));
    row.rec = row.people.some((person) => quickAddPersonRec(person, sport, gameKey));
  });
  rows.sort((a, b) => {
    const ai = order.findIndex((side) => quickAddClubMatch(side, a.club) || side.toLowerCase() === a.club.toLowerCase());
    const bi = order.findIndex((side) => quickAddClubMatch(side, b.club) || side.toLowerCase() === b.club.toLowerCase());
    if (ai >= 0 || bi >= 0) return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
    return Number(b.rec) - Number(a.rec) || a.club.localeCompare(b.club);
  });
  if (loose.length && order.length !== 2) {
    loose.sort((a, b) => Number(quickAddPersonRec(b, sport, gameKey)) - Number(quickAddPersonRec(a, sport, gameKey)) || a.name.localeCompare(b.name));
    rows.push({ club: "", people: loose, rec: loose.some((person) => quickAddPersonRec(person, sport, gameKey)) });
  } else if (loose.length && order.length === 2) {
    // Still unknown after roster lookup: keep them off a fake Other card; attach once a side resolves.
    loose.sort((a, b) => Number(quickAddPersonRec(b, sport, gameKey)) - Number(quickAddPersonRec(a, sport, gameKey)) || a.name.localeCompare(b.name));
    rows.push({ club: "", people: loose, rec: loose.some((person) => quickAddPersonRec(person, sport, gameKey)), pending: true });
  }
  return rows;
}

function quickAddTeamHead(club) {
  if (!club || /^other$/i.test(club)) return null;
  const head = document.createElement("b");
  head.className = "quick-add-team";
  const code = typeof gameShortTeam === "function" ? gameShortTeam(club) : quickAddSideNick(club);
  if (!code || code === "OTH") return null;
  head.innerHTML = `${quickAddLogoImg(club)}<span>${esc(code || club)}</span>`;
  return head;
}

const quickAddRosterJobs = new Set();
let quickAddRosterDraw = 0;
const quickAddRosterPaint = new Map();
const quickAddGameRosters = new Map();

function quickAddLoadRosters(game, sport, paint) {
  sport = sport || (game && game.sport) || "";
  if (!game || !game.match || !sport) return;
  const gameKey = quickAddRosterBag(game, sport);
  let bag = quickAddGameRosters.get(gameKey);
  if (!bag) {
    bag = new Map();
    quickAddGameRosters.set(gameKey, bag);
  }
  quickAddGameSides(game).forEach((side) => {
    const job = `${gameKey}|${side}`;
    if (paint) quickAddRosterPaint.set(job, paint);
    if (quickAddRosterJobs.has(job)) return;
    if (bag.has(side) && bag.get(side).size) return;
    quickAddRosterJobs.add(job);
    fetch("/api/choose", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ list: "roster", name: side, sport }) })
      .then((res) => res.json())
      .then((data) => {
        const set = new Set();
        (data.players || []).forEach((row) => {
          const name = String((row && row.name) || row || "").replace(/, out$/, "");
          if (!name) return;
          const bare = quickAddBare(name);
          if (!bare) return;
          set.add(name);
          if (typeof clubOf !== "undefined") clubOf.set(bare, side);
          if (row && row.pos && typeof clubSpot !== "undefined") clubSpot.set(bare, String(row.pos));
        });
        // An empty roster used to paint again, which started another fetch, which painted again.
        if (!set.size) {
          quickAddRosterJobs.delete(job);
          return;
        }
        if (typeof clubRemember === "function") clubRemember();
        bag.set(side, set);
        if (typeof manageRefresh === "function") manageRefresh();
        const draw = quickAddRosterPaint.get(job);
        quickAddRosterPaint.delete(job);
        if (typeof draw === "function") {
          clearTimeout(quickAddRosterDraw);
          quickAddRosterDraw = setTimeout(draw, 60);
        }
      })
      .catch(() => { quickAddRosterJobs.delete(job); });
  });
}

function quickAddPerson(people) {
  return people.find((person) => person.key === quickAdd.player) || null;
}

function quickAddOnPick(bet, sport, gameKey) {
  if (!Number(bet.odds) || !quickAddOnSport(bet, sport)) return false;
  if (!gameKey) return true;
  const [match, kickoff] = String(gameKey).split("|");
  if (match && bet.match !== match) return false;
  if (kickoff && bet.kickoff !== kickoff) return false;
  return true;
}

function quickAddPropNorm(stat) {
  return typeof legUsualNorm === "function" ? legUsualNorm(stat) : String(stat || "").toLowerCase().replace(/\byards\b/g, "yds").replace(/\s+/g, " ").trim();
}

function quickAddPropRare(stat) {
  const text = quickAddPropNorm(stat);
  return /\bqtr\b|\bquarter\b|\bhalf\b/.test(text) || /^(anytime|any time)\s/.test(text) || /^(1st|first|last|second|third|most)\b/.test(text);
}

function quickAddPropMain(person) {
  if (!person || person.kind === "team") return ["moneyline", "spread", "total"];
  const sport = String(quickAdd.sport || person.sport || ((person.bets || []).find((bet) => bet.sport) || {}).sport || "").toUpperCase();
  const usual = typeof legUsualOrder === "function" ? legUsualOrder(person) : [];
  let main = [];
  if (/NHL|HOCKEY/.test(sport)) main = ["shots on goal", "shots", "goals", "assists", "points", "saves", "goals against", "anytime goal scorer"];
  else if (/NBA|NCAAB|WNBA|BASKET/.test(sport)) main = ["points", "rebounds", "assists", "threes", "pts + reb + ast", "steals", "blocks", "pts + reb", "pts + ast", "reb + ast"];
  else if (/MLB|BASEBALL/.test(sport)) main = ["hits", "home runs", "total bases", "rbis", "runs", "strikeouts", "hits + runs + rbis", "pitcher strikeouts"];
  else main = ["passing yds", "passing tds", "rushing yds", "rushing attempts", "receiving yds", "receptions", "touchdowns", "passing + rushing yds", "rushing + receiving yds", "kicking points", "field goals made", "extra points made", "player to record a sack", "tackles"];
  return [...new Set(usual.concat(main))];
}

function quickAddPropCommon(person, stat) {
  const text = quickAddPropNorm(stat);
  const main = quickAddPropMain(person);
  const at = main.findIndex((name) => quickAddPropNorm(name) === text);
  if (at < 0) return false;
  const usual = typeof legUsualOrder === "function" && person.kind !== "team" ? legUsualOrder(person) : [];
  if (usual.some((name) => quickAddPropNorm(name) === text)) return true;
  return !quickAddPropRare(text);
}

function quickAddPropRank(person, stat) {
  const text = quickAddPropNorm(stat);
  const at = quickAddPropMain(person).findIndex((name) => quickAddPropNorm(name) === text);
  return at < 0 ? 99 : at;
}

function quickAddPropSay(stat) {
  const raw = String(stat || "").replace(/\bn\+\b/g, "").replace(/\s+/g, " ").trim();
  return raw.replace(/\b\w/g, (c) => c.toUpperCase()) || "Prop";
}

function quickAddTeamPropKey(bet) {
  const market = String(bet.market || "").trim();
  if (/^moneyline$/i.test(market)) return "Moneyline";
  if (/^spread$/i.test(market)) return "Spread";
  if (/^total$/i.test(market)) return "Total";
  if (/^alternate spread$/i.test(market)) return "Alt spread";
  if (/^alternate total/i.test(market)) return "Alt total";
  return market || "Bet";
}

function quickAddPropList(person, sport, gameKey) {
  if (!person) return [];
  const seen = new Map();
  if (person.kind === "team") {
    (person.bets || []).forEach((bet) => {
      if (!quickAddOnPick(bet, sport, gameKey)) return;
      if (typeof parlayKey === "function" && typeof parlayLeg !== "undefined" && parlayLeg.has(parlayKey(bet))) return;
      const key = quickAddTeamPropKey(bet);
      if (!key) return;
      const had = seen.get(key), rec = quickAddBetRec(bet);
      if (!had) seen.set(key, { label: key, rec });
      else if (rec) had.rec = true;
    });
    const order = ["Moneyline", "Spread", "Total", "Alt spread", "Alt total"];
    return [...seen.entries()].sort((a, b) => (order.indexOf(a[0]) + 1 || 99) - (order.indexOf(b[0]) + 1 || 99) || Number(b[1].rec) - Number(a[1].rec) || a[1].label.localeCompare(b[1].label));
  }
  if (typeof legSwapStat !== "function") return [];
  (person.bets || []).forEach((bet) => {
    if (!quickAddOnPick(bet, sport, gameKey)) return;
    const key = legSwapStat(person, bet);
    if (!key) return;
    const had = seen.get(key), rec = quickAddBetRec(bet);
    if (!had) seen.set(key, { label: quickAddPropSay(key), rec });
    else if (rec) had.rec = true;
  });
  return [...seen.entries()].sort((a, b) => Number(b[1].rec) - Number(a[1].rec) || quickAddPropRank(person, a[0]) - quickAddPropRank(person, b[0]) || a[1].label.localeCompare(b[1].label));
}

function quickAddLineNum(person, bet) {
  return Number((String(bet.label || "").replace(person.name, "").match(/\d+(?:\.\d+)?/) || String(bet.market || "").match(/\d+(?:\.\d+)?/) || [])[0]) || 0;
}

function quickAddValues(person, sport, prop, gameKey) {
  if (!person || !prop) return [];
  const seen = new Set(), rows = [];
  (person.bets || []).forEach((bet) => {
    if (!quickAddOnPick(bet, sport, gameKey)) return;
    const key = person.kind === "team" ? quickAddTeamPropKey(bet) : (typeof legSwapStat === "function" ? legSwapStat(person, bet) : "");
    if (key !== prop) return;
    const id = typeof parlayKey === "function" ? parlayKey(bet) : `${bet.label}|${bet.odds}|${bet.match}`;
    if (seen.has(id)) return;
    seen.add(id);
    const on = typeof parlayKey === "function" && typeof parlayLeg !== "undefined" && parlayLeg.has(id);
    rows.push({ person, bet, under: /\bunder\b/i.test(bet.label || ""), num: quickAddLineNum(person, bet), on });
  });
  const ranked = rows.sort((a, b) => Number(quickAddBetRec(b.bet)) - Number(quickAddBetRec(a.bet)) || a.num - b.num || Number(a.under) - Number(b.under) || Number(a.bet.odds) - Number(b.bet.odds));
  return typeof legDropTwins === "function" ? legDropTwins(ranked, (row) => row.bet) : ranked;
}

function quickAddValueWindow(rows, selected) {
  if (rows.length <= 5) return rows;
  const ladder = rows.map((row, index) => ({ row, index })).sort((a, b) => a.row.num - b.row.num || Number(a.row.under) - Number(b.row.under));
  const keep = new Set();
  const mark = (at) => { for (let i = at - 2; i <= at + 2; i += 1) if (ladder[i]) keep.add(ladder[i].index); };
  let hit = false;
  ladder.forEach((item, at) => {
    const key = typeof parlayKey === "function" ? parlayKey(item.row.bet) : "";
    if (quickAddBetRec(item.row.bet) || (selected && key === selected)) { mark(at); hit = true; }
  });
  if (!hit) mark(Math.floor(ladder.length / 2));
  return rows.filter((_, index) => keep.has(index));
}

function quickAddRecPick(bet) {
  if (!bet) return null;
  const stored = typeof scriptRecAll !== "undefined" ? scriptRecAll.get(`${bet.label}|${bet.market}`) : null;
  const picks = (typeof homeRecs !== "undefined" && homeRecs && homeRecs.picks) || [];
  const pick = picks.find((row) => row && row.label === bet.label && String(row.market || "") === String(bet.market || ""));
  if (!stored && !pick) return null;
  return { odds: bet.odds, label: bet.label, market: bet.market, match: bet.match, ...(pick || {}), ...(stored || {}) };
}

function quickAddValueZoomMap() {
  if (!(quickAdd.valueZoom instanceof Map)) quickAdd.valueZoom = new Map();
  return quickAdd.valueZoom;
}

function quickAddValueNoteWait(wrap, board, person, bet) {
  if (!wrap || wrap.dataset.noteWait) return;
  wrap.dataset.noteWait = "1";
  let tries = 0;
  const wait = setInterval(() => {
    if (!wrap.isConnected || ++tries > 25) {
      clearInterval(wait);
      delete wrap.dataset.noteWait;
      return;
    }
    const level = Number(wrap.dataset.zoom) || 0;
    if (level < 1) return;
    const note = typeof manageLegNote === "function" ? manageLegNote(bet) : null;
    if (!note) return;
    clearInterval(wait);
    delete wrap.dataset.noteWait;
    const more = wrap.querySelector(":scope > .quick-add-value-more");
    if (!more || more.querySelector(".manage-leg-note")) return;
    const mark = more.querySelector(".desk-rec-mark");
    if (mark) mark.before(note);
    else more.append(note);
  }, 200);
}

function quickAddValueActs(board, bet) {
  const acts = document.createElement("div");
  acts.className = "quick-add-acts";
  const put = (fresh) => {
    const key = typeof parlayKey === "function" ? parlayKey(bet) : "";
    if (key) quickAdd.value = key;
    quickAddPut(board, fresh);
  };
  const current = document.createElement("button");
  current.type = "button";
  current.className = "quick-add-go";
  current.textContent = "Add to Current Bet";
  current.addEventListener("click", () => put(false));
  const fresh = document.createElement("button");
  fresh.type = "button";
  fresh.className = "quick-add-go new";
  fresh.textContent = "Add to New Bet";
  fresh.addEventListener("click", () => put(true));
  acts.append(current, fresh);
  return acts;
}

function quickAddValueFill(board, person, bet, wrap, level) {
  const n = Math.max(0, Math.min(2, Math.round(Number(level) || 0)));
  wrap.dataset.zoom = String(n);
  let more = wrap.querySelector(":scope > .quick-add-value-more");
  if (!n) {
    if (more) more.remove();
    return;
  }
  if (!more) {
    more = document.createElement("div");
    more.className = "quick-add-value-more";
    wrap.append(more);
  }
  more.dataset.level = String(n);
  more.replaceChildren();
  const pick = quickAddRecPick(bet);
  if (typeof manageTags === "function") {
    const tags = manageTags([bet]);
    if (tags && !tags.hidden) more.append(tags);
    else if (pick && typeof startRecWhy === "function") {
      const why = startRecWhy(pick);
      if (why) more.append(why);
    }
  } else if (pick && typeof startRecWhy === "function") {
    const why = startRecWhy(pick);
    if (why) more.append(why);
  }
  const needNote = n >= 2 || !more.childElementCount;
  if (needNote) {
    const note = typeof manageLegNote === "function" ? manageLegNote(bet) : null;
    if (note) more.append(note);
    else quickAddValueNoteWait(wrap, board, person, bet);
  }
  if (n >= 2 && typeof manageOddsChart === "function") manageOddsChart(more, [bet], true);
  if (n >= 2 && typeof managePriceCall === "function") {
    const call = managePriceCall(bet);
    if (call) more.append(call);
  }
  more.prepend(quickAddValueActs(board, bet));
}

function quickAddValueSlider(board, person, bet, wrap, key) {
  const bar = document.createElement("label");
  bar.className = "quick-add-zoom";
  const input = document.createElement("input");
  input.type = "range";
  input.min = "0";
  input.max = "2";
  input.step = "1";
  input.className = "quick-add-zoom-range";
  const held = quickAddValueZoomMap().get(key);
  const start = Math.max(0, Math.min(2, Math.round(Number(held) || 0)));
  input.value = String(start);
  input.setAttribute("aria-label", "Show more or less on this value");
  input.setAttribute("aria-valuemin", "0");
  input.setAttribute("aria-valuemax", "2");
  input.setAttribute("aria-valuenow", String(start));
  const apply = (raw) => {
    const next = Math.max(0, Math.min(2, Math.round(Number(raw) || 0)));
    input.value = String(next);
    input.setAttribute("aria-valuenow", String(next));
    quickAddValueZoomMap().set(key, next);
    quickAddValueFill(board, person, bet, wrap, next);
    if (key !== quickAdd.value) return;
    const root = wrap.closest(".quick-add");
    if (!root) return;
    root.querySelectorAll(".quick-add-acts").forEach((node) => {
      if (!node.closest(".quick-add-value")) node.hidden = next > 0;
    });
  };
  bar.addEventListener("pointerdown", (event) => event.stopPropagation());
  input.addEventListener("pointerdown", (event) => event.stopPropagation());
  input.addEventListener("click", (event) => event.stopPropagation());
  input.addEventListener("input", () => apply(input.value));
  input.addEventListener("change", () => apply(input.value));
  bar.append(input);
  if (typeof rowSlide === "function") rowSlide(input);
  if (start) requestAnimationFrame(() => quickAddValueFill(board, person, bet, wrap, start));
  return bar;
}

function quickAddLineButton(person, bet, on, go, board) {
  const price = Number(bet.odds);
  const button = document.createElement("button");
  button.type = "button";
  button.className = `quick-add-line${on ? " on" : ""}${quickAddBetRec(bet) ? " rec" : ""}`;
  button.setAttribute("aria-pressed", String(!!on));
  const what = person.kind === "team"
    ? (typeof legGameWhat === "function" ? legGameWhat(bet) : bet.label)
    : (typeof legSwapWhat === "function" ? legSwapWhat(person, bet) : bet.label);
  const cash = typeof findCash === "function" ? findCash(price) : "";
  const inner = document.createElement("span");
  inner.className = "quick-add-line-in";
  inner.innerHTML = [
    `<i class="px">${esc(price > 0 ? `+${price}` : String(price))}</i>`,
    typeof findPct === "function" && findPct(price) && `<i class="pct">${esc(findPct(price))}</i>`,
    cash && `<i class="pay">${esc(`$5 profits ${cash}`)}</i>`,
    `<i class="prop">${esc(what)}</i>`,
  ].filter(Boolean).join("");
  button.append(inner);
  const pick = quickAddRecPick(bet);
  if (pick && typeof scriptKindTag === "function") {
    const good = pick.tier === "good";
    const pill = document.createElement("i");
    pill.className = `find-rec-pill${good ? " good" : ""}`;
    pill.textContent = good ? "Good bet" : "Recommended";
    if (typeof scriptKindSay === "function") pill.title = scriptKindSay(pick).tip;
    inner.append(pill);
    const hold = document.createElement("span");
    hold.innerHTML = [
      scriptKindTag(pick),
      typeof scriptRoleTag === "function" ? scriptRoleTag(pick) : "",
      typeof scriptCushionTag === "function" ? scriptCushionTag(pick) : "",
      typeof scriptGoldenTag === "function" ? scriptGoldenTag(pick) : "",
    ].filter(Boolean).join("");
    [...hold.children].forEach((node) => inner.append(node));
  } else {
    const rec = typeof scriptRecPill === "function" && scriptRecPill(bet);
    if (rec) inner.append(rec);
    else if (quickAddBetRec(bet)) {
      const pill = document.createElement("i");
      pill.className = "find-rec-pill";
      pill.textContent = "Recommended";
      inner.append(pill);
    }
  }
  if (bet.sport === "NBA" && person.kind !== "team" && typeof proofOf === "function" && typeof proofPill === "function") {
    const tip = proofOf(person.name, bet.market, bet.label, bet.odds);
    if (tip) inner.append(proofPill(tip));
  }
  const held = typeof parlayKey === "function" && typeof parlayLeg !== "undefined" && parlayLeg.has(typeof parlayKey === "function" ? parlayKey(bet) : "");
  if (held) {
    const pill = document.createElement("i");
    pill.className = "quick-add-held";
    pill.textContent = "On the bet";
    inner.append(pill);
  }
  button.addEventListener("click", go);
  const key = typeof parlayKey === "function" ? parlayKey(bet) : `${bet.label}|${bet.market}|${bet.odds}`;
  const wrap = document.createElement("div");
  wrap.className = `quick-add-value${on ? " on" : ""}${quickAddBetRec(bet) ? " rec" : ""}`;
  wrap.dataset.key = key;
  const row = document.createElement("div");
  row.className = "quick-add-value-row";
  row.append(button, quickAddValueSlider(board, person, bet, wrap, key));
  wrap.append(row);
  return wrap;
}

function quickAddChip(label, on, go, opts) {
  const chip = document.createElement("button");
  chip.type = "button";
  chip.className = `quick-add-chip${on ? " on" : ""}${opts && opts.rec ? " rec" : ""}`;
  chip.setAttribute("aria-pressed", String(!!on));
  if (opts && opts.html) chip.innerHTML = opts.html;
  else chip.textContent = label;
  if (opts && opts.rec) {
    const tag = document.createElement("i");
    tag.className = "qa-rec";
    const n = Number(opts.recs) || 0;
    if (n) tag.textContent = String(n);
    tag.title = n ? `${n} recommended` : "Recommended";
    tag.setAttribute("aria-label", tag.title);
    chip.append(tag);
  }
  chip.addEventListener("click", go);
  return chip;
}

function quickAddStep(title, nodes, key) {
  const step = document.createElement("div");
  step.className = "quick-add-step";
  if (key) step.dataset.quick = key;
  const head = document.createElement("b");
  head.textContent = title;
  const row = document.createElement("div");
  row.className = "quick-add-picks";
  row.append(...nodes);
  step.append(head, row);
  return step;
}

function quickAddReveal(box) {
  if (!box || !box.isConnected) return;
  const picking = !!(quickAdd.player || quickAdd.prop || quickAdd.value);
  if (!picking && box.querySelector(".find-shot-keep, .find-shot-wait, .find-shot-odds")) return;
  const tip = box.querySelector(quickAdd.value ? ".quick-add-acts" : quickAdd.prop ? "[data-quick='value']" : quickAdd.player ? "[data-quick='prop']" : quickAdd.sport ? "[data-quick='who']" : "[data-quick='league']") || box;
  const glass = document.getElementById("desk-glass-in");
  const go = () => {
    if (!tip.isConnected) return;
    if (picking) {
      const rect = tip.getBoundingClientRect();
      const viewH = window.innerHeight || document.documentElement.clientHeight;
      if (rect.bottom < 80 || rect.top > viewH - 140) {
        tip.scrollIntoView({ block: "start", behavior: "smooth" });
        return;
      }
    }
    if (!glass || !glass.contains(tip)) {
      tip.scrollIntoView({ block: "nearest", behavior: "smooth" });
      return;
    }
    const tray = document.querySelector("#desk-glass-in .find-board > .find-tray:not([hidden])");
    const inTray = !!(tray && tray.contains(tip));
    // Tip lives in the sticky tray — scrolling glass for "above cover" yanks the page up.
    if (inTray) {
      const room = glass.getBoundingClientRect().bottom - 16;
      const tipRect = tip.getBoundingClientRect();
      if (tipRect.bottom <= room) return;
      glass.scrollTo({ top: glass.scrollTop + (tipRect.bottom - room), behavior: "smooth" });
      return;
    }
    const shown = tray && tray.getClientRects().length;
    const cover = (shown ? tray.getBoundingClientRect().bottom : glass.getBoundingClientRect().top) + 8;
    const tipRect = tip.getBoundingClientRect();
    const room = glass.getBoundingClientRect().bottom - 16;
    let delta = 0;
    if (tipRect.bottom > room) {
      const clear = room - cover;
      delta = tipRect.height > clear ? tipRect.top - cover : tipRect.bottom - room;
    } else if (tipRect.top < cover) {
      delta = tipRect.top - cover;
    }
    if (Math.abs(delta) < 4) return;
    glass.scrollTo({ top: glass.scrollTop + delta, behavior: "smooth" });
  };
  requestAnimationFrame(() => requestAnimationFrame(go));
}

function quickAddLive(game) {
  if (game && (game.final || game.live)) return true;
  const kick = Date.parse((game && game.kickoff) || "");
  return Number.isFinite(kick) && kick <= Date.now();
}

function quickAddLiveProps(person, sport) {
  const ball = /NFL|NCAAF|FOOTBALL/i.test(sport || "") ? "NFL" : /NBA|NCAAB|BASKET/i.test(sport || "") ? "NBA" : /NHL|HOCKEY/i.test(sport || "") ? "NHL" : "NFL";
  if (ball === "NBA") return [["Points", "points"], ["Rebounds", "rebounds"], ["Assists", "assists"], ["Threes", "threes"], ["Pts + Reb + Ast", "pts + reb + ast"]];
  if (ball === "NHL") return [["Shots", "shots"], ["Goals", "goals"], ["Assists", "assists"], ["Points", "points"]];
  const nfl = [["Anytime TD", "any time touchdown"], ["Rushing yards", "rushing yards"], ["Receptions", "receptions"], ["Receiving yards", "receiving yards"], ["Rushing attempts", "rushing attempts"], ["Passing yards", "passing yards"], ["Passing TDs", "passing td"]];
  const pos = String(quickAddPersonPos(person) || "").toUpperCase();
  const first = /QB/.test(pos) ? ["Passing yards", "Passing TDs", "Rushing yards", "Anytime TD"] : /RB|FB/.test(pos) ? ["Anytime TD", "Rushing yards", "Receptions", "Receiving yards", "Rushing attempts"] : /WR|TE/.test(pos) ? ["Anytime TD", "Receptions", "Receiving yards"] : [];
  if (!first.length) return nfl;
  const want = new Set(first);
  const rank = new Map(first.map((name, index) => [name, index]));
  return nfl.filter((row) => want.has(row[0])).sort((a, b) => rank.get(a[0]) - rank.get(b[0]));
}

function quickAddHistoryProp(name, said, fallback) {
  const raw = String(said || "").trim();
  if (!raw) return fallback;
  const who = String(name || "").trim();
  const rest = who && raw.toLowerCase().startsWith(who.toLowerCase()) ? raw.slice(who.length).replace(/^[\s:—-]+/, "").trim() : raw;
  return rest || fallback;
}

function quickAddLastPrice(name, market, match) {
  const q = new URLSearchParams({ label: name || "", market: market || "", match: match || "", latest: "1" });
  return fetch(`/api/price-history?${q}`, { credentials: "same-origin" }).then((res) => (res.ok ? res.json() : { series: [] })).then((data) => {
    const last = ((data && data.series) || []).slice(-1)[0];
    const odds = Number(last && last.odds);
    return { odds: Number.isFinite(odds) && odds ? odds : 0, said: (data && data.said) || "" };
  }).catch(() => ({ odds: 0, said: "" }));
}

function quickAddShowAdded(bet) {
  const glass = document.getElementById("desk-glass-in");
  const key = bet && typeof parlayKey === "function" ? parlayKey(bet) : "";
  const line = key && [...document.querySelectorAll(".manage-board .find-chose")].find((node) => node.dataset.key === key);
  const target = line || document.querySelector(".manage-card.on") || document.querySelector("#desk-glass-in .find-saved");
  if (!target) return;
  const go = () => {
    if (!target.isConnected) return;
    if (!glass || !glass.contains(target)) {
      target.scrollIntoView({ block: "start", behavior: "smooth" });
      return;
    }
    const top = glass.scrollTop + target.getBoundingClientRect().top - glass.getBoundingClientRect().top - 16;
    glass.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  };
  requestAnimationFrame(() => requestAnimationFrame(go));
}

function quickAddLock(person, game, said, odds, fresh) {
  const name = person && person.name ? String(person.name).trim() : "";
  if (!name || !said || !Number.isFinite(odds) || !odds || typeof parlayLeg === "undefined" || typeof parlayKey !== "function") return false;
  if (fresh && parlayLeg.size && typeof saveNew === "function") saveNew();
  else if (!fresh && typeof betCurrentOpen === "function") betCurrentOpen();
  const label = said.toLowerCase().startsWith(name.toLowerCase()) ? said : `${name} ${said}`;
  const bet = { label, market: said, odds, match: (game && game.match) || "", kickoff: (game && game.kickoff) || "", sport: (game && game.sport) || "" };
  const id = parlayKey(bet);
  if (parlayLeg.has(id) || parlayLeg.size >= 8) return false;
  if (typeof parlayPick !== "undefined" && person.key && !parlayPick.has(person.key) && parlayPick.size < 8) parlayPick.set(person.key, person);
  if (typeof legOwner !== "undefined") legOwner.set(id, name);
  if (typeof trayLockHold === "function") trayLockHold(id);
  parlayLeg.set(id, bet);
  if (typeof paintParlay === "function") paintParlay();
  quickAddStay();
  quickAddShowAdded(bet);
  return true;
}

function quickAddLiveForm(person, game) {
  const form = document.createElement("form");
  form.className = "quick-add-live";
  const who = document.createElement("input");
  who.name = "player";
  who.placeholder = "Player";
  who.setAttribute("aria-label", "Player");
  if (person && person.name) who.value = person.name;
  const showWho = !person || person.past || !person.name;
  const picks = document.createElement("div");
  picks.className = "quick-add-picks";
  const prop = document.createElement("input");
  prop.name = "prop";
  prop.placeholder = "Prop you bet";
  prop.setAttribute("aria-label", "Prop you bet");
  const oddsBox = document.createElement("input");
  oddsBox.name = "odds";
  oddsBox.placeholder = "-360";
  oddsBox.setAttribute("aria-label", "The price you got");
  oddsBox.inputMode = "decimal";
  let pending = null;
  let picked = "";
  const sport = (game && game.sport) || (typeof quickAdd !== "undefined" && quickAdd.sport) || "";
  quickAddLiveProps(person, sport).forEach(([label, market]) => {
    const chip = quickAddChip(label, false, () => {
      [...picks.children].forEach((node) => { node.classList.remove("on"); node.setAttribute("aria-pressed", "false"); });
      chip.classList.add("on");
      chip.setAttribute("aria-pressed", "true");
      picked = label;
      prop.value = label;
      oddsBox.value = "";
      oddsBox.placeholder = "Looking up the price.";
      const name = (who.value || (person && person.name) || "").trim();
      const ticket = quickAddLastPrice(name, market, game && game.match);
      pending = ticket;
      ticket.then((row) => {
        if (pending !== ticket || picked !== label) return;
        oddsBox.placeholder = "Price";
        if (row.odds && !oddsBox.value.trim()) oddsBox.value = row.odds > 0 ? `+${row.odds}` : String(row.odds);
        const next = quickAddHistoryProp(name, row.said, label);
        if (next && prop.value === label) prop.value = next;
      });
    });
    picks.append(chip);
  });
  const acts = document.createElement("div");
  acts.className = "quick-add-acts";
  const add = (label, fresh, extra) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `quick-add-go${extra || ""}`;
    button.textContent = label;
    button.addEventListener("click", async () => {
      if (form.dataset.busy === "1") return;
      form.dataset.busy = "1";
      try {
        if (pending && !String(oddsBox.value).trim()) await pending;
        const name = who.value.trim();
        const said = prop.value.trim();
        const odds = Number(String(oddsBox.value).trim().replace(/^\+/, ""));
        const whoPerson = name ? { ...(person || {}), name, key: (person && person.key) || name.toLowerCase(), kind: "player", bets: (person && person.bets) || [] } : person;
        if (!quickAddLock(whoPerson, game, said, odds, fresh)) return;
      } finally {
        delete form.dataset.busy;
      }
    });
    return button;
  };
  acts.append(add("Add to New Bet", true, ""), add("Add to Current Bet", false, " new"));
  form.append(...(showWho ? [who] : []), picks, prop, oddsBox, acts);
  form.addEventListener("submit", (event) => event.preventDefault());
  return form;
}

function quickAddPut(board, fresh) {
  const people = quickAddPeople(board), person = quickAddPerson(people);
  const bet = person && (person.bets || []).find((row) => typeof parlayKey === "function" && parlayKey(row) === quickAdd.value);
  if (!person || !bet) return;
  if (fresh && typeof parlayLeg !== "undefined" && parlayLeg.size && typeof saveNew === "function") saveNew();
  else if (!fresh && typeof betCurrentOpen === "function") betCurrentOpen();
  if (typeof parlayKey === "function" && typeof parlayLeg !== "undefined" && (parlayLeg.has(parlayKey(bet)) || parlayLeg.size >= 8)) return;
  if (person.kind === "player" && quickAdd.side && !person.team) person.team = quickAdd.side;
  if (person.kind === "player" && person.team && typeof clubOf !== "undefined") {
    const bare = quickAddBare(person.name);
    if (bare) clubOf.set(bare, person.team);
    if (typeof clubRemember === "function") clubRemember();
  }
  if (typeof legSwapAdd === "function") legSwapAdd(person.kind === "player" ? person : null, bet);
  else {
    parlayLeg.set(parlayKey(bet), bet);
    if (person.kind === "player" && !parlayPick.has(person.key) && parlayPick.size < 8) parlayPick.set(person.key, person);
    if (typeof paintParlay === "function") paintParlay();
  }
  quickAddFoldValue(bet);
  return bet;
}

function quickAddStay() {
  document.querySelectorAll("#desk-glass-in .find-start").forEach((node) => {
    node.hidden = false;
    node.classList.add("find-start-open");
  });
}

function quickAddRefresh() {
  document.querySelectorAll(".manage-add .quick-add, .find-new.on .quick-add, .find-start .quick-add").forEach((node) => {
    const board = node.closest(".find-board") || document.querySelector("#desk-glass-in .find-board");
    if (!board || !node.parentNode) return;
    const next = quickAddBox(board);
    if (node.classList.contains("quick-add-leg")) next.classList.add("quick-add-leg");
    const shot = node.querySelector(":scope > .find-shot-row");
    const shotLive = node.querySelector(":scope > .find-shot-live");
    node.replaceWith(next);
    const shotHead = next.querySelector(".quick-add-head");
    if (shotHead && shotLive) shotHead.after(shotLive);
    if (shotHead && shot) (shotLive && shotLive.isConnected ? shotLive : shotHead).after(shot);
  });
}

function quickAddPutMany(board, fresh) {
  if (!(quickAdd.tdPicked instanceof Map) || !quickAdd.tdPicked.size) return;
  const hits = [...quickAdd.tdPicked.values()];
  if (fresh && typeof parlayLeg !== "undefined" && parlayLeg.size && typeof saveNew === "function") saveNew();
  else if (!fresh && typeof betCurrentOpen === "function") betCurrentOpen();
  let last = null, n = 0;
  hits.forEach(({ person, bet }) => {
    if (!person || !bet || typeof parlayLeg === "undefined" || parlayLeg.size >= 8) return;
    if (typeof parlayKey === "function" && parlayLeg.has(parlayKey(bet))) return;
    if (person.kind === "player" && person.team && typeof clubOf !== "undefined") {
      const bare = quickAddBare(person.name);
      if (bare) clubOf.set(bare, person.team);
      if (typeof clubRemember === "function") clubRemember();
    }
    if (typeof legSwapAdd === "function") legSwapAdd(person.kind === "player" ? person : null, bet);
    else {
      parlayLeg.set(parlayKey(bet), bet);
      if (person.kind === "player" && !parlayPick.has(person.key) && parlayPick.size < 8) parlayPick.set(person.key, person);
      if (typeof paintParlay === "function") paintParlay();
    }
    last = bet;
    n += 1;
  });
  quickAdd.tdPick = false;
  quickAdd.tdPicked = new Map();
  quickAdd.player = "";
  if (last) quickAddFoldValue(last, n > 1 ? `${n} anytime TDs` : "");
}

function quickAddFoldValue(bet, note) {
  quickAdd.prop = "";
  quickAdd.value = "";
  quickAdd.added = note || (bet && bet.label) || "";
  quickAdd.addedFlash = true;
  quickAddStay();
  document.querySelectorAll(".manage-add .quick-add, .find-new.on .quick-add, .find-start .quick-add").forEach((node) => {
    const board = node.closest(".find-board") || document.querySelector("#desk-glass-in .find-board");
    if (!board || !node.parentNode) return;
    const next = quickAddBox(board);
    if (node.classList.contains("quick-add-leg")) next.classList.add("quick-add-leg");
    node.replaceWith(next);
    quickAddReveal(next);
  });
}

function quickAddTdRows(people) {
  const shot = (price) => (price < 0 ? Math.abs(price) / (Math.abs(price) + 100) : 100 / (price + 100));
  const rows = new Map();
  (people || []).forEach((person) => {
    if (!person || person.kind === "team") return;
    (person.bets || []).forEach((bet) => {
      if (String(bet.sport || "").toUpperCase() !== "NFL") return;
      if (!/any\s*time touchdown scorer/i.test(String(bet.market || ""))) return;
      const odds = Number(bet.odds);
      if (!odds) return;
      const chance = shot(odds);
      const id = person.key || person.name;
      const had = rows.get(id);
      if (!had || chance > had.chance) rows.set(id, { person, bet, chance, odds });
    });
  });
  return [...rows.values()].sort((a, b) => b.chance - a.chance || String(a.person.name).localeCompare(String(b.person.name)));
}

function quickAddTdButton(row, on, go) {
  const price = row.odds;
  const button = document.createElement("button");
  button.type = "button";
  button.className = `quick-add-line${on ? " on" : ""}`;
  button.setAttribute("aria-pressed", String(!!on));
  const game = { match: row.bet.match, kickoff: row.bet.kickoff, sport: "NFL" };
  const side = quickAddResolveSide(row.person, game, "NFL", row.people);
  const cash = typeof findCash === "function" ? findCash(price) : "";
  const short = typeof gameShort === "function" ? gameShort(row.bet.match) : row.bet.match;
  const inner = document.createElement("span");
  inner.className = "quick-add-line-in";
  inner.innerHTML = [
    side && quickAddLogoImg(side),
    `<i class="who">${esc(row.person.name)}</i>`,
    `<i class="px">${esc(price > 0 ? `+${price}` : String(price))}</i>`,
    typeof findPct === "function" && findPct(price) && `<i class="pct">${esc(findPct(price))}</i>`,
    cash && `<i class="pay">${esc(`$5 profits ${cash}`)}</i>`,
    short && `<i class="prop">${esc(short)}</i>`,
  ].filter(Boolean).join("");
  button.append(inner);
  button.addEventListener("click", () => go(side));
  return button;
}

function quickAddTdStep(people, board, paint) {
  if (typeof teamTd === "function" && people && !people.tdBook) teamTd(people, "", "", "");
  if (!(quickAdd.tdPicked instanceof Map)) quickAdd.tdPicked = new Map();
  const step = document.createElement("div");
  step.className = `quick-add-step${quickAdd.tdPick ? " quick-add-td-picking" : ""}`;
  step.dataset.quick = "td";
  const head = document.createElement("b");
  head.textContent = "Anytime TD";
  const tools = document.createElement("div");
  tools.className = "quick-add-td-tools";
  const pickBtn = document.createElement("button");
  pickBtn.type = "button";
  pickBtn.className = `quick-add-td-select${quickAdd.tdPick ? " on" : ""}`;
  pickBtn.textContent = quickAdd.tdPick ? "Cancel" : "Select multiple";
  const search = document.createElement("input");
  search.type = "search";
  search.className = "quick-add-search";
  search.placeholder = "Type a player";
  search.value = quickAdd.q;
  search.addEventListener("input", () => { quickAdd.q = search.value; paint(search.selectionStart == null ? 0 : search.selectionStart); });
  const q = quickAdd.q.trim().toLowerCase();
  const rows = quickAddTdRows(people).filter((row) => !q || String(row.person.name).toLowerCase().includes(q));
  rows.forEach((row) => { row.people = people; });
  const lines = document.createElement("div");
  lines.className = "quick-add-lines";
  const acts = document.createElement("div");
  acts.className = "quick-add-acts";
  const current = document.createElement("button");
  current.type = "button";
  current.className = "quick-add-go";
  current.textContent = "Add to Current Bet";
  const fresh = document.createElement("button");
  fresh.type = "button";
  fresh.className = "quick-add-go new";
  fresh.textContent = "Add to New Bet";
  const syncPick = () => {
    const n = quickAdd.tdPicked.size;
    step.classList.toggle("quick-add-td-picking", !!quickAdd.tdPick);
    pickBtn.textContent = quickAdd.tdPick ? "Cancel" : "Select multiple";
    pickBtn.classList.toggle("on", !!quickAdd.tdPick);
    acts.hidden = quickAdd.tdPick ? n < 2 : !quickAdd.value;
    current.disabled = quickAdd.tdPick && n < 2;
    fresh.disabled = quickAdd.tdPick && n < 2;
    lines.querySelectorAll(".td-pick").forEach((box) => {
      const key = box.dataset.key || "";
      box.checked = !!(key && quickAdd.tdPicked.has(key));
      const line = box.parentNode && box.parentNode.querySelector(".quick-add-line");
      if (line) {
        const on = quickAdd.tdPick ? box.checked : (!!key && quickAdd.value === key);
        line.classList.toggle("on", on);
        line.setAttribute("aria-pressed", String(on));
      }
    });
  };
  const togglePick = (row, key, check) => {
    if (!key) return;
    if (quickAdd.tdPicked.has(key)) quickAdd.tdPicked.delete(key);
    else if (quickAdd.tdPicked.size < 8) quickAdd.tdPicked.set(key, { person: row.person, bet: row.bet });
    if (check) check.checked = quickAdd.tdPicked.has(key);
    syncPick();
  };
  pickBtn.addEventListener("click", () => {
    quickAdd.tdPick = !quickAdd.tdPick;
    if (!quickAdd.tdPick) quickAdd.tdPicked.clear();
    quickAdd.player = "";
    quickAdd.prop = "";
    quickAdd.value = "";
    syncPick();
  });
  current.addEventListener("click", () => { if (quickAdd.tdPick) quickAddPutMany(board, false); else quickAddPut(board, false); });
  fresh.addEventListener("click", () => { if (quickAdd.tdPick) quickAddPutMany(board, true); else quickAddPut(board, true); });
  tools.append(pickBtn);
  acts.append(current, fresh);
  if (!rows.length) {
    const none = document.createElement("p");
    none.className = "quick-add-none";
    none.textContent = q ? "No one by that name." : "No anytime touchdowns posted.";
    lines.append(none);
  } else {
    rows.forEach((row) => {
      const key = typeof parlayKey === "function" ? parlayKey(row.bet) : "";
      const wrap = document.createElement("div");
      wrap.className = "quick-add-td-pick";
      const check = document.createElement("input");
      check.type = "checkbox";
      check.className = "td-pick";
      check.dataset.key = key;
      check.checked = !!(key && quickAdd.tdPicked.has(key));
      check.setAttribute("aria-label", `Select ${row.person.name}`);
      check.addEventListener("click", (event) => event.stopPropagation());
      check.addEventListener("change", () => {
        if (check.checked) {
          if (quickAdd.tdPicked.size >= 8 && !quickAdd.tdPicked.has(key)) { check.checked = false; return; }
          if (key) quickAdd.tdPicked.set(key, { person: row.person, bet: row.bet });
        } else if (key) quickAdd.tdPicked.delete(key);
        syncPick();
      });
      const on = quickAdd.tdPick ? check.checked : (!!key && quickAdd.value === key);
      wrap.append(check, quickAddTdButton(row, on, (side) => {
        if (quickAdd.tdPick) { togglePick(row, key, check); return; }
        quickAdd.player = row.person.key || "";
        quickAdd.side = side || "";
        quickAdd.prop = "touchdowns";
        quickAdd.value = key;
        quickAdd.team = "";
        paint();
      }));
      lines.append(wrap);
    });
  }
  step.append(head, tools, search, lines);
  if (quickAdd.added && !quickAdd.value && !quickAdd.tdPick) {
    const note = document.createElement("p");
    note.className = quickAdd.addedFlash ? "quick-add-added find-flash" : "quick-add-added";
    quickAdd.addedFlash = false;
    note.textContent = /anytime TDs$/.test(quickAdd.added) ? `${quickAdd.added} are on the bet. Pick the next leg.` : `${quickAdd.added} is on the bet. Pick the next leg.`;
    step.insertBefore(note, lines);
  }
  step.append(acts);
  syncPick();
  return step;
}

function quickAddBox(board) {
  const box = document.createElement("div");
  box.className = "quick-add";
  const head = document.createElement("div");
  head.className = "quick-add-head";
  head.innerHTML = `<b>Quick add</b><span>When → league → game → team or player → prop → value</span>`;
  box.append(head);

  const paint = (focusSearch) => {
    const keep = typeof focusSearch === "number" ? focusSearch : null;
    const glass = document.getElementById("desk-glass-in");
    const hold = keep != null && glass ? glass.scrollTop : null;
    const pageHold = keep != null ? window.scrollY : null;
    const stay = () => {
      if (glass && hold != null) glass.scrollTop = hold;
      if (pageHold != null) window.scrollTo(0, pageHold);
    };
    // The second roster arrives after the first one already replaced this box.
    const targets = box.isConnected ? [box] : [...document.querySelectorAll(".manage-add .quick-add, .find-new.on .quick-add, .find-start .quick-add")];
    targets.forEach((live) => {
      if (!live.parentNode) return;
      const host = live.closest(".find-board") || board;
      const next = quickAddBox(host);
      const shot = live.querySelector(":scope > .find-shot-row");
      const shotLive = live.querySelector(":scope > .find-shot-live");
      const leg = live.classList.contains("quick-add-leg");
      live.replaceWith(next);
      if (leg) next.classList.add("quick-add-leg");
      const shotHead = next.querySelector(".quick-add-head");
      if (shotHead && shotLive) shotHead.after(shotLive);
      if (shotHead && shot) (shotLive && shotLive.isConnected ? shotLive : shotHead).after(shot);
      if (typeof betShotMount === "function") betShotMount();
      if (keep != null) {
        const field = next.querySelector(".quick-add-search");
        if (field) {
          field.focus();
          try { field.setSelectionRange(keep, keep); } catch (error) {}
        }
        stay();
        requestAnimationFrame(stay);
        return;
      }
      quickAddReveal(next);
    });
  };

  if (!QUICK_WHEN.some(([id]) => id === quickAdd.when)) quickAdd.when = "next";
  box.append(quickAddStep("When", QUICK_WHEN.map(([id, label]) => quickAddChip(label, quickAdd.when === id, () => {
    if (quickAdd.when === id) return;
    quickAdd.when = id;
    quickAddReset({ when: true });
    if (board) board.quickWeek = "";
    paint();
  })), "when"));

  if (quickAddPullWeek(board, paint)) {
    const wait = document.createElement("p");
    wait.className = "quick-add-none";
    wait.textContent = "Looking up the board.";
    box.append(wait);
    return box;
  }
  if (board && board.quickWeek === "miss" && (quickAdd.when === "tomorrow" || quickAdd.when === "week")) {
    const wait = document.createElement("p");
    wait.className = "quick-add-none";
    wait.textContent = "Could not load the rest of the week.";
    box.append(wait);
    return box;
  }

  const all = quickAddPeople(board);
  const seeking = !!(quickAdd.q.trim() || quickAdd.player);
  const people = seeking ? all : quickAddScope(all, quickAdd.when);
  const doneGames = quickAdd.when === "done" ? quickAddDoneList("") : [];
  const liveGames = quickAdd.when === "live" && typeof startGamesFor === "function" ? startGamesFor("live") : [];
  const posted = doneGames.length ? doneGames : liveGames;
  const sports = posted.length && !seeking ? [...new Set(posted.map((game) => game.sport).filter(Boolean))].sort() : quickAddSports(seeking ? all : people);
  if (!sports.length) {
    const none = document.createElement("p");
    none.className = "quick-add-none";
    const span = quickAddSpan(quickAdd.when);
    const loaded = !!(all.length || (typeof findParts !== "undefined" && findParts[span] && findParts[span].data));
    none.textContent = !loaded
      ? "Looking up the board."
      : "No games on the board.";
    box.append(none);
    return box;
  }
  if (quickAdd.sport && !sports.includes(quickAdd.sport) && !seeking) quickAddReset({ when: true });

  const clearWho = () => {
    quickAdd.team = "";
    quickAdd.side = "";
    quickAdd.player = "";
    quickAdd.prop = "";
    quickAdd.value = "";
    quickAdd.q = "";
  };
  const league = quickAddStep("League", [
    quickAddChip("All", !quickAdd.sport, () => { quickAdd.sport = ""; quickAdd.td = false; clearWho(); paint(); }),
    ...sports.map((sport) => quickAddChip(sport, quickAdd.sport === sport, () => {
      quickAdd.sport = sport;
      if (sport !== "NFL") quickAdd.td = false;
      clearWho();
      paint();
    })),
  ], "league");
  if (quickAdd.sport === "NFL") {
    const tdRow = document.createElement("div");
    tdRow.className = "quick-add-picks quick-add-td-go";
    tdRow.append(quickAddChip("Anytime TDs", !!quickAdd.td, () => {
      quickAdd.td = !quickAdd.td;
      quickAdd.tdPick = false;
      quickAdd.tdPicked = new Map();
      clearWho();
      paint();
    }));
    league.append(tdRow);
  }
  box.append(league);

  const games = quickAddGames(people, quickAdd.sport, quickAdd.when);
  const game = games.find((row) => quickAddGameKey(row) === quickAdd.team) || null;
  if (quickAdd.side && game) {
    const sides = String(game.match || "").split(/\s+@\s+/).map((side) => side.trim());
    if (!sides.some((side) => quickAddClubMatch(side, quickAdd.side) || quickAddFold(side) === quickAddFold(quickAdd.side))) quickAdd.side = "";
  } else if (quickAdd.side && !game) quickAdd.side = "";
  if (quickAdd.sport !== "NFL") {
    quickAdd.td = false;
    quickAdd.tdPick = false;
    quickAdd.tdPicked = new Map();
  }
  if (quickAdd.td) {
    box.append(quickAddTdStep(seeking ? all : people, board, paint));
    return box;
  }

  const who = document.createElement("div");
  who.className = "quick-add-step";
  who.dataset.quick = "who";
  const whoHead = document.createElement("b");
  whoHead.textContent = quickAdd.team ? "Team or player" : "Game or player";
  const search = document.createElement("input");
  search.type = "search";
  search.className = "quick-add-search";
  search.placeholder = quickAdd.team ? "Filter teams or players" : "Type a player, or pick a game";
  search.value = quickAdd.q;
  search.addEventListener("input", () => { quickAdd.q = search.value; paint(search.selectionStart == null ? 0 : search.selectionStart); });
  const hide = document.createElement("label");
  hide.className = "quick-add-hide";
  const hideBox = document.createElement("input");
  hideBox.type = "checkbox";
  hideBox.checked = quickAddHideDef;
  hideBox.addEventListener("change", () => {
    quickAddHideDef = hideBox.checked;
    try { localStorage.setItem("quickAddHideDef", hideBox.checked ? "1" : "0"); } catch (error) {}
    paint();
  });
  hide.append(hideBox, " Exclude defense");
  const picks = document.createElement("div");
  picks.className = "quick-add-picks";
  if (!quickAdd.team && !quickAdd.q.trim()) {
    games.map((row) => ({ row, recs: quickAddGameRecs(people, row, quickAdd.sport) }))
      .sort((a, b) => Number(b.recs > 0) - Number(a.recs > 0))
      .forEach(({ row, recs }) => {
        picks.append(quickAddChip(quickAddGameSay(row), false, () => {
          quickAdd.team = quickAddGameKey(row);
          quickAdd.side = "";
          quickAdd.player = "";
          quickAdd.prop = "";
          quickAdd.value = "";
          quickAdd.q = "";
          paint();
        }, { html: quickAddGameHtml(row), rec: recs > 0, recs }));
      });
  }
  if (quickAdd.team) {
    picks.append(quickAddChip(`◂ ${game ? quickAddGameSay(game) : "Games"}`, false, () => {
      quickAdd.team = "";
      quickAdd.side = "";
      quickAdd.player = "";
      quickAdd.prop = "";
      quickAdd.value = "";
      paint();
    }, game ? { html: `◂ ${quickAddGameHtml(game)}` } : null));
    quickAddLoadRosters(game, quickAdd.sport, paint);
  }
  const playerCap = quickAdd.team ? 160 : (quickAdd.q.trim() ? 60 : 24);
  const splitTeams = !!(quickAdd.team && game && game.match);
  // Games only, until a game is picked or a name is typed.
  const listed = !quickAdd.team && !quickAdd.q.trim() ? [] : quickAddPlayers(people, quickAdd.q.trim() ? "" : quickAdd.sport, quickAdd.team, game, splitTeams);
  const past = (quickAdd.when === "done" || quickAdd.when === "live") && game ? quickAddPastPeople(game, quickAdd.sport, listed) : [];
  const players = listed.concat(past).slice(0, playerCap);
  if (splitTeams) {
    const sides = quickAddGameSides(game);
    const teams = quickAddTeams(people, quickAdd.sport, quickAdd.team);
    if (typeof teamTd === "function" && people && !people.tdBook) teamTd(people, "", game.match, game.kickoff || "");
    const bySide = new Map(sides.map((side) => [side, []]));
    // A player with a price stays on the card even when the roster has not pinned his team yet.
    const loose = [];
    players.forEach((person) => {
      const side = quickAddResolveSide(person, game, quickAdd.sport, people);
      if (side && bySide.has(side)) bySide.get(side).push(person);
      else loose.push(person);
    });
    sides.forEach((side) => {
      const card = document.createElement("div");
      card.className = "quick-add-team-card";
      const teamPerson = teams.find((person) => quickAddClubMatch(side, person.name) || quickAddFold(side) === quickAddFold(person.name));
      const on = !!(quickAdd.side && (quickAddClubMatch(side, quickAdd.side) || quickAddFold(side) === quickAddFold(quickAdd.side)));
      const teamChip = quickAddChip(side, on, () => {
        if (on) {
          quickAdd.side = "";
          if (teamPerson && quickAdd.player === teamPerson.key) quickAddPick("");
        } else quickAddPick(teamPerson ? teamPerson.key : quickAdd.player, side);
        paint();
      }, {
        rec: teamPerson ? quickAddPersonRec(teamPerson, quickAdd.sport, quickAdd.team) : quickAddGameRec(people, game, quickAdd.sport),
        html: `${quickAddLogoImg(side)}<span>${esc(side)}</span>`,
      });
      card.append(teamChip);
      const row = document.createElement("div");
      row.className = "quick-add-team-picks";
      const sidePlayers = (bySide.get(side) || []).slice().sort((a, b) => Number(quickAddPersonRec(b, quickAdd.sport, quickAdd.team)) - Number(quickAddPersonRec(a, quickAdd.sport, quickAdd.team)) || a.name.localeCompare(b.name));
      sidePlayers.forEach((person) => {
        if (quickAddHideDef && quickAddIsDefense(person)) return;
        const rec = quickAddPersonRec(person, quickAdd.sport, quickAdd.team);
        row.append(quickAddChip(quickAddPersonSay(person), quickAdd.player === person.key, () => {
          quickAddPick(person.key, side);
          paint();
        }, { rec }));
      });
      if (row.childElementCount) card.append(row);
      picks.append(card);
    });
    if (loose.length) {
      const block = document.createElement("div");
      block.className = "quick-add-team-block";
      const row = document.createElement("div");
      row.className = "quick-add-team-picks";
      loose.slice().sort((a, b) => Number(quickAddPersonRec(b, quickAdd.sport, quickAdd.team)) - Number(quickAddPersonRec(a, quickAdd.sport, quickAdd.team)) || a.name.localeCompare(b.name)).forEach((person) => {
        if (quickAddHideDef && quickAddIsDefense(person)) return;
        const rec = quickAddPersonRec(person, quickAdd.sport, quickAdd.team);
        row.append(quickAddChip(quickAddPersonSay(person), quickAdd.player === person.key, () => {
          quickAddPick(person.key, "");
          paint();
        }, { rec }));
      });
      if (row.childElementCount) {
        block.append(row);
        picks.append(block);
      }
    }
  } else {
    quickAddPlayerGroups(players, quickAdd.sport, quickAdd.team, game, people).forEach((group) => {
      const block = document.createElement("div");
      block.className = "quick-add-team-block";
      const head = quickAddTeamHead(group.club);
      if (head) block.append(head);
      const row = document.createElement("div");
      row.className = "quick-add-team-picks";
      group.people.forEach((person) => {
        if (quickAddHideDef && quickAddIsDefense(person)) return;
        const rec = quickAddPersonRec(person, quickAdd.sport, quickAdd.team);
        row.append(quickAddChip(quickAddPersonSay(person), quickAdd.player === person.key, () => {
          quickAddPick(person.key);
          paint();
        }, { rec }));
      });
      block.append(row);
      picks.append(block);
    });
  }
  if (splitTeams && !players.length && quickAdd.when === "done" && game && !quickAddRosterReady(game, quickAdd.sport)) {
    picks.append(Object.assign(document.createElement("p"), { className: "quick-add-none", textContent: "Looking up the players." }));
  }
  if (!picks.childElementCount) {
    const none = document.createElement("p");
    none.className = "quick-add-none";
    none.textContent = quickAdd.q.trim() ? "No one by that name." : "No games posted.";
    picks.append(none);
  }
  who.append(whoHead, search, ...(quickAdd.team ? [hide] : []), picks);
  box.append(who);

  const person = quickAddPerson((quickAdd.player ? all : people).concat(past));
  const propSport = person && quickAdd.sport && !(person.bets || []).some((bet) => quickAddOnSport(bet, quickAdd.sport)) ? "" : quickAdd.sport;
  const putStep = (step) => {
    const on = picks.querySelector(".quick-add-chip.on");
    const card = on && on.closest(".quick-add-team-card, .quick-add-team-block");
    if (card) card.append(step);
    else if (on && on.parentNode) on.after(step);
    else box.append(step);
  };
  if (!person) {
    if ((quickAdd.when === "done" || quickAdd.when === "live") && game && quickAddLive(game) && quickAddRosterReady(game, quickAdd.sport) && !players.length) {
      putStep(quickAddStep("1. Prop", [quickAddLiveForm(null, game)], "prop"));
    }
    return box;
  }

  const props = quickAddPropList(person, propSport, quickAdd.team);
  const whoId = person.key || person.name || "";
  if (quickAdd.propsFor !== whoId) {
    quickAdd.propsFor = whoId;
    quickAdd.propsMore = false;
  }
  const shown = props.filter(([key, row]) => row.rec || quickAddPropCommon(person, key));
  const extra = props.filter(([key, row]) => !row.rec && !quickAddPropCommon(person, key));
  if (extra.some(([key]) => key === quickAdd.prop) || (!shown.length && extra.length)) quickAdd.propsMore = true;
  const open = !!quickAdd.propsMore;
  const chipFor = ([key, row]) => quickAddChip(row.label, quickAdd.prop === key, () => {
    quickAdd.prop = key;
    quickAdd.value = "";
    quickAdd.valuesMore = false;
    quickAdd.valueZoom = new Map();
    quickAdd.added = "";
    paint();
  }, { rec: row.rec });
  const hasBoard = (person.bets || []).some((bet) => quickAddOnPick(bet, propSport, quickAdd.team));
  const looking = !props.length && !hasBoard && (board.quickWeek === "in" || (typeof findParts !== "undefined" && findParts.week && findParts.week.pending));
  const propEmpty = props.length ? [] : [quickAddLive(game) ? quickAddLiveForm(person, game) : Object.assign(document.createElement("p"), {
    className: "quick-add-none",
    textContent: looking ? "Looking up his props." : "No props posted.",
  })];
  const propStep = quickAddStep("1. Prop", props.length ? (open ? shown.concat(extra) : shown).map(chipFor) : propEmpty, "prop");
  if (quickAdd.added && !quickAdd.prop) {
    const note = document.createElement("p");
    note.className = quickAdd.addedFlash ? "quick-add-added find-flash" : "quick-add-added";
    quickAdd.addedFlash = false;
    note.textContent = `${quickAdd.added} is on the bet. Pick the next leg.`;
    const picks = propStep.querySelector(".quick-add-picks");
    if (picks) propStep.insertBefore(note, picks);
    else propStep.append(note);
  }
  if (extra.length) {
    const more = document.createElement("label");
    more.className = "quick-add-hide";
    const moreBox = document.createElement("input");
    moreBox.type = "checkbox";
    moreBox.checked = open;
    moreBox.addEventListener("change", () => { quickAdd.propsMore = moreBox.checked; paint(); });
    more.append(moreBox, " Show the rest");
    propStep.append(more);
  }
  putStep(propStep);

  if (!quickAdd.prop) return box;

  const values = quickAddValues(person, propSport, quickAdd.prop, quickAdd.team);
  const valueStep = document.createElement("div");
  valueStep.className = "quick-add-step";
  valueStep.dataset.quick = "value";
  const valueHead = document.createElement("b");
  valueHead.textContent = "2. Value";
  valueStep.append(valueHead);
  if (!values.length) {
    const none = document.createElement("p");
    none.className = "quick-add-none";
    none.textContent = "No lines left for that prop.";
    valueStep.append(quickAddLive(game) ? quickAddLiveForm(person, game) : none);
  } else {
    const lines = document.createElement("div");
    lines.className = "quick-add-lines";
    const shown = quickAdd.valuesMore ? values : quickAddValueWindow(values, quickAdd.value);
    shown.forEach((row) => {
      const key = typeof parlayKey === "function" ? parlayKey(row.bet) : "";
      lines.append(quickAddLineButton(person, row.bet, quickAdd.value === key, () => { quickAdd.value = key; paint(); }, board));
    });
    valueStep.append(lines);
    if (shown.length < values.length) {
      const more = document.createElement("button");
      more.type = "button";
      more.className = "quick-add-more";
      more.textContent = "View all";
      more.addEventListener("click", () => { quickAdd.valuesMore = true; paint(); });
      valueStep.append(more);
    } else if (quickAdd.valuesMore && values.length > 5) {
      const less = document.createElement("button");
      less.type = "button";
      less.className = "quick-add-more";
      less.textContent = "Show less";
      less.addEventListener("click", () => { quickAdd.valuesMore = false; paint(); });
      valueStep.append(less);
    }
  }
  putStep(valueStep);

  if (!quickAdd.value) return box;
  if (Number(quickAddValueZoomMap().get(quickAdd.value)) > 0) return box;

  const acts = document.createElement("div");
  acts.className = "quick-add-acts";
  const current = document.createElement("button");
  current.type = "button";
  current.className = "quick-add-go";
  current.textContent = "Add to Current Bet";
  current.addEventListener("click", () => quickAddPut(board, false));
  const fresh = document.createElement("button");
  fresh.type = "button";
  fresh.className = "quick-add-go new";
  fresh.textContent = "Add to New Bet";
  fresh.addEventListener("click", () => quickAddPut(board, true));
  acts.append(current, fresh);
  putStep(acts);
  return box;
}

function quickAddLiveRefresh() {
  if (quickAdd.when !== "live" && quickAdd.when !== "week") return;
  document.querySelectorAll(".manage-add .quick-add, .find-new.on .quick-add").forEach((node) => {
    const board = node.closest(".find-board") || document.querySelector("#desk-glass-in .find-board");
    if (!board || !node.parentNode) return;
    const next = quickAddBox(board);
    if (node.classList.contains("quick-add-leg")) next.classList.add("quick-add-leg");
    node.replaceWith(next);
  });
}

function quickAddOpen(opts) {
  const board = document.querySelector("#desk-glass-in .find-board");
  if (!board || board.dataset.page === "rec" || board.classList.contains("find-rec-page")) return;
  window.quickAddPending = false;
  window.savePeek = false;
  window.saveShut = true;
  try { localStorage.setItem("savedShut", "1"); } catch (error) {}
  quickAddReset();
  const live = board.querySelector(".quick-add");
  if (live) live.replaceWith(quickAddBox(board));
  if (typeof paintParlay === "function") paintParlay();
  if (typeof startPlace === "function") startPlace();
  if (typeof startPaint === "function" && !board.querySelector(".find-start .quick-add")) startPaint();
  const box = board.querySelector(".find-start");
  const add = board.querySelector(".quick-add");
  if (box) {
    box.hidden = false;
    box.classList.add("find-start-open");
  }
  const glass = document.getElementById("desk-glass-in");
  const flash = !!(opts && opts.flash);
  if (flash) {
    window.quickAddFlash = true;
    setTimeout(() => { window.quickAddFlash = false; }, 4500);
  }
  const scroll = () => {
    const card = board.querySelector(".find-start .quick-add") || board.querySelector(".quick-add") || box;
    const target = (card && card.querySelector(".quick-add-head")) || card;
    if (!target || !target.isConnected) return;
    if (glass && glass.contains(target)) {
      const chrome = (parseFloat(getComputedStyle(glass).borderTopWidth) || 0) + 8;
      glass.scrollTo({ top: Math.max(0, glass.scrollTop + target.getBoundingClientRect().top - glass.getBoundingClientRect().top - chrome), behavior: "smooth" });
    } else target.scrollIntoView({ block: "start", behavior: "smooth" });
    if (!flash || !card) return;
    card.classList.remove("find-flash");
    void card.offsetWidth;
    card.classList.add("find-flash");
    setTimeout(() => { if (card.isConnected) card.classList.remove("find-flash"); }, 4400);
  };
  requestAnimationFrame(() => requestAnimationFrame(scroll));
  if (flash) { setTimeout(scroll, 450); setTimeout(scroll, 1000); }
}

function quickAddPendingOpen() {
  if (!window.quickAddPending) return;
  const board = document.querySelector('#desk-glass-in .find-board[data-page="find"]');
  if (!board || !board.querySelector(".find-start .quick-add, .find-start-quick .quick-add, .quick-add")) return;
  if (typeof quickAddOpen === "function") quickAddOpen();
}
