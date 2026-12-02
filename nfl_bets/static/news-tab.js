/** News tab: the beat headlines scroll, and each one sits underneath. */

let newsLeague = "";

function newsVerb(status) {
  if (status === "out") return "is out";
  if (status === "doubtful") return "is doubtful";
  if (status === "questionable") return "is questionable";
  if (status === "limited") return "is limited";
  if (status === "returning") return "is expected to play";
  return "";
}

function newsWhen(iso) {
  const at = Date.parse(iso || "");
  if (!Number.isFinite(at)) return "";
  return `${new Date(at).toLocaleString("en-US", { timeZone: "America/New_York", weekday: "short", hour: "numeric", minute: "2-digit" })} ET`;
}

function newsSay(item) {
  const verb = newsVerb(item && item.status);
  const job = item && item.job ? `, ${item.job},` : "";
  const when = newsWhen(item && item.published);
  if (!verb) return (item && item.title) || "";
  return `${when ? `${when} · ` : ""}${item.player}${job} ${verb}`;
}

function newsLoad() {
  if (Array.isArray(window.beatNews) && Array.isArray(window.beatRows)) return Promise.resolve({ news: window.beatNews, rows: window.beatRows });
  if (!window.beatNewsWait) {
    window.beatNewsWait = fetch("/api/beats", { credentials: "same-origin" }).then((response) => (response.ok ? response.json() : { rows: [], news: [] })).then((data) => {
      window.beatRows = (data && data.rows) || [];
      window.beatNews = (data && data.news) || [];
      return { news: window.beatNews, rows: window.beatRows };
    }).catch(() => ({ news: [], rows: [] })).finally(() => { window.beatNewsWait = null; });
  }
  return window.beatNewsWait;
}

function newsSports(items) {
  const order = ["NFL", "NBA", "NHL", "MLB", "WNBA"];
  return [...new Set((items || []).map((item) => item && item.sport).filter(Boolean))].sort((a, b) => ((order.indexOf(a) + 1) || 99) - ((order.indexOf(b) + 1) || 99));
}

function newsCard(item) {
  const row = document.createElement("button");
  row.type = "button";
  row.className = "news-row";
  row.setAttribute("aria-expanded", "false");
  const name = document.createElement("b");
  name.textContent = newsSay(item);
  const when = document.createElement("span");
  when.textContent = [item.source, item.match].filter(Boolean).join(" · ");
  const title = document.createElement("i");
  title.textContent = item.title || "";
  row.append(name, when, title);
  (item.read || []).forEach((text) => {
    const line = document.createElement("p");
    line.className = "news-read";
    line.textContent = text;
    row.append(line);
  });
  row.addEventListener("click", () => {
    const open = !row.classList.contains("open");
    row.classList.toggle("open", open);
    row.setAttribute("aria-expanded", String(open));
  });
  const block = document.createElement("div");
  block.className = "news-item";
  block.dataset.sport = item.sport || "";
  block.append(row);
  const props = item.props || [];
  if (props.length) {
    const tags = document.createElement("p");
    tags.className = "news-tags";
    props.forEach((bet) => {
      const go = document.createElement("button");
      go.type = "button";
      go.className = "bet-kind k-news";
      go.textContent = bet.name || bet.label || "Prop";
      go.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (typeof beatGo === "function") beatGo(item.match, bet);
      });
      tags.append(go);
    });
    block.append(tags);
  }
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

function newsPage() {
  const box = document.createElement("section");
  box.className = "news-tab";
  const leagues = document.createElement("span");
  leagues.className = "desk-games-leagues";
  const ticker = document.createElement("div");
  ticker.className = "news-ticker";
  ticker.setAttribute("aria-label", "Beat notes");
  const track = document.createElement("div");
  track.className = "news-ticker-track";
  ticker.append(track);
  const note = document.createElement("p");
  note.className = "desk-games-note";
  note.textContent = "Looking up the beat notes.";
  const list = document.createElement("div");
  list.className = "news-list";
  box.append(leagues, ticker, note, list);
  newsLoad().then((data) => {
    if (!box.isConnected) return;
    const items = (data && data.news) || [];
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
      button.textContent = newsSay(item);
      return button;
    };
    const rowsByItem = [];
    items.forEach((item, index) => {
      const block = newsCard(item);
      list.append(block);
      rowsByItem[index] = block.querySelector(".news-row");
    });
    const jump = (item, index) => {
      const button = chip(item);
      button.addEventListener("click", () => {
        const row = rowsByItem[index];
        if (!row) return;
        row.classList.add("open");
        row.setAttribute("aria-expanded", "true");
        row.style.scrollMarginTop = "5.5rem";
        row.scrollIntoView({ block: "center" });
      });
      return button;
    };
    items.forEach((item, index) => track.append(jump(item, index)));
    items.forEach((item, index) => track.append(jump(item, index)));
    const sports = newsSports(items);
    const pick = sports.includes(newsLeague) ? newsLeague : "";
    const apply = (league) => {
      newsLeague = league;
      leagues.querySelectorAll("button").forEach((button) => {
        const on = (button.dataset.league || "") === league;
        button.classList.toggle("on", on);
        button.setAttribute("aria-pressed", String(on));
      });
      const keep = (node) => !league || node.dataset.sport === league;
      track.querySelectorAll(".news-ticker-item").forEach((node) => { node.hidden = !keep(node); });
      list.querySelectorAll(".news-item").forEach((node) => { node.hidden = !keep(node); });
      const shown = [...list.querySelectorAll(".news-item")].filter((node) => !node.hidden).length;
      ticker.hidden = !shown;
      if (!shown) {
        note.hidden = false;
        note.textContent = league ? `No ${league} notes.` : "No beat notes yet for today's board.";
      } else note.hidden = true;
      track.style.animationDuration = `${Math.max(28, shown * 7)}s`;
    };
    if (sports.length > 1) {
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
    apply(pick);
    const row = box.closest(".find-start") && box.closest(".find-start").querySelector(".find-start-row");
    if (row && leagues.childElementCount) row.append(leagues);
    else leagues.remove();
  });
  return box;
}
