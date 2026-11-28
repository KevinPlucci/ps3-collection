# -*- coding: utf-8 -*-
"""
Corrige solo los años de src/assets/catalog.json con la regla de
build_seed.anio_confiable, sin regenerar el catálogo (los seriales y grupos
quedan iguales: las colecciones de los usuarios apuntan a esos seriales).
Uso: python scripts/corregir_anios.py
"""
import json
import os
import re
import xml.etree.ElementTree as ET
import zipfile

from build_seed import anio_confiable, fetch

HERE = os.path.dirname(os.path.abspath(__file__))
CATALOGO = os.path.join(HERE, "..", "src", "assets", "catalog.json")

with zipfile.ZipFile(fetch("ps3tdb.zip", "https://www.gametdb.com/ps3tdb.zip")) as z:
    xml_text = re.sub(r"[\x00-\x08\x0B\x0C\x0E-\x1F]", " ", z.read("ps3tdb.xml").decode("utf-8", errors="replace"))
fechas = {(g.findtext("id") or "").strip(): g.find("date") for g in ET.fromstring(xml_text).iter("game")}

with open(CATALOGO, encoding="utf-8") as f:
    catalogo = json.load(f)

cambios = 0
for g in catalogo:
    for e in g["eds"]:
        if e["id"] not in fechas:
            continue  # viene de Redump, sin fecha
        y = anio_confiable(fechas[e["id"]])
        nuevo = int(y) if y else 0
        if nuevo != e["y"]:
            e["y"] = nuevo
            cambios += 1
    # misma limpieza que build_groups: 5 años o más después de la primera
    # edición del juego es la fecha de una reimpresión, no del lanzamiento
    reales = [e["y"] for e in g["eds"] if e["y"]]
    for e in g["eds"]:
        if e["y"] and e["y"] - min(reales) >= 5:
            e["y"] = 0
            cambios += 1

with open(CATALOGO, "w", encoding="utf-8", newline="\n") as f:
    json.dump(catalogo, f, ensure_ascii=False, separators=(",", ":"))
print(f"[OK] {cambios} años corregidos en src/assets/catalog.json")
