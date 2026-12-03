/** Stadium weather watch: the National Weather Service forecast at the address, and when that snow or rain is a total. */

const WEATHER_YARD = {
  "Buffalo Bills": ["Highmark Stadium", "1 Bills Dr, Orchard Park, NY 14127", 42.7738, -78.787, "America/New_York"],
  "Miami Dolphins": ["Hard Rock Stadium", "347 Don Shula Dr, Miami Gardens, FL 33056", 25.958, -80.2389, "America/New_York"],
  "New England Patriots": ["Gillette Stadium", "1 Patriot Pl, Foxborough, MA 02035", 42.0909, -71.2643, "America/New_York"],
  "New York Jets": ["MetLife Stadium", "1 MetLife Stadium Dr, East Rutherford, NJ 07073", 40.8135, -74.0745, "America/New_York"],
  "New York Giants": ["MetLife Stadium", "1 MetLife Stadium Dr, East Rutherford, NJ 07073", 40.8135, -74.0745, "America/New_York"],
  "Baltimore Ravens": ["M&T Bank Stadium", "1101 Russell St, Baltimore, MD 21230", 39.278, -76.6227, "America/New_York"],
  "Cincinnati Bengals": ["Paycor Stadium", "1 Paul Brown Stadium, Cincinnati, OH 45202", 39.0954, -84.516, "America/New_York"],
  "Cleveland Browns": ["Huntington Bank Field", "100 Alfred Lerner Way, Cleveland, OH 44114", 41.5061, -81.6995, "America/New_York"],
  "Pittsburgh Steelers": ["Acrisure Stadium", "100 Art Rooney Ave, Pittsburgh, PA 15212", 40.4468, -80.0158, "America/New_York"],
  "Jacksonville Jaguars": ["EverBank Stadium", "1 Stadium Pl, Jacksonville, FL 32202", 30.3239, -81.6373, "America/New_York"],
  "Tennessee Titans": ["Nissan Stadium", "1 Titans Way, Nashville, TN 37213", 36.1665, -86.7713, "America/Chicago"],
  "Denver Broncos": ["Empower Field at Mile High", "1701 Bryant St, Denver, CO 80204", 39.7439, -105.0201, "America/Denver"],
  "Kansas City Chiefs": ["GEHA Field at Arrowhead", "1 Arrowhead Dr, Kansas City, MO 64129", 39.0489, -94.4839, "America/Chicago"],
  "Philadelphia Eagles": ["Lincoln Financial Field", "1 Lincoln Financial Field Way, Philadelphia, PA 19148", 39.9008, -75.1675, "America/New_York"],
  "Washington Commanders": ["Northwest Stadium", "1600 FedEx Way, Landover, MD 20785", 38.9078, -76.8644, "America/New_York"],
  "Chicago Bears": ["Soldier Field", "1410 Museum Campus Dr, Chicago, IL 60605", 41.8623, -87.6167, "America/Chicago"],
  "Green Bay Packers": ["Lambeau Field", "1265 Lombardi Ave, Green Bay, WI 54304", 44.5013, -88.0622, "America/Chicago"],
  "Carolina Panthers": ["Bank of America Stadium", "800 S Mint St, Charlotte, NC 28202", 35.2258, -80.853, "America/New_York"],
  "Tampa Bay Buccaneers": ["Raymond James Stadium", "4201 N Dale Mabry Hwy, Tampa, FL 33607", 27.9759, -82.5033, "America/New_York"],
  "San Francisco 49ers": ["Levi's Stadium", "4900 Marie P DeBartolo Way, Santa Clara, CA 95054", 37.403, -121.9698, "America/Los_Angeles"],
  "Seattle Seahawks": ["Lumen Field", "800 Occidental Ave S, Seattle, WA 98134", 47.5952, -122.3316, "America/Los_Angeles"],
  "Arizona Cardinals": ["State Farm Stadium", "1 Cardinals Dr, Glendale, AZ 85305", 33.5276, -112.2626, "America/Phoenix"],
  "Atlanta Falcons": ["Mercedes-Benz Stadium", "1 AMB Dr NW, Atlanta, GA 30313", 33.7553, -84.4008, "America/New_York"],
  "Dallas Cowboys": ["AT&T Stadium", "1 AT&T Way, Arlington, TX 76011", 32.7473, -97.0945, "America/Chicago"],
  "Houston Texans": ["NRG Stadium", "1 NRG Pkwy, Houston, TX 77054", 29.6847, -95.4107, "America/Chicago"],
  "Indianapolis Colts": ["Lucas Oil Stadium", "500 S Capitol Ave, Indianapolis, IN 46225", 39.7601, -86.1639, "America/Indiana/Indianapolis"],
  "Minnesota Vikings": ["U.S. Bank Stadium", "401 Chicago Ave, Minneapolis, MN 55415", 44.9738, -93.2581, "America/Chicago"],
};
const WEATHER_ROOF = {
  "Arizona Cardinals": ["State Farm Stadium", "1 Cardinals Dr, Glendale, AZ 85305", "The roof can close."],
  "Atlanta Falcons": ["Mercedes-Benz Stadium", "1 AMB Dr NW, Atlanta, GA 30313", "The roof can close."],
  "Dallas Cowboys": ["AT&T Stadium", "1 AT&T Way, Arlington, TX 76011", "The roof can close."],
  "Houston Texans": ["NRG Stadium", "1 NRG Pkwy, Houston, TX 77054", "The roof can close."],
  "Indianapolis Colts": ["Lucas Oil Stadium", "500 S Capitol Ave, Indianapolis, IN 46225", "The roof can close."],
  "Minnesota Vikings": ["U.S. Bank Stadium", "401 Chicago Ave, Minneapolis, MN 55415", "The roof can close."],
  "Las Vegas Raiders": ["Allegiant Stadium", "3333 Al Davis Way, Las Vegas, NV 89118", "The roof is closed."],
  "Los Angeles Chargers": ["SoFi Stadium", "1001 Stadium Dr, Inglewood, CA 90301", "The roof is closed."],
  "Los Angeles Rams": ["SoFi Stadium", "1001 Stadium Dr, Inglewood, CA 90301", "The roof is closed."],
  "Detroit Lions": ["Ford Field", "2000 Brush St, Detroit, MI 48226", "The roof is closed."],
  "New Orleans Saints": ["Caesars Superdome", "1500 Sugar Bowl Dr, New Orleans, LA 70112", "The roof is closed."],
};
const WEATHER_DIR = { N: "north", NNE: "north-northeast", NE: "northeast", ENE: "east-northeast", E: "east", ESE: "east-southeast", SE: "southeast", SSE: "south-southeast", S: "south", SSW: "south-southwest", SW: "southwest", WSW: "west-southwest", W: "west", WNW: "west-northwest", NW: "northwest", NNW: "north-northwest" };
const weatherDiveCache = new Map();

