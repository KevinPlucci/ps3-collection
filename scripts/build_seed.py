# -*- coding: utf-8 -*-
"""
Genera server/catalogo/catalogo.sql con el catálogo físico completo de PS3.

Fuentes:
  - GameTDB (https://www.gametdb.com/ps3tdb.zip): títulos, región, año.
  - GameDB-PS3 / Redump (github.com/niemasd/GameDB-PS3): discos ausentes en GameTDB.

Uso:  python scripts/build_seed.py
Las descargas se cachean en scripts/cache/ (borrá esa carpeta para refrescar).
El seed asume base vacía (es la carga inicial de la API, no un actualizador).
"""
import html
import io
import json
import os
import re
import unicodedata
import urllib.request
import zipfile
import xml.etree.ElementTree as ET
from collections import Counter

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, "cache")
SEED_PATH = os.path.join(HERE, "..", "server", "catalogo", "catalogo.sql")
os.makedirs(CACHE, exist_ok=True)

PHYSICAL_ID = re.compile(r"^B[CL][A-Z][SMD]\d{5}$")
LETTER_REGION = {"U": "NTSC-U", "E": "PAL", "J": "NTSC-J", "A": "NTSC-A", "K": "NTSC-K", "H": "NTSC-A"}
COVER_LANG = {"U": "US", "E": "EN", "J": "JA", "A": "ZH", "K": "KO", "H": "ZH"}
REGION_ORDER = {"NTSC-U": 0, "PAL": 1, "NTSC-J": 2, "NTSC-A": 3, "NTSC-K": 4}

# Ediciones que no están en GameTDB ni en Redump: las cajas «Not for Resale» de
# los packs con la consola o accesorios, que salieron con serial propio (casi
# siempre BCUS-90xxx) y código de barras 0 00000 00000 0. Fuente: el campo
# «productCode» de cada ficha «Not for Resale» de playstation3-center.com.
# "como" = una edición del mismo juego: se toma su título (así cae en el mismo
# grupo) con el agregado «(Not for Resale)». Una base ya cargada las recibe por
# una migración de server/drizzle.
EDICIONES_EXTRA = [
    {"id": "BCUS90080", "como": "BCUS98279"},
    {"id": "BCUS90083", "como": "BCUS98103"},
    {"id": "BCUS90084", "como": "BCUS98257"},
    {"id": "BCUS90085", "como": "BCUS98289"},
    {"id": "BCUS90161", "como": "BCUS98248"},
    {"id": "BCUS90164", "como": "BLUS30705"},
    {"id": "BCUS90166", "como": "BLUS30436"},
    {"id": "BCUS90167", "como": "BLUS30534"},
    {"id": "BCUS90170", "como": "BLUS30483"},
    {"id": "BCUS90177", "como": "BCUS98125"},
    {"id": "BCUS90258", "como": "BCUS98125"},
    {"id": "BCUS90266", "como": "BCUS98365"},
    {"id": "BCUS90272", "como": "BCUS98286"},
    {"id": "BCUS90275", "como": "BCUS98242"},
    {"id": "BCUS90527", "title": "inFamous Collection"},
    {"id": "BCUS90565", "como": "BCUS98254"},
    {"id": "BCUS90604", "como": "BCUS98106"},
    {"id": "BCUS90605", "como": "BCUS99075"},
    {"id": "BCUS90769", "como": "BLUS30838", "year": "2011"},
    {"id": "BCUS90774", "como": "BLUS30973"},
    {"id": "BCUS90775", "como": "BLUS31003"},
    {"id": "BCUS90816", "como": "BLUS30998"},
    {"id": "BCUS90817", "como": "BLUS30991"},
    {"id": "BCUS90918", "como": "BCUS99086"},
    {"id": "BCUS90932", "como": "BLUS30962"},
    {"id": "BCUS90947", "como": "BCUS98282"},
    {"id": "BCUS91551", "como": "BLUS31156"},
    {"id": "BCUS94327", "como": "BLUS30279"},
    {"id": "BLUS90657", "como": "BLUS30705"},
]


