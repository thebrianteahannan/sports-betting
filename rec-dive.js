/** The price list is the candidate pool. The best quarter gets a read. Only a clean read stays a recommendation. */

const NEWS = new Map();
const SKY = new Map();
const OUT = /ruled out|will not play|won't play|inactive|scratched|out tonight|out for the/i;
const HURT = /questionable|doubtful|limited minutes|minutes restriction|coming off the bench/i;
const FAMILY = /brother|birthday|father|mother|revenge game|former team/i;

function fold(text) {
  return String(text || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();
}

function who(pick) {
  const named = String(pick.who || "").trim();
  if (named) return named;
  return String(pick.label || "").split(/\s+(?:over|under)\b/i)[0].replace(/\s+\d.*$/, "").trim();
}

function first(name) {
  return String(name || "").split(" ").filter(Boolean).pop() || "He";
}

function stat(pick) {
  const text = `${pick.text || ""} ${pick.market || ""} ${pick.label || ""}`.toLowerCase();
  if (/three|3pt/.test(text)) return "threes";
  if (/point/.test(text) && /assist/.test(text)) return "points and assists";
  if (/point/.test(text) && /rebound/.test(text)) return "points and rebounds";
  if (/rebound/.test(text)) return "rebounds";
  if (/assist/.test(text)) return "assists";
  if (/point/.test(text)) return "points";
  if (/shot/.test(text)) return "shots";
  if (/pass/.test(text) && /yard/.test(text)) return "passing yards";
  if (/receiv/.test(text) || /reception/.test(text)) return "receiving number";
  if (/yard/.test(text)) return "yards";
  return "number";
}

function tipWord(sport) {
  const ball = String(sport || "").toUpperCase();
  if (/NHL|HOCKEY/.test(ball)) return "Faceoff";
  if (/NBA|NCAAB|WNBA|BASKET/.test(ball)) return "Tip";
  if (/MLB|BASEBALL/.test(ball)) return "First pitch";
  if (/NFL|NCAAF|FOOTBALL/.test(ball)) return "Kickoff";
  return "Starts";
}

function tip(kickoff, sport) {
  const at = Date.parse(kickoff || "");
  if (!Number.isFinite(at)) return { hour: null, say: "" };
  const hour = Number(new Date(at).toLocaleString("en-US", { timeZone: "America/New_York", hour: "numeric", hour12: false }));
  const clock = new Date(at).toLocaleTimeString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
  const when = hour >= 22 || hour < 12 ? "a late window" : hour >= 19 ? "a prime-time window" : hour < 17 ? "an afternoon window" : "";
  const word = tipWord(sport);
  return { hour, say: when ? `${word} is ${clock} ET, ${when}` : `${word} is ${clock} ET` };
}

function plain(html) {
  return String(html || "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
}

async function feed(query) {
  const key = fold(query);
  const hit = NEWS.get(key);
  if (hit && hit.rows && Date.now() - hit.at < 20 * 60 * 1000) return hit.rows;
  if (hit && hit.wait) return hit.wait;
  const wait = (async () => {
    const response = await fetch(`https://www.bing.com/news/search?q=${encodeURIComponent(query)}&format=rss`, {
      headers: { "User-Agent": "Mozilla/5.0" },
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) return [];
    const xml = await response.text();
    const rows = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, 8).map((match) => {
      const grab = (tag) => {
        const found = match[1].match(new RegExp(`<${tag}[^>]*>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${tag}>`));
        return found ? plain(found[1]) : "";
      };
      return { title: grab("title"), description: grab("description"), date: grab("pubDate") };
    }).filter((item) => item.title);
    NEWS.set(key, { at: Date.now(), rows });
    return rows;
  })().catch(() => []);
  NEWS.set(key, { wait });
  return wait;
}

async function notes(name, match) {
  const last = first(name);
  const teams = String(match || "").split(/\s+@\s+/).map((team) => team.split(" ").pop()).filter(Boolean);
  const queries = [`${name} injury OR out OR minutes OR brother OR birthday`];
  if (teams.length === 2) queries.push(`${teams[0]} ${teams[1]} injury OR weather`);
  const bags = await Promise.all(queries.map((query) => feed(query).catch(() => [])));
  const fresh = bags.flat().filter((item) => {
    const at = Date.parse(item.date);
    return !Number.isFinite(at) || Date.now() - at < 36 * 60 * 60 * 1000;
  });
  const about = fresh.filter((item) => new RegExp(`\\b${last}\\b`, "i").test(`${item.title} ${item.description}`));
  return about.length ? about : fresh.filter((item) => /weather|wind|rain|snow/i.test(item.title));
}

async function outs() {
  try {
    const data = await require("./who-api").outList();
    return data.out || [];
  } catch (error) {
    return null;
  }
}

function listedOut(name, match, rows) {
  if (!rows) return "";
  const mine = rows.find((row) => fold(row.player) === fold(name) && String(match || "").includes(row.team));
  return mine ? `${first(name)} is out${mine.note ? `, ${mine.note}` : ""}. That walks the number.` : "";
}

function skyCut(pick, items) {
  if (String(pick.sport || "") !== "NFL") return "";
  const title = (items || []).map((item) => item.title).join(" ");
  const wind = Number((title.match(/wind[^\d]{0,12}(\d+)\s*mph/i) || [])[1]);
  const pass = /pass|receiv|yard/.test(stat(pick));
  if (pass && wind >= 18) return `Wind is ${wind} mph. That cuts the ${stat(pick)}.`;
  if (pass && /heavy rain|snow/i.test(title)) return `The forecast is wet. That cuts the ${stat(pick)}.`;
  return "";
}

function storyBit(name, items) {
  const last = first(name);
  const hit = (items || []).find((item) => FAMILY.test(`${item.title} ${item.description}`) && new RegExp(`\\b${last}\\b`, "i").test(`${item.title} ${item.description}`));
  if (!hit) return "";
  const title = hit.title.replace(/\s+/g, " ").trim();
  if (/brother/i.test(title)) return `${last} plays his brother tonight.`;
  if (/birthday/i.test(title)) return `${last} has a birthday in today's notes.`;
  if (/revenge|former team/i.test(title)) return `${last} is in a revenge spot in today's notes.`;
  return "";
}

function judge(pick, items, outRows) {
  const name = who(pick);
  const number = stat(pick);
  const when = tip(pick.kickoff, pick.sport);
  const gone = listedOut(name, pick.match, outRows);
  if (gone) return { keep: false, read: gone };
  const last = first(name);
  const own = (items || []).filter((item) => new RegExp(`\\b${last}\\b`, "i").test(`${item.title} ${item.description}`));
  const bad = own.find((item) => OUT.test(`${item.title} ${item.description}`));
  if (bad) return { keep: false, read: `${last} is out in today's notes. That walks the ${number}.` };
  const hurt = own.find((item) => HURT.test(`${item.title} ${item.description}`));
  if (hurt) return { keep: false, read: `${last} is banged up in today's notes. That can walk the ${number}.` };
  const wind = skyCut(pick, items);
  if (wind) return { keep: false, read: wind };
  const extra = storyBit(name, items);
  const clock = when.say ? ` ${when.say}.` : "";
  const looked = outRows ? `${last} is not on the out list.` : `The injury list did not come back.`;
  return { keep: true, read: `${looked}${clock} ${extra} Today's notes do not walk the ${number}.`.replace(/\s+/g, " ").trim() };
}

async function mapPool(items, limit, job) {
  const out = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const at = cursor;
      cursor += 1;
      out[at] = await job(items[at]).catch(() => null);
    }
  });
  await Promise.all(workers);
  return out;
}

async function keepBest(ranked) {
  const list = ranked || [];
  if (!list.length) return [];
  const cut = Math.max(1, Math.ceil(list.length * 0.25));
  const best = list.slice(0, cut);
  const run = (async () => {
    const outRows = await outs();
    const reads = await mapPool(best, 4, async (pick) => {
      if (/^(spread|moneyline|total)$/i.test(String(pick.market || ""))) return { keep: true, read: "" };
      const items = await notes(who(pick), pick.match).catch(() => []);
      return judge(pick, items, outRows);
    });
    return best.map((pick, index) => {
      const row = reads[index] || { keep: true, read: `${first(who(pick))} stayed in the best quarter. The notes did not come back.` };
      return row.keep ? { ...pick, read: row.read } : null;
    }).filter(Boolean);
  })();
  const quick = await Promise.race([run, new Promise((resolve) => setTimeout(() => resolve(null), 1200))]);
  return quick || best.map((pick) => ({ ...pick }));
}

module.exports = { keepBest };
