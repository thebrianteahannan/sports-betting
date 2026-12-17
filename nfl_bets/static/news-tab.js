/** News tab: the beat headlines scroll, and each one sits underneath. */

let newsLeague = "";

function newsVerb(status) {
  if (status === "out") return "is out";
  if (status === "doubtful") return "is doubtful";
  if (status === "questionable") return "is questionable";
  if (status === "limited") return "is limited";
  if (status === "returning") return "is expected to play";
  if (status === "workout") return "is working out";
  if (status === "claimed") return "was claimed off waivers";
  if (status === "waived") return "is being waived";
  if (status === "offreport") return "is off the injury report";
  if (status === "report") return "is on the injury report";
  if (status === "snaps") return "is on a count";
  return "";
}

function newsReal(item) {
  if (!item || item.status !== "returning") return true;
  const title = String(item.title || "");
  return !(/\bget(?:ting)? back on track\b/i.test(title) && !/\b(will play|expected to play|cleared to play|will return|activated|is active)\b/i.test(title));
}

function newsLive(item) {
  const at = Date.parse(item && item.published || "");
  if (!Number.isFinite(at)) return false;
  const age = Date.now() - at;
  if (age < 0) return false;
  const soft = /^(claimed|waived|news|role|snaps|report|workout|weather)$/.test((item && item.status) || "") || /\bthis (?:season|year)\b|\bnot this week\b/i.test(`${(item && item.title) || ""} ${(item && item.line) || ""}`);
  if (age > (soft ? 2 : 6) * 3600000) item.old = true;
  return true;
}

function newsWhen(iso) {
  const at = Date.parse(iso || "");
  if (!Number.isFinite(at)) return "";
  return `${new Date(at).toLocaleString("en-US", { timeZone: "America/New_York", weekday: "short", hour: "numeric", minute: "2-digit" })} ET`;
}

function newsRole(item) {
  if (item && item.job) return item.job;
  const title = String(item && item.title || "");
  const hit = title.match(/\b(QB|RB|FB|WR|TE|CB|DB|LB|DL|DT|DE|OL|OT|OG|FS|SS|NT|EDGE|PG|SG|SF|PF|K|P)\b/);
  const word = hit && { QB: "quarterback", RB: "running back", FB: "fullback", WR: "receiver", TE: "tight end", CB: "corner", DB: "defensive back", LB: "linebacker", DL: "defensive lineman", DT: "defensive tackle", DE: "defensive end", OL: "offensive lineman", OT: "tackle", OG: "guard", FS: "safety", SS: "safety", NT: "nose tackle", EDGE: "edge", PG: "point guard", SG: "shooting guard", SF: "forward", PF: "forward", K: "kicker", P: "punter" }[hit[1]];
  if (!word) return "";
  const club = (item && item.nick) || String((item && item.team) || "").split(/\s+/).pop() || "";
  return [club, word].filter(Boolean).join(" ");
}

function newsShow(item) {
  if (!item) return false;
  const player = String(item.player || "").trim();
  if (item.status !== "weather" && !/\s/.test(player)) return false;
  return !!((item.props || []).length || (item.bets || []).length || /[-+]?\d/.test(`${item.line || ""} ${(item.read || []).join(" ")}`));
}
function newsLine(item) {
  const player = newsFull(item) || String(item && item.player || "").trim();
  const sent = String(item && item.line || "").trim();
  if (sent && /\s/.test(player) && (/[-+]?\d/.test(sent) || (item.props || []).length || (item.bets || []).length || item.status === "weather")) return sent;
  const role = newsRole(item);
  const job = role ? `, ${role},` : "";
  const title = String(item && item.title || "").replace(/\s+/g, " ").trim();
  const verb = newsVerb(item && item.status);
  const words = title.split(/\s+/).filter(Boolean);
  const generic = words.length < 8 && /\b(expected to play|is limited|will play|cleared to play|is out|is doubtful|is questionable|injury report)\b/i.test(title);
  if (/\bthis (?:season|year)\b/i.test(title) && /\s/.test(player)) return `${player}${job} is expected back this season, not this week`;
  if (title && !generic) return title;
  if (verb && /\s/.test(player)) return `${player}${job} ${verb}`;
  return title;
}