function weatherEl(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function weatherHome(match) {
  const sides = String(match || "").split(/\s+@\s+/);
  return sides.length === 2 ? sides[1].trim() : "";
}

function weatherKick(match) {
  const bag = [];
  const add = (row) => { if (row && row.match && (row.kickoff || row.when)) bag.push(row); };
  const board = window.state && state.board;
  (board && board.games || []).forEach(add);
  (board && board.people || []).forEach(add);
  document.querySelectorAll(".find-board").forEach((node) => (node.people || []).forEach(add));
  if (typeof homeRecs !== "undefined" && homeRecs) (homeRecs.picks || []).forEach(add);
  if (typeof homeLater !== "undefined" && homeLater) (homeLater.live || []).concat(homeLater.done || []).forEach(add);
  const hit = bag.find((row) => row.match === match || (typeof findSameGame === "function" && findSameGame(row.match, match)));
  return (hit && (hit.kickoff || hit.when)) || "";
}

function weatherStamp(iso, tz) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(iso)).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

function weatherWeekday(stamp) {
  const [year, month, day] = stamp.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

function weatherFace(iso, tz, withDay) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", hour: "numeric", hour12: true }).formatToParts(new Date(iso)).map((part) => [part.type, part.value]));
  const hour = `${parts.hour}${(parts.dayPeriod || "").toLowerCase().startsWith("p") ? "p" : "a"}`;
  return withDay ? `${parts.weekday} ${hour}` : hour;
}

function weatherSince(ms) {
  return `${new Date(ms).toLocaleString("en-US", { timeZone: "America/New_York", weekday: "short", hour: "numeric", minute: "2-digit" })} ET`;
}