# GameTDB titula algunas cajas comunes con el nombre de un DLC o de un tema
# del juego, en formato «Juego - Subtítulo - Agregado»: BLUS31011 es la caja
# común de Call of Duty: Black Ops II y figura como «... - Zombies», BLUS30778
# es Skyrim y figura como «Elder Scrolls V, The - Skyrim». Con ese título la
# edición quedaba como un juego aparte. Si Redump nombra al mismo serial como
# otro juego que ya está en el catálogo, manda Redump. Excepción: ediciones
# especiales de verdad.
TITULO_GAMETDB_OK = {
    "BLUS31060",  # NHL 13 - Stanley Cup Edition
    "BCJS35002",  # Destiny: Furitachi Jashin - Legendary Edition (The Taken King)
    "BLJS10050",  # Mobile Suit Gundam - Senki Record U.C. 0081: las otras 2 cajas van con ese título
}

# Los mismos casos sin título en Redump, verificados a mano.
TITULOS_CORREGIDOS = {
    "BLUS30835": "Hitman: Absolution",  # «Hitman - Absolution - Crossed Hands»
    "BCUS99121": "Wonderbook: Diggs Nightcrawler",  # «Wonderbook - Book of Spells - Diggs Nightcrawler»
}


def corregir_titulo_dlc(game, titulo_redump, claves):
    t = game["title"]
    if (" - " in t and titulo_redump and game["id"] not in TITULO_GAMETDB_OK
            and group_key(titulo_redump) != group_key(t) and group_key(titulo_redump) in claves):
        game["title"] = titulo_redump
        game["year"] = ""  # la fecha de GameTDB es la del agregado, no la del juego


def fetch(name, url):
    path = os.path.join(CACHE, name)
    if not os.path.exists(path):
        print(f"descargando {url} ...")
        req = urllib.request.Request(url, headers={"User-Agent": "ps3-collection-seed/1.0"})
        with urllib.request.urlopen(req) as r, open(path, "wb") as f:
            f.write(r.read())
    return path


def anio_confiable(date):
    """
    Año de lanzamiento de una fecha de GameTDB, o "" si no es creíble.

    GameTDB carga juegos en masa con la fecha de alta: esas vienen sin mes ni
    día («2014», «2021») o como 1 de enero (561 juegos el 1/1/2014, 90 el
    1/1/2006, cuando la PS3 salió en noviembre de 2006). Una fecha completa se
    cree entre noviembre de 2006 y 2018 (FIFA 19, septiembre de 2018, está
    entre los últimos lanzamientos físicos); solo un año, o el 1 de enero, se
    cree en 2007–2013, antes de esas cargas masivas.
    """
    if date is None:
        return ""
    y, m, d = date.get("year") or "", date.get("month") or "", date.get("day") or ""
    if not y.isdigit():
        return ""
    anio = int(y)
    completa = m.isdigit() and d.isdigit() and not (m == "1" and d == "1")
    if completa:
        ok = (anio == 2006 and int(m) >= 11) or 2007 <= anio <= 2018
    else:
        ok = 2007 <= anio <= 2013
    return y if ok else ""


