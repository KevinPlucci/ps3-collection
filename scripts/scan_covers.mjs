/**
 * Resuelve, para cada edición, en qué idioma existe su carátula en GameTDB
 * (o si no existe ninguna) y lo guarda en scripts/cache/covers.json.
 *
 * Por qué: el cliente adivinaba probando idioma por idioma, así que cada
 * edición sin arte disparaba hasta 5 requests 404, y el catálogo abría ~100
 * conexiones de golpe contra un servidor chico que se ahoga (medido: de 90
 * pedidos en paralelo solo respondieron 32, el resto timeout → el 504).
 *
 * Uso: node scripts/scan_covers.mjs   (reanudable: relee el cache)
 */
import fs from 'fs';
import path from 'path';

const CAT = 'src/assets/catalog.json';
const OUT = 'scripts/cache/covers.json';
// MISMA lista que COVER_LANGS en src/app/core/models.ts: si acá se prueban
// menos idiomas, una edición con arte quedaría marcada como "sin carátula".
const LANGS = { U:['US','EN','FR'],
                E:['EN','FR','DE','ES','IT','NL','PT','RU','AU','US'],
                J:['JA','EN','US'], A:['ZH','JA','EN','KO','US'],
                K:['KO','EN','JA','US'], H:['ZH','EN','JA'] };
const CONC = 3;          // GameTDB se cae con más
const REINTENTOS = 6;   // el servidor se ahoga seguido: conviene insistir

const cat = JSON.parse(fs.readFileSync(CAT, 'utf8'));
fs.mkdirSync(path.dirname(OUT), { recursive: true });
const cache = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {};

const seriales = [];
for (const g of cat) for (const e of g.eds) if (!(e.id in cache)) seriales.push(e.id);
console.log(`ediciones totales: ${cat.reduce((n,g)=>n+g.eds.length,0)} · faltan resolver: ${seriales.length}`);

const existe = async (url) => {
  for (let i = 0; i < REINTENTOS; i++) {
    try {
      const r = await fetch(url, { method: 'HEAD' });
      if (r.status === 200) return true;
      if (r.status === 404) return false;
    } catch { /* servidor ahogado: esperar y reintentar */ }
    await new Promise((r) => setTimeout(r, 600 * (i + 1)));
  }
  return null; // indeterminado: se reintenta en la próxima corrida
};

let hechos = 0, conArte = 0, sinArte = 0;
const worker = async () => {
  while (seriales.length) {
    const id = seriales.pop();
    let encontrado = null;
    for (const l of (LANGS[id[2]] ?? ['US','EN','JA'])) {
      const r = await existe(`https://art.gametdb.com/ps3/cover/${l}/${id}.jpg`);
      if (r === true) { encontrado = l; break; }
      if (r === null) { encontrado = undefined; break; } // no concluyente
    }
    if (encontrado !== undefined) {
      cache[id] = encontrado;             // 'US' | null
      encontrado ? conArte++ : sinArte++;
    }
    if (++hechos % 100 === 0) {
      fs.writeFileSync(OUT, JSON.stringify(cache));
      console.log(`  ${hechos} procesadas · con arte ${conArte} · sin arte ${sinArte} · quedan ${seriales.length}`);
    }
  }
};
await Promise.all(Array.from({ length: CONC }, worker));
fs.writeFileSync(OUT, JSON.stringify(cache));
const total = Object.keys(cache).length;
const nulos = Object.values(cache).filter((v) => v === null).length;
console.log(`\nresueltas ${total} ediciones · sin carátula ${nulos} (${(nulos/total*100).toFixed(1)}%)`);