function weatherStore() {
  try { return JSON.parse(localStorage.getItem("sky-watch") || "{}"); } catch (e) { return {}; }
}

function weatherKeep(match, snap) {
  const bag = weatherStore();
  const row = bag[match] || { since: Date.now() };
  if (snap) {
    if (!row.first) row.first = snap;
    row.last = snap;
  }
  bag[match] = row;
  const keys = Object.keys(bag);
  while (keys.length > 24) delete bag[keys.shift()];
  try { localStorage.setItem("sky-watch", JSON.stringify(bag)); } catch (e) {}
  return row;
}

function weatherKind(text) {
  const line = String(text || "");
  if (/snow|flurr|sleet|wintry|blizzard/i.test(line)) return "snow";
  if (/rain|drizzle|shower/i.test(line)) return "rain";
  return "";
}

function weatherMph(speed) {
  const nums = String(speed || "").match(/\d+/g);
  return nums ? Math.max(...nums.map(Number)) : 0;
}

function weatherPop(period) {
  const value = period && period.probabilityOfPrecipitation && period.probabilityOfPrecipitation.value;
  return Number.isFinite(value) ? value : null;
}

function weatherGlyph(name) {
  const path = {
    snow: `<path d="M12 2.5v19M4.8 7.2l14.4 9.6M19.2 7.2L4.8 16.8"/><path d="M12 6.2l-1.7 2.2M12 6.2l1.7 2.2M12 17.8l-1.7-2.2M12 17.8l1.7-2.2M7.2 9.2l2.4.2M16.8 9.2l-2.4.2M7.2 14.8l2.4-.2M16.8 14.8l-2.4-.2"/>`,
    rain: `<path d="M8 14.5a4 4 0 0 1 .4-8 3.3 3.3 0 0 1 6.3 1.1A3 3 0 0 1 16.6 14.5z"/><path d="M9 16.8v2.6M12 16.8v2.6M15 16.8v2.6"/>`,
    cloud: `<path d="M8 16a4 4 0 0 1 .4-8 3.3 3.3 0 0 1 6.3 1.1A3 3 0 0 1 16.6 16z"/>`,
    sun: `<circle cx="12" cy="12" r="3.2"/><path d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M18.4 5.6l-1.6 1.6M7.2 16.8l-1.6 1.6"/>`,
    wind: `<path d="M4 8.5h9.2a2 2 0 1 0-1.4-3.4M4 12.5h12a2 2 0 1 1-1.4 3.4M4 16.5h6"/>`,
    drop: `<path d="M12 3.2s4.6 5.4 4.6 8.6a4.6 4.6 0 0 1-9.2 0C7.4 8.6 12 3.2 12 3.2z"/>`,
    storm: `<path d="M8 13.2a3.6 3.6 0 0 1 .4-7.2 3 3 0 0 1 5.7 1A2.7 2.7 0 0 1 16.2 13z"/><path d="M12.6 13.2l-2.2 3.2h2.2L10.2 20"/>`,
  };
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${path[name] || path.cloud}</svg>`;
}

function weatherIco(name) {
  const hold = document.createElement("span");
  hold.className = "news-sky-ico";
  hold.innerHTML = weatherGlyph(name);
  return hold;
}

function weatherIcon(short, kind) {
  const line = String(short || "");
  if (/thunder|tstorm/i.test(line)) return "storm";
  if (kind === "snow" || /snow|flurr|sleet|wintry|blizzard/i.test(line)) return "snow";
  if (kind === "rain" || /rain|drizzle|shower/i.test(line)) return "rain";
  if (/sun|clear|fair/i.test(line)) return "sun";
  return "cloud";
}

function weatherCaption(hour) {
  if (hour.word === "Snow" || hour.word === "Rain") return hour.word;
  if (hour.kind && (hour.word === "Chance" || hour.word === "Slight")) return `${hour.word} ${hour.kind}`;
  if (/cloud/i.test(hour.short)) return "Cloudy";
  if (/sun|clear|fair/i.test(hour.short)) return "Clear";
  return hour.word === "Dry" ? "Dry" : (hour.word || "");
}

function weatherWhen(aim, tz) {
  return new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "long", hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(new Date(aim));
}

function weatherWord(kind, pop) {
  if (kind === "snow" && pop >= 60) return "Snow";
  if (kind === "rain" && pop >= 60) return "Rain";
  if (kind && pop >= 20) return "Chance";
  if (kind) return "Slight";
  return "Dry";
}

function weatherRow(period) {
  const pop = weatherPop(period);
  const kind = weatherKind(period.shortForecast);
  const bucket = kind === "snow" && pop >= 60 ? "snow" : kind === "rain" && pop >= 60 ? "rain" : kind && pop >= 20 ? "chance" : "";
  return { start: Date.parse(period.startTime), temp: Math.round(Number(period.temperature) || 0), pop, kind, bucket, word: weatherWord(kind, pop), wind: `${period.windDirection || ""} ${period.windSpeed || ""}`.trim(), mph: weatherMph(period.windSpeed), dir: WEATHER_DIR[period.windDirection] || "", short: period.shortForecast || "" };
}

function weatherRuns(hours) {
  const runs = [];
  let run = null;
  const close = () => { if (run) runs.push(run); run = null; };
  hours.forEach((hour) => {
    if (!hour.bucket) { close(); return; }
    if (!run || hour.bucket !== run.bucket || hour.start - run.end > 2 * 3600000) {
      close();
      run = { bucket: hour.bucket, start: hour.start, end: hour.start, pop: hour.pop || 0 };
      return;
    }
    run.end = hour.start;
    run.pop = Math.max(run.pop, hour.pop || 0);
  });
  close();
  return runs;
}

function weatherRange(start, end, tz) {
  const hours = Math.max(1, Math.round((end - start) / 3600000) + 1);
  return `${weatherFace(new Date(start).toISOString(), tz, true)} to ${weatherFace(new Date(end).toISOString(), tz, true)}, ${hours} hours`;
}

function weatherLong(runs, kick, tz) {
  const covers = (run) => run.start <= kick && run.end + 3600000 > kick;
  const on = runs.find((run) => covers(run) && run.bucket !== "chance");
  const chance = runs.find((run) => covers(run) && run.bucket === "chance");
  const lead = runs.filter((run) => run.bucket === "snow" && run.end < kick).sort((a, b) => b.end - a.end)[0];
  const bits = [];
  if (lead && !on) bits.push(`Snow runs ${weatherRange(lead.start, lead.end, tz)}, peak chance ${lead.pop}%.`);
  if (on) bits.push(`${on.bucket === "snow" ? "Snow" : "Rain"} covers the kickoff hour, ${weatherRange(on.start, on.end, tz)}.`);
  if (chance && !on) bits.push(`The kickoff hour sits in a chance, ${weatherRange(chance.start, chance.end, tz)}, peak ${chance.pop}%.`);
  if (!bits.length) bits.push("No snow or rain hour sits on kickoff in this forecast.");
  return bits.join(" ");
}

function weatherWatchLine(row) {
  const since = weatherSince(row.since);
  if (!row.last) return `Watching since ${since}.`;
  if (row.first && row.first.line !== row.last.line) return `Watching since ${since}. It changed. First read was ${row.first.line}. Now it is ${row.last.line}.`;
  return `Watching since ${since}. Kickoff hour: ${row.last.line}.`;
}

function weatherPlan(o) {
  const lines = [];
  const wind = o.mph >= 20 ? "Wind at 20 mph or more. Outdoor games since 2006 in that wind scored 36.2 points, about 9 fewer than a calm day, across 40 games. The winning margin did not move, so the points come off the total." : o.mph >= 15 ? "Wind in the 15 to 20 mph band. Outdoor games since 2006 scored 4.0 fewer points than calm games, across 182 games. The margin stayed about 11 points, so this hits the total. From 2020 to 2025 that wind went under the closing total 55% of the time, 42 of 76 games." : o.mph >= 10 ? "Wind in the 10 to 15 mph band. Outdoor games since 2006 scored 2.6 fewer points than calm games, across 702 games. From 2020 to 2025 that wind went under the closing total 59% of the time, 129 of 219 games." : `Wind at kickoff is ${o.mph} mph${o.dir ? ` out of the ${o.dir}` : ""}. Wind is not taking points off this total.`;
  lines.push(wind);
  const cut = "After the cut, snow games have gone under 45% of the time, 140 games, because the number is already lower.";
  const bet = "bet the under before they cut it.";
  const Bet = "Bet the under before they cut it.";
  const held = o.still ? "The total is still the price from before the note." : "Watch the total against the price from before the note.";
  const price = "The price this moves is the total.";
  if (o.moved) lines.push(`The total already moved off the price from before the note. That is the book's cut. ${o.locked || o.chance ? cut : "The move is the weather bet."} ${price}`);
  else if (o.locked && o.hoursOut > 30) lines.push(`Snow is on the kickoff hour, ${o.pop}%. ${held} ${price} Books cut a snow total the day before kickoff, once this hour locks in, not when the headline runs. Leave it today. The day before, if this hour still says snow and the total is still this number, ${bet} ${cut}`);
  else if (o.locked) lines.push(`Snow is on the kickoff hour, ${o.pop}%. ${held} ${price} ${Bet} ${cut}`);
  else if (o.chance) lines.push(`The kickoff hour is a ${o.pop}% chance of snow, not a lock. ${price} ${held} Books cut a snow total the day before, once this hour locks in, not when the headline runs. Leave it today. The day before, if this hour still says snow and the total is still this number, ${bet} ${cut} If this hour is dry by then, leave the total. Snow that finishes before the game is not that under.`);
  else if (o.kind === "rain" && o.pop >= 60) lines.push(`Rain is on the kickoff hour, ${o.pop}%. ${price} A tenth of an inch or more went under the closing total 64% of the time, 35 of 55 games. A quarter inch or more went under 68% of the time, 64 games. ${o.hoursOut > 30 ? `Leave it until the day before. If this hour still says rain and the total is still the pre-note number, ${bet}` : Bet}`);
  else if (o.kind === "rain") lines.push(`The kickoff hour is a ${o.pop}% chance of rain. ${price} The under rate is the tenth-of-an-inch band, 64% under, 35 of 55 games, and that band is not on this hour yet. Leave the total until the day before shows that rain.`);
  else lines.push(`The kickoff hour is dry. ${price} This note is not a bet today. The day before, if snow or a tenth of an inch of rain is on this hour and the total is still the pre-note number, ${bet}`);
  lines.push(o.hoursOut > 36 ? "It is more than a day and a half out. The storm can sit on this address and still miss the kickoff hour. The day before the game is when that hour holds. The morning of the game, the start time can still shift by an hour. That is when the book moves the total." : o.hoursOut > 12 ? "This is the day-before window. The kickoff hour is the read, and the book is in the hours when it cuts the total." : "This is inside the last half day. The kickoff hour is as set as it gets before the radar.");
  return lines;
}