def load_catalog():
    """GameTDB + Redump -> lista de ediciones físicas {id, title, region, year}."""
    zpath = fetch("ps3tdb.zip", "https://www.gametdb.com/ps3tdb.zip")
    with zipfile.ZipFile(zpath) as z:
        xml_text = z.read("ps3tdb.xml").decode("utf-8", errors="replace")
    # GameTDB trae caracteres de control inválidos en XML 1.0
    xml_text = re.sub(r"[\x00-\x08\x0B\x0C\x0E-\x1F]", " ", xml_text)
    root = ET.fromstring(xml_text)

    games = {}
    for g in root.iter("game"):
        gid = (g.findtext("id") or "").strip()
        if not PHYSICAL_ID.match(gid):
            continue
        title = None
        for loc in g.findall("locale"):
            t = (loc.findtext("title") or "").strip()
            if t and loc.get("lang") == "EN":
                title = t
                break
            if t and title is None:
                title = t
        if not title:
            title = re.sub(r"\s*\([^)]*\)\s*$", "", g.get("name", gid))
        year = anio_confiable(g.find("date"))
        games[gid] = {
            "id": gid,
            # algunos títulos de GameTDB traen entidades HTML dobles (&amp;)
            "title": html.unescape(html.unescape(title)),
            # el atributo name a veces trae marcadores de reedición que el
            # título de locale no tiene (Collector's, Limited, Greatest Hits)
            "namestr": g.get("name", ""),
            "region": (g.findtext("region") or "").strip(),
            "year": year if year and year != "0" else "",
        }

    jpath = fetch("PS3.data.json", "https://github.com/niemasd/GameDB-PS3/releases/latest/download/PS3.data.json")
    with open(jpath, encoding="utf-8") as f:
        redump = json.load(f)
    titulos_redump = {}
    for serial, info in redump.items():
        gid = serial.replace("-", "")
        if PHYSICAL_ID.match(gid) and gid not in games:
            games[gid] = {"id": gid, "title": info.get("title", gid),
                          "region": info.get("region", ""), "year": ""}
        elif gid in games:
            titulos_redump[gid] = info.get("title", "")
    claves = {group_key(g["title"]) for g in games.values()}
    for gid, titulo in titulos_redump.items():
        corregir_titulo_dlc(games[gid], titulo, claves)

    for gid, titulo in TITULOS_CORREGIDOS.items():
        games[gid].update(title=titulo, year="")

    for extra in EDICIONES_EXTRA:
        titulo = games[extra["como"]]["title"] if "como" in extra else extra["title"]
        games.setdefault(extra["id"], {"id": extra["id"], "title": f"{titulo} (Not for Resale)",
                                       "region": "", "year": extra.get("year", "")})

    for v in games.values():
        if not v["region"]:
            v["region"] = LETTER_REGION.get(v["id"][2], "NTSC-U")
    return list(games.values())


def base_title(t):
    b = re.sub(r"(\s*\([^()]*\))+\s*$", "", t).strip()
    return b or t


# Franquicias con nombre distinto en Japón y Occidente, como reglas regex sobre
# la clave normalizada. SOLO cuando la numeración coincide 1:1 entre regiones
# (por eso NO están p. ej. los Musou: Shin Sangoku Musou 6 = Dynasty Warriors 7).
# Lista extensible.
REGEX_ALIASES = [
    # PES: "PES 2013: Pro Evolution Soccer" (oeste) = "World Soccer Winning
    # Eleven 2013" (JP) = "Pro Evolution Soccer 2013"
    (re.compile(r"^pes (\d{4}) pro evolution soccer$"), r"pro evolution soccer \1"),
    (re.compile(r"^(?:world soccer )?winning eleven (\d{4})$"), r"pro evolution soccer \1"),
    (re.compile(r"^uefa euro 2016 (?:pes 2016|france winning eleven 2016)$"),
     "uefa euro 2016 pro evolution soccer 2016"),
    (re.compile(r"^biohazard(.*)$"), r"resident evil\1"),
    (re.compile(r"^ryuu? ga gotoku(.*)$"), r"yakuza\1"),
    # numeración 1:1 verificada en estas sagas (Gundam Musou N = DW Gundam N,
    # Kaizoku Musou N = Pirate Warriors N)
    (re.compile(r"^gundam musou$"), "dynasty warriors gundam"),
    (re.compile(r"^gundam musou (\d)$"), r"dynasty warriors gundam \1"),
    (re.compile(r"^shin gundam musou$"), "dynasty warriors gundam reborn"),
    (re.compile(r"^one piece kaizoku musou(.*)$"), r"one piece pirate warriors\1"),
    # naming japonés de FIFA: "FIFA NN: World Class Soccer" = "FIFA NN"
    (re.compile(r"^fifa (\d+) world class soccer$"), r"fifa \1"),
]

