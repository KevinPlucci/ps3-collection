// Textos de la app sin traducción al inglés (src/app/core/i18n.en.ts).
// Uso: node scripts/i18n_faltantes.mjs   → sale con 1 si falta alguno.
// Mira las formas literales: {{ 'x' | t }}, (cond ? 'x' : 'y') | t, t('x') y
// avisar(toasts, 'x'). Lo que llega por variable no lo ve.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const RAIZ = 'src/app';
const CADENA = String.raw`'((?:[^'\\\n]|\\.)*)'`;
const limpiar = (s) => s.replace(/\\(.)/g, '$1');

const dic = readFileSync(join(RAIZ, 'core/i18n.en.ts'), 'utf8');
const claves = new Set([...dic.matchAll(new RegExp(String.raw`^\s*${CADENA}\s*:`, 'gm'))].map((m) => limpiar(m[1])));

function* archivos(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* archivos(p);
    else if (/\.(ts|html)$/.test(e.name) && !/\.spec\.ts$|i18n(\.en)?\.ts$/.test(e.name)) yield p;
  }
}

/** Los dos textos de `cond ? 'a' : 'b'` (la condición también puede tener comillas). */
const RAMAS = new RegExp(String.raw`[?:]\s*${CADENA}`, 'g');
/** nombres propios: se escriben igual en los dos idiomas */
const PROPIOS = new Set(['PS3', 'GameTDB', 'GameDB-PS3', 'UPCitemdb', 'Redump', 'PriceCharting', 'Blue', 'Oficial', 'Tarjeta', 'MEP']);
const PATRONES = [
  // listas de opciones y avisos que se traducen al mostrarse
  [new RegExp(String.raw`\{ id: '\w+', nombre: ${CADENA}`, 'g'), (m) => [m[1]]],
  [new RegExp(String.raw`\b(?:falta|error\.set)\(${CADENA}`, 'g'), (m) => [m[1]]],
  [new RegExp(String.raw`\b(?:bajar|subir): ${CADENA}`, 'g'), (m) => [m[1]]],
  [new RegExp(String.raw`${CADENA}\s*\|\s*t\b`, 'g'), (m) => [m[1]]],
  [new RegExp(String.raw`\bt\(\s*${CADENA}`, 'g'), (m) => [m[1]]],
  [new RegExp(String.raw`\bavisar\([^,\n]+,\s*${CADENA}`, 'g'), (m) => [m[1]]],
  [/\(([^()\n]*(?:\([^()\n]*\)[^()\n]*)*)\)\s*\|\s*t\b/g, (m) => [...m[1].matchAll(RAMAS)].map((x) => x[1])],
];

const faltan = new Map();
for (const f of archivos(RAIZ)) {
  const s = readFileSync(f, 'utf8');
  for (const [re, textos] of PATRONES)
    for (const m of s.matchAll(re))
      for (const crudo of textos(m)) {
        const texto = limpiar(crudo);
        if (/\p{L}{2}/u.test(texto) && !claves.has(texto) && !PROPIOS.has(texto)) faltan.set(texto, f.replaceAll('\\', '/'));
      }
}
for (const [texto, f] of faltan) console.log(`${f}: ${texto}`);
console.log(faltan.size ? `\nFaltan ${faltan.size} traducciones` : `Sin faltantes (${claves.size} textos)`);
process.exit(faltan.size ? 1 : 0);