function newsSay(item) {
  const when = newsWhen(item && item.published);
  const line = newsLine(item);
  return when ? `${when} · ${line}` : line;
}

let newsAt = 0;
const newsOpenKeys = new Set();
let newsScroll = 0;

function newsKey(item) {
  return [item && item.player, item && item.match, item && item.title].map((bit) => String(bit || "").trim()).join("|");
}

function newsRemember() {
  const glass = document.getElementById("desk-glass-in");
  if (glass && document.querySelector(".news-list .news-item")) newsScroll = glass.scrollTop;
}

const NEWS_KEY = "pod-beat-news";

function newsRead() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(NEWS_KEY) || "");
    if (!saved || !Array.isArray(saved.news)) return null;
    window.beatNews = saved.news;
    window.beatRows = saved.rows || [];
    newsAt = saved.at || newsAt;
    return saved;
  } catch (error) { return null; }
}
window.newsRead = newsRead;

function newsWrite(news, rows) {
  try { sessionStorage.setItem(NEWS_KEY, JSON.stringify({ at: Date.now(), news, rows })); } catch (error) {}
}

function newsLoad(fresh) {
  if (!fresh && Array.isArray(window.beatNews) && Date.now() - newsAt < 60000) return Promise.resolve({ news: window.beatNews, rows: window.beatRows });
  if (!fresh && !window.beatNews) newsRead();
  if (window.beatNewsWait) return window.beatNewsWait;
  const run = fetch("/api/beats", { credentials: "same-origin" }).then((response) => (response.ok ? response.json() : { rows: [], news: [] })).then((data) => {
    window.beatRows = (data && data.rows) || [];
    window.beatNews = ((data && data.news) || []).filter((item) => newsLive(item) && newsReal(item) && newsShow(item));
    newsAt = Date.now();
    newsWrite(window.beatNews, window.beatRows);
    return { news: window.beatNews, rows: window.beatRows };
  }).catch(() => ({ news: window.beatNews || [], rows: window.beatRows || [] }));
  if (!fresh) window.beatNewsWait = run.finally(() => { window.beatNewsWait = null; });
  return fresh ? run : window.beatNewsWait;
}

function newsSports(items) {
  const order = ["NFL", "NBA", "NHL", "MLB", "WNBA"];
  return [...new Set((items || []).map((item) => item && item.sport).filter(Boolean))].sort((a, b) => ((order.indexOf(a) + 1) || 99) - ((order.indexOf(b) + 1) || 99));
}

function newsOpen(row, open) {
  row.classList.toggle("open", open);
  row.setAttribute("aria-expanded", String(open));
  const fold = row.querySelector(".news-fold");
  if (fold) fold.textContent = open ? "Hide ▾" : "Show ▸";
  const key = row.closest(".news-item") && row.closest(".news-item").dataset.key;
  if (key) { if (open) newsOpenKeys.add(key); else newsOpenKeys.delete(key); }
}

