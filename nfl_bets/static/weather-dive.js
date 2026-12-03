/** Stadium forecast for a weather note: wind and precipitation at the address, then what that weather has done to games. */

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

const weatherDiveCache = new Map();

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
  if (!iso) return "";
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(iso)).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

function weatherWeekday(stamp) {
  const [year, month, day] = stamp.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

function weatherHour(hourly, kick, tz) {
  const times = (hourly && hourly.time) || [];
  if (!times.length) return -1;
  const want = kick ? weatherStamp(kick, tz).slice(0, 13) : "";
  if (want.length === 13) {
    const exact = times.findIndex((stamp) => stamp.slice(0, 13) === want);
    if (exact >= 0) return exact;
  }
  const today = weatherStamp(new Date().toISOString(), tz);
  return times.findIndex((stamp) => weatherWeekday(stamp) === 0 && stamp.slice(11, 13) === "13" && stamp >= today);
}

function weatherCompass(deg) {
  const names = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];
  const n = Number(deg);
  if (!Number.isFinite(n)) return "";
  return names[Math.round(n / 45) % 8];
}

function weatherCodeSnow(code) {
  const n = Number(code);
  return (n >= 71 && n <= 77) || n === 85 || n === 86;
}

function weatherCodeRain(code) {
  const n = Number(code);
  return (n >= 51 && n <= 67) || (n >= 80 && n <= 82) || n >= 95;
}

function weatherPast(read) {
  const lines = [];
  const wind = read.wind;
  if (wind >= 20) lines.push("Wind at 20 mph or more. Outdoor games since 2006 in that wind scored 36.2 points, about 9 fewer than a calm day. That is 40 games. The winning margin did not move, so the points come off the total.");
  else if (wind >= 15) lines.push("Wind in the 15 to 20 mph band. Outdoor games since 2006 scored 41.1 points, 4.0 fewer than calm games under 5 mph, across 182 games. The winning margin stayed about 11 points, so this hits the total, not the spread. From 2020 to 2025, wind at 15 to 19 mph went under the closing total 55% of the time, 42 of 76 games. The book already posts a lower total in that wind.");
  else if (wind >= 10) lines.push("Wind in the 10 to 15 mph band. Outdoor games since 2006 scored 42.1 points, 2.6 fewer than calm games, across 702 games. The margin did not change. From 2020 to 2025 that wind went under the closing total 59% of the time, 129 of 219 games.");
  else lines.push("Wind under 10 mph. Since 2006 that air scores like a calm day, about 45 points. Wind is not taking points off this total.");
  if (read.snow) lines.push(wind >= 15 ? "Snow is on this forecast, with that wind. Snow alone, since 2000, scored 43.3 against a closing total of 41.3 and went under only 45% of the time, 140 games. The number is usually already cut. Snow with wind at 15 mph or more went under 63% of the time, and that is 32 games." : "Snow is on this forecast. Since 2000, snow games scored 43.3 against a closing total of 41.3 and went under 45% of the time, 140 games. The total is usually already lower before kickoff.");
  else if (read.wet) lines.push("Rain is on this forecast. A tenth of an inch or more went under the closing total 64% of the time from 2020 to 2025, 35 of 55 games, about 3.4 points under the number. A quarter inch or more went under 68% of the time since 2000, 64 games.");
  else if (read.pop >= 30) lines.push("Precipitation is a live chance, not a washout yet. The under rate jumps once the rain reaches a tenth of an inch. That band went under 64% of the time.");
  if (read.temp <= 32 && wind >= 15) lines.push("Freezing air with wind at 15 mph or more scored 38.5 against a line of 39.3, under 53% of the time, 61 games.");
  return lines;
}

function weatherBars(hours, pick, max, color) {
  const w = 320;
  const h = 78;
  const n = hours.length || 1;
  const gap = 8;
  const bw = (w - gap * (n + 1)) / n;
  const bars = hours.map((hour, index) => {
    const value = Number(hour[pick]) || 0;
    const bh = Math.max(2, Math.round((value / max) * 52));
    const x = gap + index * (bw + gap);
    const y = 58 - bh;
    return `<rect x="${x.toFixed(1)}" y="${y}" width="${bw.toFixed(1)}" height="${bh}" rx="2" fill="${color}"></rect><text x="${(x + bw / 2).toFixed(1)}" y="72" text-anchor="middle" fill="#9fb3c8" font-size="10">${hour.label}</text>`;
  }).join("");
  return `<svg viewBox="0 0 ${w} ${h}" role="img">${bars}</svg>`;
}

