"""Beat names for the clubs on the board. NFL lists copied from the fantasy desk."""

from __future__ import annotations

NFL_NATIONAL: tuple[str, ...] = (
    "Adam Schefter",
    "Ian Rapoport",
    "Mike Garafolo",
    "Tom Pelissero",
    "Jordan Schultz",
    "Dianna Russini",
    "Jay Glazer",
    "Josina Anderson",
    "Jeremy Fowler",
    "Albert Breer",
    "Field Yates",
    "Mike Florio",
)

NBA_NATIONAL: tuple[str, ...] = (
    "Shams Charania",
    "Adrian Wojnarowski",
    "Chris Haynes",
    "Marc Stein",
)

NHL_NATIONAL: tuple[str, ...] = (
    "Elliotte Friedman",
    "Pierre LeBrun",
    "Frank Seravalli",
)

NATIONAL = {"NFL": NFL_NATIONAL, "NBA": NBA_NATIONAL, "NHL": NHL_NATIONAL}

# First name the line should say when the headline is theirs.
VOICE: dict[str, str] = {
    "shams charania": "Shams",
    "adrian wojnarowski": "Woj",
    "chris haynes": "Haynes",
    "marc stein": "Stein",
    "adam schefter": "Schefter",
    "ian rapoport": "Rapoport",
    "mike garafolo": "Garafolo",
    "tom pelissero": "Pelissero",
    "jordan schultz": "Schultz",
    "dianna russini": "Russini",
    "jay glazer": "Glazer",
    "josina anderson": "Anderson",
    "jeremy fowler": "Fowler",
    "albert breer": "Breer",
    "field yates": "Yates",
    "mike florio": "Florio",
    "elliotte friedman": "Friedman",
    "pierre lebrun": "LeBrun",
    "frank seravalli": "Seravalli",
}

NFL_BEATS: dict[str, tuple[str, ...]] = {
    "ARI": ("Darren Urban", "Josh Weinfuss"),
    "ATL": ("D. Orlando Ledbetter", "Tori McElhaney"),
    "BAL": ("Jeff Zrebiec", "Jonas Shaffer"),
    "BUF": ("Joe Buscaglia", "Sal Capaccio"),
    "CAR": ("Joe Person", "David Newton"),
    "CHI": ("Kevin Fishbain", "Brad Biggs"),
    "CIN": ("Ben Baby", "Paul Dehner Jr."),
    "CLE": ("Mary Kay Cabot", "Zac Jackson"),
    "DAL": ("Jon Machota", "Todd Archer"),
    "DEN": ("Jeff Legwold", "Aric DiLalla"),
    "DET": ("Dave Birkett", "Tim Twentyman"),
    "GB": ("Rob Demovsky", "Matt Schneidman"),
    "HOU": ("Aaron Wilson", "Jonathan M. Alexander"),
    "IND": ("Joel A. Erickson", "James Boyd"),
    "JAX": ("Michael DiRocco", "Demetrius Harvey"),
    "KC": ("Nate Taylor", "Adam Teicher"),
    "LAC": ("Daniel Popper", "Lindsey Thiry"),
    "LAR": ("Jourdan Rodrigue", "Sarah Barshop"),
    "LV": ("Vic Tafur", "Vincent Bonsignore"),
    "MIA": ("Cameron Wolfe", "Omar Kelly"),
    "MIN": ("Kevin Seifert", "Alec Lewis"),
    "NE": ("Mike Reiss", "Phil Perry"),
    "NO": ("Nick Underhill", "Katherine Terrell"),
    "NYG": ("Jordan Raanan", "Art Stapleton"),
    "NYJ": ("Rich Cimini", "Connor Hughes"),
    "PHI": ("Tim McManus", "Jeff McLane"),
    "PIT": ("Brooke Pryor", "Mark Kaboly"),
    "SF": ("Matt Barrows", "David Lombardi"),
    "SEA": ("Bob Condotta", "Michael-Shawn Dogar"),
    "TB": ("Greg Auman", "Rick Stroud"),
    "TEN": ("Jim Wyatt", "Turron Davenport"),
    "WAS": ("John Keim", "Nicki Jhabvala"),
}