function weatherBoard(host, hours, kick, known) {
  const board = weatherEl("div", "news-sky-hours");
  hours.forEach((hour) => {
    const on = known && Math.abs(hour.start - kick) < 45 * 60 * 1000;
    const face = weatherFace(new Date(hour.start).toISOString(), host.dataset.tz, false);
    const col = weatherEl("div", `news-sky-hour${hour.bucket ? ` is-${hour.bucket}` : ""}${on ? " is-kick" : ""}`);
    col.title = [on ? "Kickoff hour." : "", hour.short, hour.wind].filter(Boolean).join(" ");
    col.append(weatherEl("b", "", face));
    if (on) col.append(weatherEl("b", "news-sky-kickmark", "Kick"));
    col.append(weatherIco(weatherIcon(hour.short, hour.kind)));
    col.append(weatherEl("span", "news-sky-cap", weatherCaption(hour)));
    col.append(weatherEl("span", "news-sky-temp", `${hour.temp}°`));
    const pop = weatherEl("span", "news-sky-pop");
    pop.append(weatherIco("drop"), document.createTextNode(hour.pop == null ? "—" : `${hour.pop}%`));
    col.append(pop);
    const wind = weatherEl("span", "news-sky-wind");
    wind.append(weatherIco("wind"), document.createTextNode(hour.mph ? `${hour.mph} mph` : "Calm"));
    col.append(wind);
    board.append(col);
  });
  host.append(board);
}

