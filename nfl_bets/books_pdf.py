#!/usr/bin/env python3
"""What it costs to put DraftKings, theScore, BetMGM, bet365, and Hard Rock on the card."""

from __future__ import annotations

from datetime import date
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import KeepTogether, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

NAVY = colors.HexColor("#0E1A2B")
INK = colors.HexColor("#1A1F28")
MUTED = colors.HexColor("#5C6570")
RED = colors.HexColor("#9D2A32")
RULE = colors.HexColor("#D5D0C8")
HEAD = colors.HexColor("#F4EFE6")
ROOT = Path(__file__).resolve().parents[1]


def main() -> None:
    for folder in (ROOT, ROOT / "docs"):
        folder.mkdir(parents=True, exist_ok=True)
        path = folder / "Parlay of the Day - The Other Books.pdf"
        _write(path)
        print(path)


def _write(path: Path) -> None:
    today = date.today()
    doc = SimpleDocTemplate(
        str(path), pagesize=letter,
        leftMargin=0.7 * inch, rightMargin=0.7 * inch,
        topMargin=0.6 * inch, bottomMargin=0.55 * inch,
        title="The other books", author="Parlay of the Day",
    )
    style = _styles()
    story: list = [
        Paragraph("The bill", style["kicker"]),
        Paragraph("The other books", style["title"]),
        Paragraph(f"{today:%B} {today.day}, {today.year}  ·  DraftKings, theScore, BetMGM, bet365, and Hard Rock", style["sub"]),
        Paragraph(
            "DraftKings, BetMGM, and the US theScore price are already in the feed this desk calls. "
            "Showing those three on the card is code, and the extra bill is $0. "
            "bet365 is $299 a month, and that feed is missing the NFL prop ladders this desk lives on. "
            "Hard Rock is a separate check against the Florida app, and the plan that matches is $59, $99, or $299.",
            style["verdict"],
        ),
        Paragraph("What you already pay for", style["h"]),
        Paragraph(
            "The board, the props, the parlays, the news notes, and the movement chart are a FanDuel pull. That pull has no vendor bill. "
            "A second feed, SportsGameOdds, is already called for the juice-free line. "
            "The request asks for nine books: FanDuel, DraftKings, BetMGM, Caesars, ESPN BET, Bovada, Unibet, PointsBet, and William Hill. "
            "Those nine are the free Amateur plan. The desk caps itself at 80 events a day, which is about 2,400 events a month, under that plan's 2,500. "
            "The American price from DraftKings and BetMGM comes back in that response and is thrown away. Only the average is kept.",
            style["body"],
        ),
        Paragraph(
            "Open the SportsGameOdds account page and read the plan name before you buy anything. "
            "If the account is already Rookie or Pro, the upgrades below that sit on that plan are already paid.",
            style["body"],
        ),
        Paragraph("The monthly cost", style["h"]),
        Paragraph(
            "SportsGameOdds charges per game returned, not per book. Adding a book to a request you already make does not add to the object count. "
            "You pay only when the book is locked to a higher plan. Prices below are from sportsgameodds.com/pricing on this date.",
            style["body"],
        ),
        Spacer(1, 3),
        _table(style, [
            ["Book", "Plan", "A month", "What that money buys"],
            ["DraftKings", "Amateur, already on the request", "$0", "The American price is already in the payload. The card has to keep it."],
            ["BetMGM", "Amateur, already on the request", "$0", "Same request, same payload, same work."],
            ["theScore, US app", "ESPN BET, on the free nine", "$0", "The Odds API lists that key as theScore Bet, formerly ESPN Bet. One game has to match the app."],
            ["theScore Bet, Canada", "Rookie", "$99", "Moneylines, spreads, and totals only. Their own page says this book has no player props. Do not buy it for this desk."],
            ["bet365", "Pro", "$299", "Locked to Pro. Their page says it is absent from NFL passing, rushing, and receiving props, and from NBA combo props."],
            ["Hard Rock", "Confirm the plan", "$59, $99, or $299", "Not on the free nine. Buy the feed whose Florida price matches the app, including one ladder."],
        ], [1.35 * inch, 1.7 * inch, 1.15 * inch, 2.9 * inch]),
        Paragraph("What you do, in order", style["h"]),
        Paragraph("1. Read the plan name on the SportsGameOdds account. Write down Amateur, Rookie, or Pro.", style["body"]),
        Paragraph(
            "2. DraftKings and BetMGM need no sample and no card. They are already requested. "
            "The site change is to keep each book's American odds at the same number as the FanDuel line, and to print one line when the membership book is that book: DraftKings has this at -115. "
            "FanDuel stays the price the card is built on.",
            style["body"],
        ),
        Paragraph(
            "3. theScore. Open the app on one game that is also on the desk. Write down the moneyline, one player over, and one ladder. "
            "Ask the current key for that game with bookmakerID=espnbet. If all three match, label that row theScore for members who picked it. "
            "If they do not match, stop. The Canadian book, bookmakerID=thescorebet, is the $99 plan and it will not price a prop.",
            style["body"],
        ),
        Paragraph(
            "4. bet365. Do not enter the card yet. Ask SportsGameOdds for one NFL game and one NBA game on bookmakerID=bet365: the moneyline, a passing-yards or points ladder, and one player over. "
            "If those prices match the bet365 app, Pro is $299 a month, billed on a 7-day trial that requires a card. "
            "If the ladders come back empty, that $299 does not price the recommended list. Leave bet365 off the book picker.",
            style["body"],
        ),
        Paragraph(
            "5. Hard Rock. This is the check already written in the Hard Rock prices note. "
            "Open the Florida app. Write down the moneyline, one player over, and one ladder. "
            "Send that game to two feeds and keep the one that matches all three on the Florida book.",
            style["body"],
        ),
        Paragraph("Hard Rock, the two feeds", style["h"]),
        _table(style, [
            ["Feed", "The published price", "The catch"],
            ["SportsGameOdds", "Rookie is $99 a month for 77 books and 100,000 games. Pro is $299, unlimited games, sub-minute refresh. Both have a 7-day trial.", "Hard Rock is not on the free nine. Their book list has to name the plan before you pay. A directory on this date still said \"from $149,\" which is not a plan on their pricing page."],
            ["The Odds API", "$30 for 20,000 credits, $59 for 100,000, $119 for 5 million. A prop call spends one credit per market per region per game. The free key is 500 credits.", "hardrockbet_fl fills only when Florida's price differs from the shared key. Player props are a separate call per game. Ladders are another market. One pull of the desk's short prop list on a busy night fits $30. A day's open, a later check, and the ladders fit $59. The $119 plan is more than this desk needs."],
        ], [1.25 * inch, 2.85 * inch, 3.0 * inch]),
        Paragraph(
            "If the bet365 sample matched and you are already on SportsGameOdds Pro, ask whether Hard Rock is on that same plan. "
            "One $299 payment covers both books. You do not also buy The Odds API. "
            "If bet365's ladders are empty and Hard Rock matches The Odds API, the Hard Rock bill is $59 and the other three books stay at $0.",
            style["body"],
        ),
        KeepTogether([
            Paragraph("The three bills", style["h"]),
            Paragraph("Show DraftKings, BetMGM, and the US theScore price, after the theScore app matches ESPN BET: $0 a month.", style["body"]),
            Paragraph("Add Hard Rock after the Florida app matches, and skip bet365: $59 on The Odds API, or $99 to $299 on SportsGameOdds once they name the plan.", style["body"]),
            Paragraph("Add bet365 after its ladders match the app: $299. Hard Rock on that same Pro plan does not add a second bill.", style["body"]),
            Paragraph("The high case, bet365 on Pro and Hard Rock only on the other feed: $299 plus $59, so $358 a month.", style["body"]),
        ]),
        Paragraph("What changes on the site after a price matches", style["h"]),
        Paragraph(
            "The FanDuel reader stays. The fair tick already walks these events. It keeps each matching book's American odds on the pick, next to FanDuel's number. "
            "The card price stays FanDuel's until a week of recommended bets has graded with both numbers stored. "
            "Then the line that says the prices are FanDuel's can name the book on the membership. "
            "A same-game parlay stays on FanDuel. Each book's parlay button charges its own number, and none of these feeds is that button.",
            style["body"],
        ),
        Paragraph(
            "The key goes in Cursor secrets. It stays out of the repo. "
            "Copying a sportsbook's site, or putting a member password on the server, is off the table. Hard Rock's published terms license the content for personal use.",
            style["body"],
        ),
        Paragraph("Where to put the key, and what not to touch", style["h"]),
        Paragraph("1. Account page first. Know the plan before a sample, so a blank bet365 or theScore row is read as a locked book and not as a broken request.", style["body"]),
        Paragraph("2. Three prices from the app for theScore, then for bet365, then for Hard Rock. Keep a feed only when the ladder matches.", style["body"]),
        Paragraph("3. Put a new key in Cursor secrets under its own name. Leave the FanDuel pull running.", style["body"]),
        Paragraph("4. Keep the book's American odds on the pick. Print one line for the membership book. Grade a week beside FanDuel.", style["body"]),
        Paragraph("5. Change the membership note, and add bet365 to the book list, only after that week's prices are the ones in the app.", style["body"]),
        Paragraph(
            "Sources read December 2, 2026: sportsgameodds.com/pricing, the DraftKings, BetMGM, theScore Bet, and bet365 pages on that site, "
            "the-odds-api.com bookmaker list (espnbet as theScore Bet, formerly ESPN Bet; hardrockbet and hardrockbet_fl), "
            "and The Odds API plan sizes as published that day ($30, $59, $119). Confirm each price on the vendor's page before the card is charged. "
            "The Hard Rock terms and the three-price check are the same ones in the Hard Rock prices note of November 25, 2026.",
            style["foot"],
        ),
    ]
    doc.build(story)


