/** Recommended anytime touchdowns and the lock-in parlays, saved when marked and graded after the games. */

const KEY = "bets/td-log/";
let book = null, bookAt = 0;

function kv() {
  return require("./live-recs").kv;
}

function idSingle(row) {
  return `single|${row.name}|${row.match || ""}|${row.kickoff || ""}`;
}

function firstKick(legs) {
  const dated = (legs || []).filter((leg) => Number.isFinite(Date.parse(leg.kickoff)));
  dated.sort((a, b) => Date.parse(a.kickoff) - Date.parse(b.kickoff));
  return (dated[0] && dated[0].kickoff) || "";
}
function idParlay(parlay) {
  const legs = (parlay.legs || []).map((leg) => `${leg.name}|${leg.match || ""}`).sort().join("~");
  return `parlay|${legs}`;
}

async function load(force) {
  if (!force && book && Date.now() - bookAt < 60000) return book;
  const rows = await kv()(`?k=like.${encodeURIComponent(KEY)}*&select=k,v`);
  book = new Map();
  (rows || []).forEach((row) => { if (row && row.v && row.v.id) book.set(row.v.id, row.v); });
  bookAt = Date.now();
  return book;
}

async function save(row) {
  book.set(row.id, row);
  bookAt = Date.now();
  await kv()("", { method: "POST", prefer: "resolution=merge-duplicates,return=minimal", body: { k: KEY + encodeURIComponent(row.id), v: row } });
}

async function noteSingles(picks) {
  const rows = (picks || []).filter((pick) => pick && pick.edge && pick.name && pick.match);
  if (!rows.length) return;
  const have = await load(true);
  for (const pick of rows) {
    const id = idSingle(pick);
    if (have.has(id)) continue;
    await save({
      id,
      kind: "single",
      label: pick.name,
      market: "anytime touchdown",
      odds: Number(pick.odds),
      match: pick.match,
      kickoff: pick.kickoff || "",
      sport: "NFL",
      markedAt: Date.now(),
      result: "",
    });
  }
}

async function noteParlays(data) {
  const rows = ["twos", "threes"].flatMap((key) => (data && data[key]) || []);
  if (!rows.length) return;
  const have = await load(true);
  for (const parlay of rows) {
    const legs = (parlay.legs || []).filter((leg) => leg && leg.name && leg.match);
    if (legs.length < 2) continue;
    const id = idParlay(parlay);
    if (have.has(id)) continue;
    const names = legs.map((leg) => leg.name);
    await save({
      id,
      kind: "parlay",
      label: names.join(", "),
      market: "anytime touchdown",
      odds: Number(parlay.odds),
      match: legs[0].match,
      kickoff: firstKick(legs),
      sport: "NFL",
      legs: legs.map((leg) => ({ name: leg.name, label: leg.name, odds: Number(leg.odds), match: leg.match, kickoff: leg.kickoff || "", hits: leg.hits, n: leg.n })),
      markedAt: Date.now(),
      result: "",
    });
  }
}

async function settle() {
  const have = await load(true);
  const gradeSaved = require("./live-grade").gradeSaved;
  const now = Date.now();
  for (const row of have.values()) {
    if (row.result) continue;
    const legs = row.kind === "parlay" ? row.legs || [] : [row];
    const due = legs.some((leg) => {
      const kick = Date.parse(leg.kickoff);
      return Number.isFinite(kick) && now - kick > 3 * 3600000;
    });
    if (!due) continue;
    const graded = [];
    for (const leg of legs) {
      const result = await gradeSaved({ label: leg.label || leg.name, market: "anytime touchdown", match: leg.match, kickoff: leg.kickoff, odds: leg.odds });
      graded.push(result);
    }
    if (graded.some((result) => !result)) continue;
    let result = "won";
    if (graded.some((one) => one.result === "lost")) result = "lost";
    else if (graded.some((one) => one.result === "void")) result = "void";
    row.result = result;
    await save(row);
  }
}

function bag(rows) {
  const history = rows.slice().sort((a, b) => (b.markedAt || 0) - (a.markedAt || 0));
  return {
    won: history.filter((row) => row.result === "won").length,
    lost: history.filter((row) => row.result === "lost").length,
    history,
  };
}

async function metals() {
  const have = await load(false);
  const rows = [...have.values()];
  return { singles: bag(rows.filter((row) => row.kind !== "parlay")), parlays: bag(rows.filter((row) => row.kind === "parlay")) };
}

module.exports = { noteSingles, noteParlays, settle, metals };