NBA_BEATS: dict[str, tuple[str, ...]] = {
    "Hawks": ("Brad Rowland", "Lauren Williams"),
    "Celtics": ("Jay King", "Adam Himmelsbach"),
    "Nets": ("Brian Lewis", "Erik Slater"),
    "Hornets": ("Rod Boone", "Roderick Boone"),
    "Bulls": ("K.C. Johnson", "Darnell Mayberry"),
    "Cavaliers": ("Chris Fedor", "Joe Vardon"),
    "Mavericks": ("Tim MacMahon", "Callie Caplan"),
    "Nuggets": ("Mike Singer", "Bennett Durando"),
    "Pistons": ("Omari Sankofa", "James Edwards"),
    "Warriors": ("Anthony Slater", "Marcus Thompson"),
    "Rockets": ("Kelly Iko", "Jonathan Feigen"),
    "Pacers": ("Tony East", "Dustin Dopirak"),
    "Clippers": ("Law Murray", "Tomer Azarly"),
    "Lakers": ("Dave McMenamin", "Jovan Buha"),
    "Grizzlies": ("Damichael Cole", "David Cobb"),
    "Heat": ("Anthony Chiang", "Ira Winderman"),
    "Bucks": ("Eric Nehm", "Jim Owczarski"),
    "Timberwolves": ("Jon Krawczynski", "Dane Moore"),
    "Pelicans": ("Will Guillory", "Christian Clark"),
    "Knicks": ("Fred Katz", "Stefan Bondy"),
    "Thunder": ("Joe Mussatto", "Andrew Schlecht"),
    "Magic": ("Josh Robbins", "Khobi Price"),
    "76ers": ("Kyle Neubeck", "Derek Bodner"),
    "Suns": ("Gerald Bourguet", "Duane Rankin"),
    "Blazers": ("Aaron Fentress", "Sean Highkin"),
    "Kings": ("James Ham", "Chris Haynes"),
    "Spurs": ("Tom Orsborn", "Jabari Young"),
    "Raptors": ("Josh Lewenberg", "Eric Koreen"),
    "Jazz": ("Tony Jones", "Andy Larsen"),
    "Wizards": ("Josh Robbins", "Chase Hughes"),
}

NHL_BEATS: dict[str, tuple[str, ...]] = {
    "Ducks": ("Elliott Teaford", "Eric Stephens"),
    "Bruins": ("Fluto Shinzawa", "Conor Ryan"),
    "Sabres": ("Matthew Fairburn", "Lance Lysowski"),
    "Flames": ("Pat Steinberg", "Julian McKenzie"),
    "Hurricanes": ("Chip Alexander", "Walt Ruff"),
    "Blackhawks": ("Ben Pope", "Tracey Myers"),
    "Avalanche": ("Evan Rawal", "Corey Masisak"),
    "Blue Jackets": ("Aaron Portzline", "Brian Hedger"),
    "Stars": ("Lia Assimakopoulos", "Saad Yousuf"),
    "Red Wings": ("Max Bultman", "Helene St. James"),
    "Oilers": ("Ryan Rishaug", "Daniel Nugent-Bowman"),
    "Panthers": ("David Dwork", "Colby Guy"),
    "Kings": ("Zach Dooley", "Dennis Bernstein"),
    "Wild": ("Michael Russo", "Joe Smith"),
    "Canadiens": ("Arpon Basu", "Eric Engels"),
    "Predators": ("Alex Daugherty", "Paul Skrbina"),
    "Devils": ("Amanda Stein", "Kristy Flannery"),
    "Islanders": ("Andrew Gross", "Stefen Rosner"),
    "Rangers": ("Vince Mercogliano", "Colin Stephenson"),
    "Senators": ("Bruce Garrioch", "Ian Mendes"),
    "Flyers": ("Kevin Kurz", "Jackie Spiegel"),
    "Penguins": ("Josh Yohe", "Matt Vensel"),
    "Sharks": ("Sheng Peng", "Curtis Pashelka"),
    "Kraken": ("Kate Shefte", "Ryan S. Clark"),
    "Blues": ("Jeremy Rutherford", "Lou Korac"),
    "Lightning": ("Eduardo Perez", "Chris Krenn"),
    "Maple Leafs": ("Chris Johnston", "Luke Fox"),
    "Mammoth": ("Craig Morgan", "David Pamperin"),
    "Canucks": ("Rick Dhaliwal", "Iain MacIntyre"),
    "Golden Knights": ("Jesse Granger", "Danny Webster"),
    "Capitals": ("Tarik El-Bashir", "Samantha Pell"),
    "Jets": ("Ken Wiebe", "Mike McIntyre"),
}

BEATS = {"NFL": NFL_BEATS, "NBA": NBA_BEATS, "NHL": NHL_BEATS}

_TAIL = {
    "Trail Blazers": "Blazers",
    "Timberwolves": "Timberwolves",
    "76ers": "76ers",
    "Maple Leafs": "Maple Leafs",
    "Blue Jackets": "Blue Jackets",
    "Golden Knights": "Golden Knights",
    "Red Wings": "Red Wings",
}


def club_nick(full: str) -> str:
    name = (full or "").strip()
    for tail, nick in _TAIL.items():
        if name.endswith(tail):
            return nick
    parts = name.split()
    return parts[-1] if parts else ""


def voice_for(text: str) -> str:
    blob = (text or "").casefold()
    for name, short in VOICE.items():
        if name in blob:
            return short
    return ""