# Marcas japonesas: para elegir el título visible del grupo se prefiere el
# nombre occidental cuando existe.
JP_NAME_MARKERS = ("winning eleven", "biohazard", "ryu ga gotoku")

# Pares exactos juego-a-juego (clave normalizada tras REGEX_ALIASES -> clave
# canónica occidental). Para ediciones renombradas, no solo franquicias.
# Primera gran tanda JP->occidente (ticket #14), verificada contra el catálogo
# real por scripts/verificar_aliases.py.
EXACT_ALIASES = {
    # Biohazard 5: Alternative Edition (JP) = Resident Evil 5: Gold Edition
    "resident evil 5 alternative edition": "resident evil 5 gold edition",
    # BioHazard Revelations: Unveiled Edition (JP) = Resident Evil: Revelations
    "resident evil revelations unveiled edition": "resident evil revelations",
    # Entrada asiática con doble título
    "resident evil 5 resident evil 5": "resident evil 5",
    # ---- tanda #14 ----
    "makai senki disgaea 3": "disgaea 3 absence of justice",
    "makai senki disgaea 4": "disgaea 4 a promise unforgotten",
    "disgaea d2": "disgaea d2 a brighter darkness",
    "chou jigen game neptune": "hyperdimension neptunia",
    "chou jigen game neptune mk2": "hyperdimension neptunia mk2",
    "kami jigen game neptune v": "hyperdimension neptunia victory",
    "rorona no atelier arland no renkinjutsushi": "atelier rorona the alchemist of arland",
    "totori no atelier arland no renkinjutsushi 2": "atelier totori the adventurer of arland",
    "meruru no atelier arland no renkinjutsushi 3": "atelier meruru the apprentice of arland",
    "ayesha no atelier tasogare no daichi no renkinjutsushi": "atelier ayesha the alchemist of dusk",
    "sengoku basara 3": "sengoku basara samurai heroes",
    "saint seiya senki": "saint seiya sanctuary battle",
    "eiyuu densetsu sen no kiseki": "the legend of heroes trails of cold steel",
    "eiyuu densetsu sen no kiseki ii": "the legend of heroes trails of cold steel ii",
    "musou orochi 2": "warriors orochi 3",           # numeración corrida verificada
    # "musou orochi 2 ultimate": WO3 Ultimate no salió en disco en occidente

    "hokuto musou international": "fist of the north star ken s rage",
    "shin hokuto musou": "fist of the north star ken s rage 2",
    "end of eternity": "resonance of fate",
    "enchant arm": "enchanted arms",
    "folkssoul ushinawareta denshou folklore": "folklore",
    "trusty bell chopin no yume reprise": "eternal sonata",
    # "okami zekkeihan": Okami HD occidental fue solo digital — sin disco que fusionar
    "senjou no valkyria": "valkyria chronicles",
    "drag on dragoon 3": "drakengard 3",
    "yakuza of the end": "yakuza dead souls",        # tras el regex ryu ga gotoku
    "resistance jinrui botsuraku no hi": "resistance fall of man",
    "bladestorm hyakunen sensou": "bladestorm the hundred years war",
    "agarest senki": "record of agarest war",
    "agarest senki 2": "record of agarest war 2",
    "agarest senki zero": "record of agarest war zero",
    "attouteki yuugi mugen souls": "mugen souls",
    "ar tonelico iii sekai shuuen no hikigane wa shoujo no uta ga hiku": "ar tonelico qoga knell of ar ciel",
    "akiba s trip 2": "akiba s trip undead undressed",
    "hakuna matata": "afrika",                        # nombre asiático de AFRIKA
    "motorstorm ii": "motorstorm pacific rift",
    "fifa 14 world class soccer": "fifa 14",
    "jojo no kimyou na bouken all star battle": "jojo s bizarre adventure all star battle",
    "everybody s golf 5": "everybody s golf world tour",
    "minna no golf 5": "everybody s golf world tour",
    # ---- tanda 2 (#14, feedback) ----
    "god of war rakujitsu no hisoukyoku koutan no kokuin hd collection": "god of war origins collection",
    "uncharted el dorado no hihou": "uncharted drake s fortune",
    "uncharted ougontou to kieta sendan": "uncharted 2 among thieves",
    "uncharted 3 sabaku ni nemuru atlantis": "uncharted 3 drake s deception",
    "persona 4 the ultimate in mayonaka arena": "persona 4 arena",
    "persona 4 the ultimax ultra suplex hold": "persona 4 arena ultimax",
    "power smash 4": "virtua tennis 4",
    "red seeds profile": "deadly premonition the director s cut",
    "shirokishi monogatari hikari to yami no kakusei": "white knight chronicles ii",
    "akumajou dracula lords of shadow 2": "castlevania lords of shadow 2",
    "ao no eiyuu birds of steel": "birds of steel",
    "chikyuu boueigun 4": "earth defense force 2025",
    "cho chawon game neptune mk2": "hyperdimension neptunia mk2",
    "naruto narultimate storm": "naruto ultimate ninja storm",
    "naruto shippuden narutimate storm generation": "naruto shippuden ultimate ninja storm generations",
    "metal gear solid hd edition": "metal gear solid hd collection",
    "genji kamui souran": "genji days of the blade",
    "rise from lair": "lair",
    "samurai dou 3": "way of the samurai 3",
    "trinity zill o ll zero": "trinity souls of zill o ll",
    "majo to hyakkihei": "the witch and the hundred knight",
    "kamisama to unmei kakumei no paradox": "the guided fate paradox",
    "kamisama to unmei kakusei no cross thesis": "the awakened fate ultimatum",
    "half life 2 the orange box": "the orange box",
    "hokuto musou": "fist of the north star ken s rage",
    "mag massive action game": "mag",
    "ufc undisputed 2009": "ufc 2009 undisputed",
    "katamari damacy tribute": "katamari forever",
    "dragon ball ultimate blast": "dragon ball z ultimate tenkaichi",
    "the sly cooper collection": "the sly collection",
    "sly cooper collection": "the sly collection",
    "beowolf the game": "beowulf the game",
    "call of duty modern warfare three": "call of duty modern warfare 3",
    "alone in the dark": "alone in the dark inferno",
    "blur racerz": "blur",
    "blazblue chronophantasma": "blazblue chrono phantasma",
    "blazblue chronophantasma extend": "blazblue chrono phantasma extend",
    # "bladestorm nightmare": versión occidental solo digital en PS3 — sin fusionar
    "apdojeog yuhui mugen souls z": "mugen souls z",
    "aquanaut s holiday kakusareta kiroku": "aquanaut s holiday hidden memories",
    "kidou senshi gundam extreme vs": "mobile suit gundam extreme vs",
    "escha and logy no atelier tasogare no sora no renkinjutsushi": "atelier escha logy alchemists of the dusk sky",
    "shallie no atelier tasogare no umi no renkinjutsushi": "atelier shallie alchemists of the dusk sea",
    "shin rorona no atelier hajimari no monogatari arland no renkinjutsushi": "atelier rorona plus the alchemist of arland",
    "atelier meruru alchemist of arland 3": "atelier meruru the apprentice of arland",
    "atelier meruru the alchemist of arland 3": "atelier meruru the apprentice of arland",
    "atelier totori alchemist of arland 2": "atelier totori the adventurer of arland",
    "atelier ayesha": "atelier ayesha the alchemist of dusk",
    "ar tonelico iii sekai shuuen no hikigane wa shoujo no uta ga hajiku": "ar tonelico qoga knell of ar ciel",
    # ---- tanda 3 (#14, feedback ronda 2: "siguen apareciendo japoneses sueltos") ----
    "007 nagusame no houshuu": "007 quantum of solace",
    "007 kvant miloserdiya": "007 quantum of solace",              # título ruso, edición PAL
    "2010 fifa world cup minami africa taikai": "2010 fifa world cup south africa",
    # "resident evil chronicles hd selection": Chronicles HD Collection en
    # occidente fue solo digital en PS3 — sin disco físico que fusionar
    "colin mcrae dirt 3": "dirt 3",
    "collin mcrae dirt 2": "dirt 2",                                # typo real de GameTDB ("Collin")
    "racedriver grid 2": "grid 2",
    "race driver grid 2": "grid 2",
    "dead island zombie of the year edition": "dead island game of the year edition",
    "dragon ball z ultimate blast": "dragon ball z ultimate tenkaichi",
    # "dungeons dragons mystara eiyuu senki": Chronicles of Mystara en
    # occidente fue solo digital en PS3 — sin disco físico que fusionar
    "earth defense force 4": "earth defense force 2025",           # edición asiática en inglés
    "injustice kamigami no gekitotsu": "injustice gods among us",
    "kidou senshi gundam extreme vs full boost": "mobile suit gundam extreme vs full boost",
    "silent hill hd edition": "silent hill hd collection",
    "zone of the enders hd edition": "zone of the enders hd collection",
    # "strider hiryuu": el reboot occidental de Strider (2014) fue solo
    # digital en PS3 — sin disco físico que fusionar
    "splinter cell double agent": "tom clancy s splinter cell double agent",
    "the house of the dead overkill director s cut": "the house of the dead overkill extended cut",
    "mussang orochi z": "musou orochi z",                          # romanización coreana
    # variantes con guión ("Kami-sama") que no calzaban con la tanda 2 (sin guión)
    "kami sama to unmei kakumei no paradox": "the guided fate paradox",
    "kami sama to unmei kakusei no cross thesis": "the awakened fate ultimatum",
    "l ve once mermaid s tears": "love at once mermaid s tears",   # reedición PSN con "L@ve"
    # ---- tanda 4 (feedback ronda 4: "ac/dc y adventure time repetidos, ver
    # otros también") — de acá en más NO son solo variantes JP/RU: cualquier
    # par que sea el mismo lanzamiento con texto de título levemente distinto
    # entre regiones/tipeos, detectados con scripts/scan_similar.py (todo el
    # catálogo, no solo huérfanos sin edición occidental) ----
    "ac dc live rock band track pack": "ac dc live rock band",     # título US vs EU/resto
    "adventure time the secret of the nameless kingdom": "adventure time secrets of the nameless kingdom",
    "super robot taisen og saga masou kishin f coffin of the end": "super robot taisen og saga mashou kishin f coffin of the end",
    "super robot taisen og saga masou kishin iii pride of justice": "super robot taisen og saga masoukishin iii pride of justice",
    "no more heroes eiyuu tachi no rakuen": "no more heroes eiyuutachi no rakuen",
    "accel world gin yoku no kakusei": "accel world ginyoku no kakusei",
    "mamoru kun wa norowarete shimatta meikai katsugeki wide han": "mamoru kun wa norowarete shimatta meikai katsugeki wide ban",
    "the elder scrolls iv obivion": "the elder scrolls iv oblivion",            # typo real de GameTDB
    "blazblue centralfiction": "blazblue central fiction",
    "sengoku hime 4 souhahyakkei hana mamoru chikai": "sengoku hime 4 souha hyakkei hanamamoru chikai",
    "arcadias no ikusa hime": "arcadias no ikusahime",
    "muv luv photonflowers": "muv luv photon flowers",
    "the eye of judgement": "the eye of judgment",                  # AS usa ortografía británica
    "get fit with me b": "get fit with mel b",                      # typo real de GameTDB
    "shin sangoku musou 7 with musouden": "shin sangoku musou 7 with moushouden",
    "one piece unlimited world r": "one piece unlimited world red",
    "sword art online last song": "sword art online lost song",     # typo real de GameTDB
    "lord of the rings war in the north": "the lord of the rings war in the north",
    "hyperdimension neptune": "hyperdimension neptunia",            # edición coreana
    "playstation move demo disc volume 2": "playstation move game demo disc volume 2",
    "hasbro family game night 3": "hasbro family game night vol 3",
    "tom clancy s rainbow six vegas 2 complete edition ghost recon advanced warfighter 2":
        "tom clancy s rainbow six vegas 2 complete edition tom clancy s ghost recon advanced warfighter 2",
    "hellboy science of evil": "hellboy the science of evil",
    "jak daxter collection": "jak and daxter collection",
    "sniper 2 ghost warrior": "sniper ghost warrior 2",             # typo real de GameTDB (orden)
    "ratchet clank future tools of destruction": "ratchet clank tools of destruction",
    "ratchet clank future a crack in time": "ratchet clank a crack in time",
    "final fantasy xiv online a realm reborn": "final fantasy xiv a realm reborn",
    "naruto shippuuden narutimate storm revolution": "naruto shippuden ultimate ninja storm revolution",
    "naruto shippuuden narutimate storm generation": "naruto shippuden ultimate ninja storm generations",
    "naruto shippuuden narutimate storm 2": "naruto shippuden ultimate ninja storm 2",
    "naruto shippuuden narutimate storm 3": "naruto shippuden ultimate ninja storm 3",
    "naruto ultimate ninja storm 2": "naruto shippuden ultimate ninja storm 2",
    "sleeping dogs hong kong keisatsu": "sleeping dogs hong kong himitsu keisatsu",
    "littlebigplanet 2 extras edition": "littlebigplanet 2 special edition",
    # GameTDB nombra la caja PAL BLES01720 con número arábigo
    "call of duty black ops 2": "call of duty black ops ii",
}