function weatherTiles(host, periods, aim, known) {
  const board = weatherEl("div", "news-sky-periods");
  periods.forEach((period) => {
    const kind = weatherKind(period.shortForecast);
    const pop = weatherPop(period);
    const start = Date.parse(period.startTime);
    const end = Date.parse(period.endTime || "") || start + 12 * 3600000;
    const on = known && start <= aim && end > aim;
    const tile = weatherEl("div", `news-sky-period${kind ? ` is-${kind}` : ""}${on ? " is-kick" : ""}`);
    tile.append(weatherEl("b", "", period.name));
    if (on) tile.append(weatherEl("b", "news-sky-kickmark", "Game"));
    tile.append(weatherIco(weatherIcon(period.shortForecast, kind)));
    tile.append(weatherEl("span", "news-sky-temp", `${period.temperature}°`));
    const chance = weatherEl("span", "news-sky-pop");
    chance.append(weatherIco("drop"), document.createTextNode(pop == null ? "—" : `${pop}%`));
    tile.append(chance);
    tile.append(weatherEl("i", "", period.shortForecast || ""));
    board.append(tile);
  });
  host.append(board);
}

function weatherPaint(host, yard, pack, item, roof) {
  const tz = yard[4];
  host.dataset.tz = tz;
  const hourly = (pack.hourly || []).map(weatherRow).filter((hour) => Number.isFinite(hour.start));
  const kick = Date.parse(weatherKick(item && item.match) || "");
  let aim = Number.isFinite(kick) ? kick : 0;
  let known = Number.isFinite(kick);
  if (!aim) {
    const sunday = (pack.hourly || []).find((period) => {
      const stamp = weatherStamp(period.startTime, tz);
      return weatherWeekday(stamp) === 0 && stamp.slice(11, 13) === "13" && Date.parse(period.startTime) > Date.now() - 3600000;
    });
    aim = sunday ? Date.parse(sunday.startTime) : (hourly.find((hour) => hour.start > Date.now()) || hourly[0] || {}).start || 0;
  }
  const wide = hourly.filter((hour) => hour.start >= aim - 36 * 3600000 && hour.start <= aim + 8 * 3600000);
  const shown = hourly.filter((hour) => hour.start >= aim - 4 * 3600000 && hour.start <= aim + 6 * 3600000);
  const kickHour = shown.reduce((best, hour) => (!best || Math.abs(hour.start - aim) < Math.abs(best.start - aim) ? hour : best), null);
  const reached = hourly.length && aim <= hourly[hourly.length - 1].start + 3600000;
  const periods = (pack.periods || []).filter((period) => {
    const start = Date.parse(period.startTime);
    const end = Date.parse(period.endTime || "") || start + 12 * 3600000;
    return end > aim - 36 * 3600000 && start < aim + 8 * 3600000;
  }).slice(-4);
  const hit = periods.find((period) => Date.parse(period.startTime) <= aim && (Date.parse(period.endTime || "") || Date.parse(period.startTime) + 12 * 3600000) > aim);
  const lead = periods.filter((period) => (Date.parse(period.endTime || "") || 0) <= aim && weatherKind(period.shortForecast) === "snow").sort((a, b) => Date.parse(b.startTime) - Date.parse(a.startTime))[0];
  const snap = kickHour ? { line: `${known ? weatherFace(new Date(aim).toISOString(), tz, true) : "Sunday afternoon"}, ${kickHour.pop == null ? "no chance listed" : `${kickHour.pop}%`} ${kickHour.word.toLowerCase()}, ${kickHour.temp}°${kickHour.dir ? `, ${kickHour.dir} ${kickHour.mph} mph` : ""}` } : { line: "the hourly forecast does not reach kickoff yet" };
  const saved = weatherKeep(item.match || yard[0], snap);
  const reads = (item && item.read) || [];
  host.replaceChildren(weatherEl("p", "", weatherWatchLine(saved)));
  host.append(weatherEl("p", "news-sky-place", `${yard[0]}, ${yard[1]}`));
  const kickoff = weatherEl("p", "news-sky-kick");
  kickoff.append(weatherEl("b", "", "Kickoff"));
  kickoff.append(document.createTextNode(known ? weatherWhen(aim, tz) : "Time is not on the card. This is Sunday afternoon."));
  host.append(kickoff);
  if (roof) host.append(weatherEl("p", "", `${roof} These readings are outside the building. If they shut the roof, this weather is not the bet.`));
  host.append(weatherEl("p", "news-sky-source", "National Weather Service forecast for this address."));
  if (periods.length) weatherTiles(host, periods, aim, known);
  if (shown.length && reached) weatherBoard(host, shown, aim, known);
  else host.append(weatherEl("p", "", "The hour-by-hour forecast does not reach kickoff yet. It opens about six days out. The monitor stays on this game, and that is when the kickoff hour becomes a bet."));
  if (hit && hit.detailedForecast) host.append(weatherEl("p", "", `${hit.name}, for this address: ${hit.detailedForecast}`));
  if (lead && lead !== hit && lead.detailedForecast) host.append(weatherEl("p", "", `${lead.name}, before that: ${lead.detailedForecast}`));
  if (wide.length && reached) host.append(weatherEl("p", "", weatherLong(weatherRuns(wide), aim, tz)));
  if (kickHour && reached) weatherPlan({ mph: kickHour.mph, dir: kickHour.dir, pop: kickHour.pop == null ? 0 : kickHour.pop, kind: kickHour.kind, locked: kickHour.bucket === "snow", chance: kickHour.bucket === "chance" && kickHour.kind === "snow", still: reads.some((text) => /total is still/i.test(text)), moved: reads.some((text) => /total\b/i.test(text) && /moved to/i.test(text)), hoursOut: (aim - Date.now()) / 3600000 }).forEach((text) => host.append(weatherEl("p", "", text)));
  host.append(weatherEl("p", "news-sky-source", "Forecast: National Weather Service grid for this address. Snow games: outdoor since 2000. Rain unders: open-air games, 2020–2025. Wind points: outdoor games, 2006–2025."));
}

