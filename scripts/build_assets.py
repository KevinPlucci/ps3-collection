# -*- coding: utf-8 -*-
"""
Genera src/assets/catalog.json (catálogo agrupado, compacto) para la app.
Reusa el pipeline de build_seed.py. Uso: python scripts/build_assets.py
Formato: [{"t": titulo, "eds": [{"id", "r": region, "y": año|0, "ft"?: titulo_edicion}]}]
El campo "c" de cada edición dice en qué idioma existe su carátula en
GameTDB (o 0 si no existe ninguna), resuelto de antemano por
scripts/scan_covers.mjs. Sin eso el cliente adivinaba probando idioma por
idioma: cada edición sin arte disparaba hasta 5 requests 404 y el catálogo
abría ~100 conexiones de golpe contra un servidor chico que se ahoga.
"""
import json
import os

from build_seed import build_groups, load_catalog

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "src", "assets", "catalog.json")
COVERS = os.path.join(HERE, "cache", "covers.json")

covers = {}
if os.path.exists(COVERS):
    with open(COVERS, encoding="utf-8") as f:
        covers = json.load(f)
    resueltas = len(covers)
    sin_arte = sum(1 for v in covers.values() if v is None)
    print(f"[carátulas] {resueltas} ediciones resueltas · {sin_arte} sin arte")
else:
    print("[carátulas] sin scripts/cache/covers.json — el cliente va a adivinar "
          "el idioma (correr scripts/scan_covers.mjs para evitarlo)")

groups = build_groups(load_catalog())
compact = []
for g in groups:
    eds = []
    for e in g["eds"]:
        ed = {"id": e["serial"], "r": e["region"], "y": e["year"] or 0}
        if e["full_title"]:
            ed["ft"] = e["full_title"]
        if e["box"]:
            ed["v"] = e["box"]
        if e["serial"] in covers:
            # idioma donde está la carátula, o 0 = no existe en ningún idioma
            ed["c"] = covers[e["serial"]] or 0
        eds.append(ed)
    compact.append({"t": g["title"], "k": g["key"], "eds": eds})

with open(OUT, "w", encoding="utf-8", newline="\n") as f:
    json.dump(compact, f, ensure_ascii=False, separators=(",", ":"))

n_eds = sum(len(g["eds"]) for g in compact)
print(f"[OK] {len(compact)} juegos | {n_eds} ediciones -> src/assets/catalog.json "
      f"({os.path.getsize(OUT)//1024} KB)")
