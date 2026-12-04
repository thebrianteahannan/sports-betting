/** A bonus bet does not return the stake. Size the other book's side so both results pay the same. */

function bonusOdds(raw) {
  const text = String(raw || "").trim().toLowerCase();
  if (text === "even" || text === "ev") return 100;
  const n = Number(text.replace(/[^\d.+-]/g, ""));
  if (!Number.isFinite(n) || Math.abs(n) < 100) return null;
  return n;
}

function bonusCash(n) {
  const v = Math.round(Number(n) * 100) / 100;
  if (!Number.isFinite(v)) return "";
  return Math.abs(v - Math.round(v)) < 0.005 ? String(Math.round(v)) : v.toFixed(2);
}

function bonusWin(stake, odds) {
  return odds > 0 ? stake * odds / 100 : stake * 100 / Math.abs(odds);
}

function bonusDecimal(odds) {
  return odds > 0 ? 1 + odds / 100 : 1 + 100 / Math.abs(odds);
}

function bonusHedgeSay(stake, bonus, hedge, book, other) {
  const win = bonusWin(stake, bonus);
  const cover = win / bonusDecimal(hedge);
  const keep = win - cover;
  const at = (name, odds) => { const price = odds > 0 ? `+${odds}` : String(odds); return name ? `${name} at ${price}` : price; };
  const bonusAt = at(book, bonus);
  const hedgeAt = at(other, hedge);
  return `Put $${bonusCash(cover)} on ${hedgeAt}. The bonus is ${bonusAt}. The bonus hits, you keep $${bonusCash(keep)}. The hedge hits, you keep $${bonusCash(keep)}. That is $${bonusCash(keep)} either way, from a $${bonusCash(stake)} bonus.`;
}

function bonusHedgeCard() {
  const card = document.createElement("form");
  card.className = "bonus-hedge";
  card.addEventListener("submit", (event) => event.preventDefault());
  card.innerHTML = `<details><summary>Bonus bet tool</summary><p>A bonus bet does not pay your stake back. Bet the bonus at one book. Cover the other side with your own money.</p><div class="bonus-hedge-grid"><label>Bonus $<input name="stake" inputmode="decimal" value="100" autocomplete="off"></label><label>Book with the bonus<input name="book" placeholder="Hard Rock" autocomplete="off"></label><label>Bonus odds<input name="bonus" inputmode="text" placeholder="+300" autocomplete="off"></label><label>Hedge odds<input name="hedge" inputmode="text" placeholder="-280" autocomplete="off"></label><label>Other book<input name="other" placeholder="FanDuel" autocomplete="off"></label></div><p class="bonus-hedge-out"></p></details>`;
  const out = card.querySelector(".bonus-hedge-out");
  const paint = () => {
    const stake = Number(String(card.stake.value || "").replace(/[^0-9.]/g, ""));
    const bonus = bonusOdds(card.bonus.value);
    const hedge = bonusOdds(card.hedge.value);
    if (!(stake > 0) || bonus == null || hedge == null) {
      out.textContent = "Type the bonus and both prices. They have to be the two sides of the same bet.";
      return;
    }
    out.textContent = bonusHedgeSay(stake, bonus, hedge, card.book.value.trim(), card.other.value.trim());
  };
  card.addEventListener("input", paint);
  paint();
  return card;
}