function weatherLoad(lat, lon) {
  const key = `${lat},${lon}`;
  const hit = weatherDiveCache.get(key);
  if (hit && Date.now() - hit.at < 20 * 60 * 1000) return Promise.resolve(hit);
  return fetch(`https://api.weather.gov/points/${lat},${lon}`, { headers: { Accept: "application/geo+json" } }).then((response) => response.json()).then((data) => {
    const props = (data && data.properties) || {};
    if (!props.forecast || !props.forecastHourly) throw new Error("no grid");
    return Promise.all([fetch(props.forecast, { headers: { Accept: "application/geo+json" } }).then((response) => response.json()), fetch(props.forecastHourly, { headers: { Accept: "application/geo+json" } }).then((response) => response.json())]);
  }).then(([forecast, hourly]) => {
    const pack = { at: Date.now(), periods: (forecast.properties && forecast.properties.periods) || [], hourly: (hourly.properties && hourly.properties.periods) || [] };
    weatherDiveCache.set(key, pack);
    return pack;
  });
}

function weatherMark(row) {
  const head = row && row.querySelector(".news-head");
  if (!head || head.querySelector(".news-watch")) return;
  const mark = weatherEl("span", "news-watch", "Watching");
  head.insertBefore(mark, head.querySelector(".news-fold"));
}

