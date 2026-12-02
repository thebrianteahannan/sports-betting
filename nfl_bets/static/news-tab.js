/** News tab: the beat headlines scroll, and each one sits underneath. */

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

function newsBets(item, rows) {
  const first = String((item && item.player) || "").split(/\s+/)[0].toLowerCase();
  const hit = (rows || []).find((row) => row && row.match === item.match && first && String(row.line || "").toLowerCase().includes(`${first} `));
  return (hit && hit.bets) || [];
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

function newsTags(item, bets) {
  const tags = document.createElement("p");
  tags.className = "price-beat-tags";
  bets.forEach((bet) => {
    const go = document.createElement("button");
    go.type = "button";
    go.className = "bet-kind k-news";
    go.textContent = bet.name || bet.label || "Bet";
    go.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (typeof beatGo === "function") beatGo(item.match, bet);
    });
    tags.append(go);
  });
  return tags;
}

function newsPage() {
  const box = document.createElement("section");
  box.className = "news-tab";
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
  box.append(ticker, note, list);
  newsLoad().then((data) => {
    if (!box.isConnected) return;
    const items = (data && data.news) || [];
    const rows = (data && data.rows) || [];
    if (!items.length) {
      ticker.hidden = true;
      note.textContent = "No beat notes yet for today's board.";
      return;
    }
    note.remove();
    const chip = (item) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "news-ticker-item";
      button.textContent = newsSay(item);
      return button;
    };
    const rowsByItem = [];
    items.forEach((item, index) => {
      const bets = newsBets(item, rows);
      const row = document.createElement("button");
      row.type = "button";
      row.className = "news-row";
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
      row.addEventListener("click", () => { if (typeof beatGo === "function") beatGo(item.match, bets[0] || { label: "", market: "" }); });
      list.append(row);
      if (bets.length) list.append(newsTags(item, bets));
      rowsByItem[index] = row;
    });
    const jump = (item, index) => {
      const button = chip(item);
      button.addEventListener("click", () => {
        const row = rowsByItem[index];
        if (!row) return;
        row.classList.add("on");
        row.style.scrollMarginTop = "5.5rem";
        row.scrollIntoView({ block: "center" });
        setTimeout(() => row.classList.remove("on"), 1600);
      });
      return button;
    };
    items.forEach((item, index) => track.append(jump(item, index)));
    items.forEach((item, index) => track.append(jump(item, index)));
    track.style.animationDuration = `${Math.max(28, items.length * 7)}s`;
  });
  return box;
}
