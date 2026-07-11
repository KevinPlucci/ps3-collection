# -*- coding: utf-8 -*-
"""
Genera supabase/seed.sql con el catálogo físico completo de PS3.

Fuentes:
  - GameTDB (https://www.gametdb.com/ps3tdb.zip): títulos, región, año.
  - GameDB-PS3 / Redump (github.com/niemasd/GameDB-PS3): discos ausentes en GameTDB.

Uso:  python scripts/build_seed.py
Las descargas se cachean en scripts/cache/ (borrá esa carpeta para refrescar).
El seed asume base vacía (es el seed inicial de Supabase, no un actualizador).
"""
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
SEED_PATH = os.path.join(HERE, "..", "supabase", "seed.sql")
os.makedirs(CACHE, exist_ok=True)

PHYSICAL_ID = re.compile(r"^B[CL][A-Z][SMD]\d{5}$")
LETTER_REGION = {"U": "NTSC-U", "E": "PAL", "J": "NTSC-J", "A": "NTSC-A", "K": "NTSC-K", "H": "NTSC-A"}
COVER_LANG = {"U": "US", "E": "EN", "J": "JA", "A": "ZH", "K": "KO", "H": "ZH"}
REGION_ORDER = {"NTSC-U": 0, "PAL": 1, "NTSC-J": 2, "NTSC-A": 3, "NTSC-K": 4}


def fetch(name, url):
    path = os.path.join(CACHE, name)
    if not os.path.exists(path):
        print(f"descargando {url} ...")
        req = urllib.request.Request(url, headers={"User-Agent": "ps3-collection-seed/1.0"})
        with urllib.request.urlopen(req) as r, open(path, "wb") as f:
            f.write(r.read())
    return path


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
        date = g.find("date")
        year = date.get("year") if date is not None else ""
        games[gid] = {
            "id": gid,
            "title": title,
            "region": (g.findtext("region") or "").strip(),
            "year": year if year and year != "0" else "",
        }

    jpath = fetch("PS3.data.json", "https://github.com/niemasd/GameDB-PS3/releases/latest/download/PS3.data.json")
    with open(jpath, encoding="utf-8") as f:
        redump = json.load(f)
    for serial, info in redump.items():
        gid = serial.replace("-", "")
        if PHYSICAL_ID.match(gid) and gid not in games:
            games[gid] = {"id": gid, "title": info.get("title", gid),
                          "region": info.get("region", ""), "year": ""}

    for v in games.values():
        if not v["region"]:
            v["region"] = LETTER_REGION.get(v["id"][2], "NTSC-U")
    return list(games.values())


def base_title(t):
    b = re.sub(r"(\s*\([^()]*\))+\s*$", "", t).strip()
    return b or t


def group_key(t):
    t = unicodedata.normalize("NFD", base_title(t))
    t = "".join(c for c in t if not unicodedata.combining(c))
    t = re.sub(r"[^\w\s]", " ", t, flags=re.UNICODE)
    return re.sub(r"\s+", " ", t).casefold().strip()


def build_groups(catalog):
    raw = {}
    for g in catalog:
        raw.setdefault(group_key(g["title"]), []).append(g)
    groups = []
    for key, items in raw.items():
        c = Counter(base_title(g["title"]) for g in items)
        display = max(c.items(), key=lambda kv: (kv[1], len(kv[0])))[0]
        eds = []
        for g in items:
            eds.append({
                "serial": g["id"],
                "full_title": g["title"] if g["title"] != display else None,
                "region": g["region"],
                "year": int(g["year"]) if g["year"] else None,
                "cover": f"https://art.gametdb.com/ps3/cover/{COVER_LANG.get(g['id'][2], 'US')}/{g['id']}.jpg",
            })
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
    print(f"[OK] {len(groups)} juegos | {n_eds} ediciones -> supabase/seed.sql ({size_kb} KB)")