def _normalize(t):
    t = unicodedata.normalize("NFD", t)
    t = "".join(c for c in t if not unicodedata.combining(c))
    t = re.sub(r"[^\w\s]", " ", t, flags=re.UNICODE)
    return re.sub(r"\s+", " ", t).casefold().strip()


def group_key(t):
    key = _normalize(base_title(t))
    for pattern, repl in REGEX_ALIASES:
        if pattern.match(key):
            key = pattern.sub(repl, key)
            break
    return EXACT_ALIASES.get(key, key)


# Marcadores de tipo de caja (reediciones). Sin marcador = Black Label (tirada
# original). Se buscan en los paréntesis del título completo de la edición.
BOX_TYPES = [
    ("platinum", "Platinum"),
    ("greatest hits", "Greatest Hits"),
    ("essentials", "Essentials"),
    ("playstation 3 the best", "The Best"),
    ("the best", "The Best"),
    ("best hits", "The Best"),
    ("best version", "The Best"),
    ("reprint", "Reedición"),
    ("special edition", "Edición especial"),
    ("collector", "Coleccionista"),
    ("limited edition", "Edición limitada"),
]


def box_type(full_title):
    """Etiqueta de reedición según los paréntesis del título, o None (Black Label)."""
    markers = " ".join(re.findall(r"\(([^()]*)\)", full_title)).lower()
    if not markers:
        return None
    for needle, label in BOX_TYPES:
        if needle in markers:
            return label
    return None