function newsFull(item) {
  const short = String(item && item.player || "").trim();
  const title = String(item && item.title || "");
  if (!short || short === "Weather" || /\s/.test(short)) return short;
  const hit = title.match(new RegExp("\\b([A-Z][A-Za-z'.-]+)\\s+" + short.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b"));
  if (!hit) return short;
  const first = hit[1].replace(/['’]s?$/, "");
  const nick = String(item.nick || "");
  if (!first || (nick && first.toLowerCase() === nick.toLowerCase())) return short;
  return `${first} ${short}`;
}

function newsNames(item) {
  const names = [];
  const add = (name) => {
    const clean = String(name || "").replace(/\s+(yards|points|rebounds|assists|threes|shots|goals|saves)$/i, "").trim();
    if (clean.length < 3 || clean === "Weather" || names.some((have) => have.toLowerCase() === clean.toLowerCase())) return;
    names.push(clean);
  };
  if (item && item.status !== "weather") add(item.player);
  (item && item.props || []).forEach((bet) => add(bet.name || bet.label));
  return names.sort((a, b) => b.length - a.length);
}

function newsPop(name, sport, team) {
  if (typeof legSeekPop === "function" && legSeekPop(name)) return;
  if (typeof openPlayerPop !== "function") return;
  const board = document.querySelector(".find-board");
  openPlayerPop({ kind: "player", name, key: name, sport: sport || "", team: team || "", bets: [] }, board && board.querySelector(".find-list"));
}

function newsWho(name, sport, team) {
  const who = document.createElement("span");
  who.className = "news-who";
  who.textContent = name;
  who.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    newsPop(name, sport, team);
  });
  return who;
}

function newsFill(node, text, names, sport, team) {
  let rest = String(text || "");
  const hits = (names || []).filter((name) => rest.includes(name));
  if (!rest || !hits.length) { node.textContent = rest; return; }
  while (rest) {
    let at = -1, pick = "";
    hits.forEach((name) => {
      const found = rest.indexOf(name);
      if (found >= 0 && (at < 0 || found < at)) { at = found; pick = name; }
    });
    if (at < 0) { node.append(rest); break; }
    if (at > 0) node.append(rest.slice(0, at));
    node.append(newsWho(pick, sport, team));
    rest = rest.slice(at + pick.length);
  }
}

function newsCard(item) {
  const full = newsFull(item);
  if (full && item && full !== item.player) item.player = full;
  const row = document.createElement("button");
  row.type = "button";
  row.className = "news-row";
  row.setAttribute("aria-expanded", "false");
  const head = document.createElement("span");
  head.className = "news-head";
  const time = document.createElement("span");
  time.className = "news-time";
  time.textContent = newsWhen(item && item.published);
  const names = newsNames(item);
  const name = document.createElement("b");
  newsFill(name, newsLine(item), names, item && item.sport, item && item.team);
  const fold = document.createElement("span");
  fold.className = "news-fold";
  fold.textContent = "Show ▸";
  if (time.textContent) head.append(time);
  head.append(name, fold);
  if (item.old) {
    const mark = document.createElement("span");
    mark.className = "news-old-mark";
    mark.textContent = "Old news";
    head.insertBefore(mark, fold);
  }
  const when = document.createElement("span");
  when.textContent = [item.source, item.match].filter(Boolean).join(" · ");
  const title = document.createElement("i");
  newsFill(title, item.title || "", names, item && item.sport, item && item.team);
  row.append(head, when, title);
  (item.read || []).forEach((text) => {
    const line = document.createElement("p");
    line.className = "news-read";
    newsFill(line, text, names, item && item.sport, item && item.team);
    row.append(line);
  });
  row.addEventListener("click", () => newsOpen(row, !row.classList.contains("open")));
  const block = document.createElement("div");
  block.className = item.old ? "news-item news-old" : "news-item";
  block.dataset.sport = item.sport || "";
  block.dataset.key = newsKey(item);
  block.append(row);
  const props = item.old ? [] : (item.props || []);
  if (props.length) {
    const tags = document.createElement("p");
    tags.className = "news-tags";
    props.forEach((bet) => {
      const go = document.createElement("button");
      go.type = "button";
      go.className = "bet-kind k-news";
      const name = bet.name || bet.label || "Prop";
      if (bet.way === "up" || bet.way === "down") {
        const mark = document.createElement("i");
        mark.className = `news-way ${bet.way}`;
        mark.textContent = bet.way === "up" ? "▲" : "▼";
        go.append(mark);
        go.title = bet.way === "up" ? "Can go up" : "Can go down";
      }
      go.append(document.createTextNode(name));
      go.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (typeof beatGo === "function") beatGo(item.match, bet);
      });
      tags.append(go);
    });
    block.append(tags);
  }
  if (typeof weatherDive === "function" && item && (item.status === "weather" || /\b(snow|rain|wind|weather)\b/i.test(`${item.title || ""} ${item.player || ""}`))) weatherDive(block, item);
  return block;
}

