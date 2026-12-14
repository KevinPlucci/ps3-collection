# -*- coding: utf-8 -*-
"""
Genera src/assets/codigos.json: códigos de barras de cajas PAL de PS3 → serial
(y reedición), para que el escáner reconozca esas cajas sin consultar nada.

Fuentes:
- «Sony PlayStation 3 - PAL Packaging Variant List» de la wiki de Redump (la
  página no declara licencia: es una lista hecha por su comunidad): cajas PAL.
- scripts/codigos_latam.json, a mano: cajas latinoamericanas (Favoritos de
  Sony Argentina y otras) que ninguna base pública conoce, vistas en cajas reales.
El resto sigue por la base de códigos (/upc) y los vínculos.

Formato: {"<código>": "<serial>"} o {"<código>": ["<serial>", "<reedición>"]}
Uso: python scripts/codigos_redump.py
"""
import html
import json
import os
import re
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, "cache", "redump_pal.html")
CATALOGO = os.path.join(HERE, "..", "src", "assets", "catalog.json")
LATAM = os.path.join(HERE, "codigos_latam.json")
OUT = os.path.join(HERE, "..", "src", "assets", "codigos.json")
URL = "https://wikiredump.pages.dev/index.php%3Ftitle=Sony_PlayStation_3_-_PAL_Packaging_Variant_List"

# las ediciones de la lista que el escáner anota como reedición de la caja
REEDICIONES = {"platinum": "Platinum", "essentials": "Essentials"}


def texto(celda):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", celda))).strip()


def filas(pagina):
    """Las filas de la tabla, con las celdas combinadas (rowspan) repetidas."""
    pendientes = {}  # columna -> [texto, filas que faltan]
    for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", pagina, re.S):
        celdas = re.findall(r"<t([dh])([^>]*)>(.*?)</t[dh]>", tr, re.S)
        fila, col, i = [], 0, 0
        while i < len(celdas) or col in pendientes:
            if col in pendientes:
                valor, quedan = pendientes[col]
                fila.append(valor)
                if quedan <= 1:
                    del pendientes[col]
                else:
                    pendientes[col] = [valor, quedan - 1]
            else:
                _, attrs, contenido = celdas[i]
                i += 1
                valor = texto(contenido)
                span = re.search(r'rowspan="?(\d+)', attrs)
                if span and int(span.group(1)) > 1:
                    pendientes[col] = [valor, int(span.group(1)) - 1]
                fila.append(valor)
            col += 1
        yield fila


if not os.path.exists(CACHE):
    req = urllib.request.Request(URL, headers={"User-Agent": "ps3-collection/1.0"})
    with urllib.request.urlopen(req) as r, open(CACHE, "wb") as f:
        f.write(r.read())
with open(CACHE, encoding="utf-8") as f:
    pagina = f.read()

with open(CATALOGO, encoding="utf-8") as f:
    seriales = {e["id"] for g in json.load(f) for e in g["eds"]}

codigos, sin_serial, repetidos = {}, 0, 0
for fila in filas(pagina):
    if len(fila) < 7 or fila[0] == "Type":
        continue
    serial = fila[0] + re.sub(r"\D.*$", "", fila[1])  # 00199/P → 00199
    if serial not in seriales:
        sin_serial += 1
        continue
    reedicion = next((v for k, v in REEDICIONES.items() if k in fila[4].lower()), None)
    for numero in re.findall(r"\d[\d ]{6,}\d", fila[6]):
        codigo = numero.replace(" ", "")
        if not 8 <= len(codigo) <= 14:
            continue
        valor = [serial, reedicion] if reedicion else serial
        # un UPC de 12 dígitos también se lee como EAN-13 con un 0 adelante
        for c in {codigo, "0" + codigo} if len(codigo) == 12 else {codigo}:
            if c in codigos and codigos[c] != valor:
                repetidos += 1
                continue
            codigos[c] = valor

# las latinoamericanas, a mano: mandan sobre la lista de Redump
with open(LATAM, encoding="utf-8") as f:
    latam = {k: v for k, v in json.load(f).items() if not k.startswith("_")}
for codigo, (serial, *reedicion) in latam.items():
    assert serial in seriales, f"{codigo}: {serial} no está en el catálogo"
    valor = [serial, reedicion[0]] if reedicion else serial
    for c in {codigo, "0" + codigo} if len(codigo) == 12 else {codigo}:
        codigos[c] = valor

with open(OUT, "w", encoding="utf-8", newline="\n") as f:
    json.dump(codigos, f, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
print(f"[OK] {len(codigos)} códigos -> src/assets/codigos.json "
      f"({sin_serial} filas con un serial fuera del catálogo, {repetidos} códigos repetidos con otro valor)")
