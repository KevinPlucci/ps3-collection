# -*- coding: utf-8 -*-
"""
Lista los grupos del catálogo que NO tienen ninguna edición occidental
(NTSC-U/PAL) -- candidatos a ser en realidad el mismo juego que algún grupo
occidental existente, pero sin fusionar por falta de alias (#14 tanda 3).

Uso: python scripts/scan_orphans.py > scripts/cache/orphans.txt
"""
import sys
from build_seed import load_catalog, build_groups

sys.stdout.reconfigure(encoding="utf-8")

catalog = load_catalog()
groups = build_groups(catalog)

western_titles = set()
orphans = []
for g in groups:
    regions = {e["region"] for e in g["eds"]}
    if regions & {"NTSC-U", "PAL"}:
        western_titles.add(g["title"])
    else:
        orphans.append(g)

print(f"# {len(groups)} grupos totales, {len(orphans)} sin edición occidental (NTSC-J/A/K solamente)\n")
for g in sorted(orphans, key=lambda g: g["title"].casefold()):
    regions = sorted({e["region"] for e in g["eds"]})
    years = sorted({e["year"] for e in g["eds"] if e["year"]})
    serials = ", ".join(e["serial"] for e in g["eds"])
    print(f"{g['title']}  [{'/'.join(regions)}]  {years}  ({serials})")
