# -*- coding: utf-8 -*-
"""
Verifica que cada destino de EXACT_ALIASES exista de verdad como grupo
occidental en el catálogo (evita fusiones hacia claves con typos: si el
destino no existe, el alias solo renombra la clave y no fusiona nada).
Uso: python scripts/verificar_aliases.py
"""
import sys

from build_seed import EXACT_ALIASES, build_groups, group_key, load_catalog

sys.stdout.reconfigure(encoding="utf-8")

catalog = load_catalog()
groups = build_groups(catalog)
keys = {g["key"] for g in groups}

# claves "previas" (sin exact-alias) para saber qué existía de cada lado
import build_seed
saved = dict(build_seed.EXACT_ALIASES)
build_seed.EXACT_ALIASES = {}
groups_sin = build_groups(catalog)
keys_sin = {g["key"] for g in groups_sin}
build_seed.EXACT_ALIASES = saved

fallas = []
ok = 0
for jp, west in saved.items():
    if jp in ("resident evil 5 alternative edition",):
        pass
    existe_jp = jp in keys_sin
    existe_west = west in keys_sin
    if not existe_jp and not existe_west:
        fallas.append(f"NI ORIGEN NI DESTINO existen: {jp!r} -> {west!r}")
    elif not existe_west:
        fallas.append(f"DESTINO inexistente (typo?): {jp!r} -> {west!r}")
    elif not existe_jp:
        fallas.append(f"origen inexistente (¿ya fusionado por regex?): {jp!r}")
    else:
        ok += 1

print(f"pares OK (origen y destino existen): {ok}")
for f in fallas:
    print("  ", f)
print(f"grupos totales tras fusiones: {len(groups)}")