function weatherDive(block, item) {
  const row = block.querySelector(".news-row");
  const host = weatherEl("div", "news-sky");
  const tags = block.querySelector(".news-tags");
  block.insertBefore(host, tags || null);
  const home = weatherHome(item && item.match);
  const roof = WEATHER_ROOF[home];
  if (roof && /closed/.test(roof[2])) {
    host.append(weatherEl("p", "news-sky-place", `${roof[0]}, ${roof[1]}`));
    host.append(weatherEl("p", "", `${roof[2]} Wind and snow stay outside this game.`));
    return;
  }
  const yard = WEATHER_YARD[home];
  if (!yard) {
    host.append(weatherEl("p", "", roof ? `${roof[0]}, ${roof[1]}. ${roof[2]}` : "This stadium address is not on the card yet."));
    return;
  }
  weatherMark(row);
  weatherKeep(item.match || yard[0]);
  host.append(weatherEl("p", "news-sky-place", `${yard[0]}, ${yard[1]}`));
  host.append(weatherEl("p", "", "Reading the National Weather Service forecast for this address."));
  weatherLoad(yard[2], yard[3]).then((pack) => {
    if (host.isConnected) weatherPaint(host, yard, pack, item, roof ? roof[2] : "");
  }).catch(() => {
    if (host.isConnected) host.append(weatherEl("p", "", "The National Weather Service forecast for this address did not come back. The watch stays on."));
  });
}