def build_groups(catalog):
    raw = {}
    for g in catalog:
        raw.setdefault(group_key(g["title"]), []).append(g)
    groups = []
    for key, items in raw.items():
        c = Counter(base_title(g["title"]) for g in items)
        # preferir el nombre occidental: tras los alias, la CLAVE canónica del
        # grupo es el nombre occidental normalizado — así que el mejor título
        # visible es el que normaliza exactamente a la clave (los títulos JP
        # renombrados por alias no coinciden y quedan descartados)
        matching = {t: n for t, n in c.items() if _normalize(base_title(t)) == key}
        western = {t: n for t, n in (matching or c).items()
                   if not any(m in _normalize(t) for m in JP_NAME_MARKERS)}
        pool = western or matching or c
        display = max(pool.items(), key=lambda kv: (kv[1], len(kv[0])))[0]
        eds = []
        for g in items:
            eds.append({
                "serial": g["id"],
                "full_title": g["title"] if g["title"] != display else None,
                "region": g["region"],
                "year": int(g["year"]) if g["year"] else None,
                "box": box_type(g["title"] + " " + g.get("namestr", "")),
                "cover": f"https://art.gametdb.com/ps3/cover/{COVER_LANG.get(g['id'][2], 'US')}/{g['id']}.jpg",
            })
        # Las fechas de alta masiva de GameTDB ya las filtra anio_confiable; acá,
        # 5 años o más después de la primera edición del juego es la fecha de
        # una reimpresión, no del lanzamiento.
        real_years = [e["year"] for e in eds if e["year"]]
        for e in eds:
            if e["year"] and e["year"] - min(real_years) >= 5:
                e["year"] = None
        eds.sort(key=lambda e: (REGION_ORDER.get(e["region"], 9), e["year"] or 9999, e["serial"]))
        groups.append({"key": key, "title": display, "eds": eds})
    groups.sort(key=lambda g: g["title"].casefold())
    return groups