function gameNewsPlace(match) {
  const news = match && match.querySelector(":scope > .find-news");
  if (!news) return;
  const script = [...match.querySelectorAll(":scope > .find-script")].find((node) => !node.classList.contains("find-news") && !node.classList.contains("find-bets") && !node.classList.contains("find-outs") && !node.classList.contains("find-td"));
  const brief = match.querySelector(":scope > .find-brief");
  if (script) script.after(news);
  else if (brief) brief.before(news);
}

function gameNews(match, game) {
  if (!match) return;
  const want = String((game && game.match) || "");
  const same = (got) => got === want || (typeof findSameGame === "function" && findSameGame(got, want));
  newsLoad().then((data) => {
    if (!match.isConnected) return;
    const mine = ((data && data.news) || []).filter((item) => item && same(item.match));
    let box = match.querySelector(":scope > .find-news");
    if (!mine.length) { if (box) box.remove(); return; }
    const open = !!(box && box.open);
    if (!box) {
      box = document.createElement("details");
      box.className = "find-score find-script find-news";
      box.style.gridColumn = "1 / -1";
    }
    const sum = document.createElement("summary");
    sum.innerHTML = `<b class="find-script-head">Game News<i class="find-script-count">${mine.length}</i></b>`;
    const list = document.createElement("div");
    list.className = "news-list";
    mine.forEach((item) => list.append(newsCard(item)));
    box.replaceChildren(sum, list);
    box.open = open;
    if (!box.isConnected) match.append(box);
    gameNewsPlace(match);
  });
}

function newsBlob(item) {
  return [item && item.player, item && item.team, item && item.nick, item && item.title, item && item.match, item && item.sport, item && item.source, item && item.line, newsLine(item), ...(item && item.read || [])].filter(Boolean).join(" ").toLowerCase();
}