function weatherRead(hourly, index) {
  const at = (key) => Number((hourly[key] || [])[index]);
  const from = Math.max(0, index - 1);
  const to = Math.min((hourly.time || []).length, index + 4);
  const slice = (key) => (hourly[key] || []).slice(from, to);
  const hours = (hourly.time || []).slice(from, to).map((stamp, atIndex) => {
    const hour = Number(stamp.slice(11, 13));
    const label = hour % 12 === 0 ? "12" : String(hour % 12);
    return { label, wind: Math.round(slice("wind_speed_10m")[atIndex] || 0), gust: Math.round(slice("wind_gusts_10m")[atIndex] || 0), pop: Math.round(slice("precipitation_probability")[atIndex] || 0), rain: Number(slice("precipitation")[atIndex]) || 0, snow: Number(slice("snowfall")[atIndex]) || 0 };
  });
  const code = at("weather_code");
  return {
    wind: Math.round(at("wind_speed_10m") || 0),
    gust: Math.round(at("wind_gusts_10m") || 0),
    dir: weatherCompass(at("wind_direction_10m")),
    temp: Math.round(at("temperature_2m") || 0),
    pop: Math.round(at("precipitation_probability") || 0),
    snow: weatherCodeSnow(code) || slice("snowfall").some((n) => n > 0),
    wet: weatherCodeRain(code) || slice("precipitation").some((n) => n >= 0.02),
    hours,
  };
}

function weatherPaint(host, yard, read, kickKnown, roof) {
  const where = `${yard[0]}, ${yard[1]}`;
  const windMax = Math.max(20, ...read.hours.map((hour) => hour.gust || hour.wind));
  const place = document.createElement("p");
  place.className = "news-sky-place";
  place.textContent = where;
  const now = document.createElement("p");
  const gust = read.gust > read.wind ? `, gusts ${read.gust}` : "";
  now.textContent = `${read.dir ? `${read.dir[0].toUpperCase()}${read.dir.slice(1)} wind` : "Wind"} ${read.wind} mph${gust}. ${read.temp}° at ${kickKnown ? "kickoff" : "Sunday afternoon"}. Precipitation chance ${read.pop}%.`;
  const charts = document.createElement("div");
  charts.className = "news-sky-charts";
  charts.innerHTML = `<div class="news-sky-chart"><b>Wind, mph</b>${weatherBars(read.hours, "wind", windMax, "#ffc56b")}</div><div class="news-sky-chart"><b>Precipitation chance</b>${weatherBars(read.hours, "pop", 100, "#7ec8ff")}</div>`;
  host.replaceChildren(place, now, charts);
  if (roof) host.insertBefore(Object.assign(document.createElement("p"), { textContent: roof }), place);
  weatherPast(read).forEach((text) => host.append(Object.assign(document.createElement("p"), { textContent: text })));
  host.append(Object.assign(document.createElement("p"), { className: "news-sky-source", textContent: "Wind points: outdoor games at the stadium, 2006–2025. Closing unders: open-air games, 2020–2025. Snow and heavy rain: outdoor games since 2000." }));
}

function weatherDive(row, item) {
  const host = document.createElement("div");
  host.className = "news-sky";
  row.append(host);
  const home = weatherHome(item && item.match);
  const roof = WEATHER_ROOF[home];
  if (roof && /closed/.test(roof[2])) {
    host.append(Object.assign(document.createElement("p"), { className: "news-sky-place", textContent: `${roof[0]}, ${roof[1]}` }));
    host.append(Object.assign(document.createElement("p"), { textContent: `${roof[2]} Wind and snow stay outside this game.` }));
    return;
  }
  const yard = WEATHER_YARD[home];
  if (!yard) {
    host.append(Object.assign(document.createElement("p"), { textContent: roof ? `${roof[0]}, ${roof[1]}. ${roof[2]}` : "This stadium address is not on the card yet." }));
    return;
  }
  const kick = weatherKick(item.match);
  const key = `${yard[2]},${yard[3]}|${kick}`;
  const apply = (hourly) => {
    if (!host.isConnected || !hourly) return;
    const index = weatherHour(hourly, kick, yard[4]);
    if (index < 0) return;
    weatherPaint(host, yard, weatherRead(hourly, index), !!kick, roof ? `${roof[2]} These readings are outside the building.` : "");
  };
  if (weatherDiveCache.has(key)) { apply(weatherDiveCache.get(key)); return; }
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${yard[2]}&longitude=${yard[3]}&hourly=temperature_2m,precipitation_probability,precipitation,snowfall,wind_speed_10m,wind_gusts_10m,wind_direction_10m,weather_code&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch&timezone=${encodeURIComponent(yard[4])}&forecast_days=10`;
  fetch(url).then((response) => response.json()).then((data) => {
    if (data && data.hourly) weatherDiveCache.set(key, data.hourly);
    apply(data && data.hourly);
  }).catch(() => { if (host.isConnected) host.append(Object.assign(document.createElement("p"), { textContent: "The stadium forecast did not come back." })); });
}