def sql_str(s):
    return "null" if s is None else "'" + s.replace("'", "''") + "'"


def write_seed(groups):
    lines = [
        "-- Generado por scripts/build_seed.py — NO editar a mano.",
        "-- Seed inicial: asume las tablas games/editions vacías.",
        "begin;",
    ]
    # games
    rows = [f"({sql_str(g['title'])}, {sql_str(g['key'])})" for g in groups]
    for i in range(0, len(rows), 1000):
        lines.append("insert into games (title, norm_key) values\n" + ",\n".join(rows[i:i + 1000]) + ";")
    # editions (join por norm_key para resolver game_id)
    ed_rows = []
    for g in groups:
        for e in g["eds"]:
            year = "null" if e["year"] is None else str(e["year"])
            ed_rows.append(f"({sql_str(g['key'])}, {sql_str(e['serial'])}, {sql_str(e['full_title'])}, "
                           f"{sql_str(e['region'])}, {year}, {sql_str(e['cover'])})")
    for i in range(0, len(ed_rows), 1000):
        lines.append(
            "insert into editions (game_id, serial_code, full_title, region, release_year, cover_url)\n"
            "select g.id, v.serial_code, v.full_title, v.region::region_t, v.release_year::smallint, v.cover_url\n"
            "from (values\n" + ",\n".join(ed_rows[i:i + 1000]) + "\n"
            ") as v(norm_key, serial_code, full_title, region, release_year, cover_url)\n"
            "join games g on g.norm_key = v.norm_key;"
        )
    lines.append("commit;")
    with open(SEED_PATH, "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(lines) + "\n")


if __name__ == "__main__":
    catalog = load_catalog()
    groups = build_groups(catalog)
    n_eds = sum(len(g["eds"]) for g in groups)
    serials = [e["serial"] for g in groups for e in g["eds"]]
    assert len(serials) == len(set(serials)), "serials duplicados"
    assert all(g["title"] and g["key"] for g in groups), "grupo sin título"
    write_seed(groups)
    size_kb = os.path.getsize(SEED_PATH) // 1024
    print(f"[OK] {len(groups)} juegos | {n_eds} ediciones -> server/catalogo/catalogo.sql ({size_kb} KB)")