function newsPage() {
  const box = document.createElement("section");
  box.className = "news-tab";
  const leagues = document.createElement("span");
  leagues.className = "desk-games-leagues";
  const seek = document.createElement("label");
  seek.className = "news-seek";
  const icon = document.createElement("button");
  icon.type = "button";
  icon.className = "news-seek-go";
  icon.setAttribute("aria-label", "Search the notes");
  icon.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="6"/><path d="M20 20l-3.5-3.5"/></svg>`;
  const input = document.createElement("input");
  input.type = "search";
  input.className = "news-seek-box";
  input.placeholder = "Player, team, or a note";
  input.setAttribute("aria-label", "Search the notes");
  input.hidden = true;
  let newsApply = () => {};
  input.addEventListener("input", () => newsApply());
  icon.addEventListener("click", () => {
    if (input.hidden) { input.hidden = false; input.focus(); return; }
    if (!input.value) { input.hidden = true; return; }
    input.focus();
    input.select();
  });
  seek.append(icon, input);
  const tools = document.createElement("div");
  tools.className = "news-tools";
  tools.append(leagues, seek);
  const ticker = document.createElement("div");
  ticker.className = "news-ticker";
  ticker.setAttribute("aria-label", "Beat notes");
  const track = document.createElement("div");
  track.className = "news-ticker-track";
  ticker.append(track);
  const note = document.createElement("p");
  note.className = "desk-games-note";
  note.hidden = true;
  const load = document.createElement("div");
  load.className = "desk-big-load";
  load.innerHTML = `<span class="bet-bird"><img src="/scene/parrot-head.webp?v=1" alt=""></span><p>Pulling the beat notes.</p>`;
  const list = document.createElement("div");
  list.className = "news-list";
  ticker.hidden = true;
  box.append(tools, ticker, load, note, list);
  const paint = (data) => {
    if (!box.isConnected) return;
    if (load.isConnected) load.remove();
    const items = ((data && data.news) || []).filter((item) => newsShow(item));
    if (!items.length) {
      ticker.hidden = true;
      note.textContent = "No beat notes yet for today's board.";
      return;
    }
    const chip = (item) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "news-ticker-item";
      button.dataset.sport = item.sport || "";
      button.dataset.find = newsBlob(item);
      if (item.old) button.classList.add("news-old");
      button.textContent = newsSay(item);
      return button;
    };
    newsRemember();
    const open = new Set(newsOpenKeys);
    list.querySelectorAll(".news-item").forEach((node) => { if (node.querySelector(".news-row.open") && node.dataset.key) open.add(node.dataset.key); });
    list.replaceChildren();
    track.replaceChildren();
    const rowsByItem = [];
    items.forEach((item, index) => {
      const block = newsCard(item);
      block.dataset.find = newsBlob(item);
      list.append(block);
      const line = block.querySelector(".news-row");
      rowsByItem[index] = line;
      if (open.has(block.dataset.key)) newsOpen(line, true);
    });
    const jump = (item, index) => {
      const button = chip(item);
      button.addEventListener("click", () => {
        const row = rowsByItem[index];
        if (!row) return;
        newsOpen(row, true);
        row.style.scrollMarginTop = "5.5rem";
        row.scrollIntoView({ block: "center" });
      });
      return button;
    };
    items.forEach((item, index) => { if (!item.old) track.append(jump(item, index)); });
    items.forEach((item, index) => { if (!item.old) track.append(jump(item, index)); });
    const sports = newsSports(items);
    const pick = sports.includes(newsLeague) ? newsLeague : "";
    const apply = (league) => {
      newsLeague = league;
      leagues.querySelectorAll("button").forEach((button) => {
        const on = (button.dataset.league || "") === league;
        button.classList.toggle("on", on);
        button.setAttribute("aria-pressed", String(on));
      });
      const words = input.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      const hit = (node) => {
        const parts = String(node.dataset.find || "").split(/[^a-z0-9]+/);
        return words.every((word) => parts.some((part) => part === word || (word.length >= 4 && part.startsWith(word))));
      };
      const keep = (node) => (!league || node.dataset.sport === league) && hit(node);
      track.querySelectorAll(".news-ticker-item").forEach((node) => { node.hidden = !keep(node); });
      list.querySelectorAll(".news-item").forEach((node) => { node.hidden = !keep(node); });
      const shown = [...list.querySelectorAll(".news-item")].filter((node) => !node.hidden).length;
      const rolling = [...track.querySelectorAll(".news-ticker-item")].filter((node) => !node.hidden).length;
      ticker.hidden = !rolling;
      if (!shown) {
        note.hidden = false;
        note.textContent = words.length ? "Nothing matches that." : league ? `No ${league} notes.` : "No beat notes yet for today's board.";
      } else note.hidden = true;
      track.style.animationDuration = `${Math.max(28, (rolling / 2) * 7)}s`;
    };
    const want = sports.length > 1 ? ["", ...sports].join("|") : "";
    if (leagues.dataset.sports !== want) {
      leagues.dataset.sports = want;
      leagues.replaceChildren();
      if (want) {
        ["", ...sports].forEach((sport) => {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "desk-games-league";
          button.dataset.league = sport;
          button.textContent = sport || "All";
          button.addEventListener("click", () => apply(sport));
          leagues.append(button);
        });
      }
    }
    apply(sports.includes(newsLeague) ? newsLeague : pick);
    const row = box.closest(".find-start") && box.closest(".find-start").querySelector(".find-start-row");
    if (row && tools.parentElement !== row) row.append(tools);
    if (!leagues.childElementCount) leagues.remove();
    newsApply = () => apply(newsLeague);
    const glass = document.getElementById("desk-glass-in");
    if (glass && newsScroll) glass.scrollTop = newsScroll;
  };
  newsLoad().then(paint);
  const timer = setInterval(() => {
    if (!box.isConnected) { clearInterval(timer); return; }
    newsLoad(true).then(paint);
  }, 60000);
  return box;
}
