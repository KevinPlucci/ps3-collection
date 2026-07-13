# -*- coding: utf-8 -*-
"""
Genera src/assets/catalog.json (catálogo agrupado, compacto) para la app.
Reusa el pipeline de build_seed.py. Uso: python scripts/build_assets.py
Formato: [{"t": titulo, "eds": [{"id", "r": region, "y": año|0, "ft"?: titulo_edicion}]}]
"""
import json
import os

from build_seed import build_groups, load_catalog

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "src", "assets", "catalog.json")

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
        eds.append(ed)
    compact.append({"t": g["title"], "k": g["key"], "eds": eds})

with open(OUT, "w", encoding="utf-8", newline="\n") as f:
    json.dump(compact, f, ensure_ascii=False, separators=(",", ":"))

n_eds = sum(len(g["eds"]) for g in compact)
print(f"[OK] {len(compact)} juegos | {n_eds} ediciones -> src/assets/catalog.json "
      f"({os.path.getsize(OUT)//1024} KB)")