def _table(style: dict, rows: list[list[str]], widths: list) -> Table:
    body = [[Paragraph(cell, style["th"] if i == 0 else style["td"]) for cell in row] for i, row in enumerate(rows)]
    table = Table(body, colWidths=widths)
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), HEAD),
        ("TEXTCOLOR", (0, 0), (-1, 0), NAVY),
        ("BACKGROUND", (0, 1), (-1, -1), colors.white),
        ("GRID", (0, 0), (-1, -1), 0.3, RULE),
        ("LEFTPADDING", (0, 0), (-1, -1), 4),
        ("RIGHTPADDING", (0, 0), (-1, -1), 4),
        ("TOPPADDING", (0, 0), (-1, -1), 3),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
    ]))
    return table


def _styles() -> dict:
    base = getSampleStyleSheet()
    return {
        "kicker": ParagraphStyle("K", parent=base["Normal"], fontName="Helvetica", fontSize=8, leading=10, textColor=RED, alignment=TA_CENTER, spaceAfter=3),
        "title": ParagraphStyle("T", parent=base["Title"], fontName="Times-Bold", fontSize=18, leading=21, textColor=NAVY, alignment=TA_CENTER, spaceAfter=2),
        "sub": ParagraphStyle("S", parent=base["Normal"], fontName="Helvetica", fontSize=9, leading=12, textColor=MUTED, alignment=TA_CENTER, spaceAfter=8),
        "verdict": ParagraphStyle("V", parent=base["Normal"], fontName="Times-Italic", fontSize=11, leading=14.5, textColor=NAVY, alignment=TA_LEFT, spaceBefore=2, spaceAfter=6),
        "h": ParagraphStyle("H", parent=base["Heading2"], fontName="Times-Bold", fontSize=12.5, leading=15, textColor=NAVY, spaceBefore=10, spaceAfter=3),
        "body": ParagraphStyle("B", parent=base["Normal"], fontName="Times-Roman", fontSize=10, leading=13, textColor=INK, alignment=TA_LEFT, spaceAfter=5),
        "th": ParagraphStyle("TH", parent=base["Normal"], fontName="Times-Bold", fontSize=8, leading=10, textColor=NAVY),
        "td": ParagraphStyle("TD", parent=base["Normal"], fontName="Times-Roman", fontSize=8, leading=10.5, textColor=INK),
        "foot": ParagraphStyle("F", parent=base["Normal"], fontName="Helvetica", fontSize=7.5, leading=9.5, textColor=MUTED, spaceBefore=10),
    }


if __name__ == "__main__":
    main()
