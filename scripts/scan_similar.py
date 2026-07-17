# -*- coding: utf-8 -*-
"""
Busca pares de grupos con título muy parecido en TODO el catálogo (no solo
huérfanos sin edición occidental) — para cazar duplicados por variante de
título regional que scan_orphans.py no ve (ej. "AC/DC Live: Rock Band" (EU)
vs "AC/DC Live: Rock Band Track Pack" (US): ambos tienen edición occidental,
solo difieren en el nombre exacto).

Bucketea por primera palabra significativa normalizada para no comparar
2177^2 pares, y dentro de cada bucket mide similitud con difflib.

Uso: python scripts/scan_similar.py > scripts/cache/similares.txt
"""
import difflib
import re
import sys
from collections import defaultdict

from build_seed import load_catalog, build_groups, _normalize

sys.stdout.reconfigure(encoding="utf-8")

STOPWORDS = {"the", "a", "an", "of", "no"}
DIGITS = re.compile(r"\d+")

catalog = load_catalog()
groups = build_groups(catalog)

buckets = defaultdict(list)
for g in groups:
    words = [w for w in _normalize(g["title"]).split() if w not in STOPWORDS]
    if not words:
        continue
    buckets[words[0]].append(g)

seen = set()
pairs = []
for word, items in buckets.items():
    if len(items) < 2:
        continue
    for i in range(len(items)):
        for j in range(i + 1, len(items)):
            a, b = items[i], items[j]
            if a["key"] == b["key"]:
                continue
            # distinto set de números -> casi siempre son entregas/años
            # distintos de una saga, no el mismo juego (ej. "... 2" vs "... 3")
            if set(DIGITS.findall(a["key"])) != set(DIGITS.findall(b["key"])):
                continue
            ratio = difflib.SequenceMatcher(None, a["key"], b["key"]).ratio()
            if ratio >= 0.85:
                pair_id = tuple(sorted((a["key"], b["key"])))
                if pair_id in seen:
                    continue
                seen.add(pair_id)
                pairs.append((ratio, a, b))

pairs.sort(key=lambda x: -x[0])
print(f"# {len(pairs)} pares candidatos (ratio >= 0.68) de {len(groups)} grupos totales\n")
for ratio, a, b in pairs:
    ra = sorted({e["region"] for e in a["eds"]})
    rb = sorted({e["region"] for e in b["eds"]})
    ya = sorted({e["year"] for e in a["eds"] if e["year"]})
    yb = sorted({e["year"] for e in b["eds"] if e["year"]})
    print(f"{ratio:.2f}  {a['title']!r} {ra} {ya}  <->  {b['title']!r} {rb} {yb}")
