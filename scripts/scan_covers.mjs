/**
 * Resuelve, para cada edición, en qué idioma existe su carátula en GameTDB
 * (o si no existe ninguna). Escribe el campo "c" en src/assets/catalog.json y
 * el mismo resultado en scripts/cache/covers.json (lo que lee build_assets.py).
 *
 * Por qué: sin "c" el cliente adivina probando idioma por idioma, así que cada
 * edición sin arte dispara hasta 10 requests 404 (los errores en consola) y la
 * grilla tarda en llenarse.
 *
 * Cómo: GameTDB publica cada semana un ZIP de carátulas por idioma
 * (GameTDB-ps3_coverM-<IDIOMA>-<fecha>.zip). Un ZIP guarda su índice (central
 * directory) al final, así que con dos pedidos Range por idioma (~100 KB) se
 * sabe qué seriales tienen arte, sin bajar las imágenes (~90 MB por idioma).
 * La versión anterior hacía un HEAD por serial e idioma (~15.000 pedidos), y
 * GameTDB terminó bloqueando la IP antes de que llegara a resolver el 6 %.
 *
 * Los paquetes coverM casi no traen arte chino ni coreano (ZH: ~130, KO: ~40)
 * aunque la carpeta cover sí lo tiene: medido, 5 de 40 ediciones "sin carátula"
 * tenían una, todas asiáticas. Por eso esas ediciones se confirman con un HEAD
 * en su primer idioma, de a una y despacio (unos 800 pedidos, reanudable).
 *
 * Uso: node scripts/scan_covers.mjs
 */
import fs from 'fs';
import path from 'path';

const CAT = 'src/assets/catalog.json';
const OUT = 'scripts/cache/covers.json';
const HEADS = 'scripts/cache/covers_head.json'; // "ZH/BLAS50333" -> true | false
const IDIOMAS_INCOMPLETOS = ['ZH', 'KO'];
const PAUSA_MS = 1000;      // ritmo de un crawler educado: GameTDB bloquea ráfagas
const MAX_FALLOS_SEGUIDOS = 5;
const DESCARGAS = 'https://www.gametdb.com/PS3/Downloads';
const PAQUETE = (archivo) => `https://www.gametdb.com/download.php?FTP=${archivo}`;
// MISMA lista y orden que COVER_LANGS en src/app/core/models.ts: el primer
// idioma de la lista que tenga la carátula es el que se guarda.
const LANGS = { U:['US','EN','FR'],
                E:['EN','FR','DE','ES','IT','NL','PT','RU','AU','US'],
                J:['JA','EN','US'], A:['ZH','JA','EN','KO','US'],
                K:['KO','EN','JA','US'], H:['ZH','EN','JA'] };
const POR_DEFECTO = ['US','EN','JA'];

const EOCD = 0x06054b50;      // End Of Central Directory
const ENTRADA_CD = 0x02014b50; // entrada del central directory
const COLA = 65536;           // el EOCD está en los últimos 64 KB (22 B + comentario ≤ 64 KB)

async function rango(url, desde, hasta) {
  const r = await fetch(url, { headers: { Range: hasta === undefined ? `bytes=${desde}` : `bytes=${desde}-${hasta}` } });
  if (r.status !== 206) throw new Error(`${url}: se esperaba 206 y vino ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

/** Seriales con carátula dentro de un paquete, leyendo solo su índice. */
async function serialesDelPaquete(url) {
  const cola = await rango(url, -COLA);
  let i = cola.length - 22;
  while (i >= 0 && cola.readUInt32LE(i) !== EOCD) i--;
  if (i < 0) throw new Error(`${url}: no se encontró el índice del ZIP`);
  const tamCd = cola.readUInt32LE(i + 12);
  const offCd = cola.readUInt32LE(i + 16);
  if (offCd === 0xffffffff) throw new Error(`${url}: ZIP64 no soportado`);
  const cd = await rango(url, offCd, offCd + tamCd - 1);

  const seriales = new Set();
  for (let p = 0; p + 46 <= cd.length && cd.readUInt32LE(p) === ENTRADA_CD;) {
    const largoNombre = cd.readUInt16LE(p + 28);
    const largoExtra = cd.readUInt16LE(p + 30);
    const largoComent = cd.readUInt16LE(p + 32);
    const nombre = cd.toString('utf8', p + 46, p + 46 + largoNombre);
    const m = /\/([A-Z0-9]{9})\.(?:jpe?g|png)$/i.exec(nombre);
    if (m) seriales.add(m[1].toUpperCase());
    p += 46 + largoNombre + largoExtra + largoComent;
  }
  return seriales;
}

const html = await (await fetch(DESCARGAS)).text();
const paquetes = new Map(); // idioma -> archivo más reciente
for (const [archivo, idioma] of html.matchAll(/GameTDB-ps3_coverM-([A-Z]{2})-\d{4}-\d{2}-\d{2}\.zip/g)) {
  if (!paquetes.has(idioma) || archivo > paquetes.get(idioma)) paquetes.set(idioma, archivo);
}
if (!paquetes.size) throw new Error(`no se encontraron paquetes de carátulas en ${DESCARGAS}`);

const porIdioma = new Map();
for (const [idioma, archivo] of [...paquetes].sort()) {
  porIdioma.set(idioma, await serialesDelPaquete(PAQUETE(archivo)));
  console.log(`  ${idioma}: ${porIdioma.get(idioma).size} carátulas  (${archivo})`);
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
const heads = fs.existsSync(HEADS) ? JSON.parse(fs.readFileSync(HEADS, 'utf8')) : {};
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

/** true/false si GameTDB contestó 200/404; undefined si no se pudo saber. */
async function existeEnCover(idioma, serial) {
  const clave = `${idioma}/${serial}`;
  if (clave in heads) return heads[clave];
  for (let intento = 0; intento < 3; intento++) {
    try {
      const r = await fetch(`https://art.gametdb.com/ps3/cover/${clave}.jpg`, { method: 'HEAD' });
      if (r.status === 200 || r.status === 404) return (heads[clave] = r.status === 200);
    } catch { /* timeout o conexión cortada */ }
    await pausa(PAUSA_MS * 3 * (intento + 1));
  }
  return undefined;
}

const cat = JSON.parse(fs.readFileSync(CAT, 'utf8'));
const covers = {};
const aConfirmar = [];
let conArte = 0, fueraDeLista = 0;
for (const g of cat) {
  for (const e of g.eds) {
    const preferidos = LANGS[e.id[2]] ?? POR_DEFECTO;
    let idioma = preferidos.find((l) => porIdioma.get(l)?.has(e.id));
    if (!idioma) {
      // arte subido bajo un idioma que la lista no prevé (ej. un serial
      // asiático cargado como CH): mejor eso que la caja genérica
      idioma = [...porIdioma.keys()].find((l) => porIdioma.get(l).has(e.id));
      if (idioma) fueraDeLista++;
    }
    if (!idioma && IDIOMAS_INCOMPLETOS.includes(preferidos[0])) aConfirmar.push([e, preferidos[0]]);
    covers[e.id] = idioma ?? null;
    if (idioma) { e.c = idioma; conArte++; } else e.c = 0;
  }
}

console.log(`\nconfirmando ${aConfirmar.length} ediciones asiáticas por HEAD…`);
let confirmadas = 0, fallosSeguidos = 0, hechos = 0;
for (const [e, idioma] of aConfirmar) {
  const cacheada = `${idioma}/${e.id}` in heads;
  const existe = await existeEnCover(idioma, e.id);
  if (existe === undefined) {
    if (++fallosSeguidos >= MAX_FALLOS_SEGUIDOS) {
      console.log('  GameTDB dejó de responder: se corta acá (correr de nuevo más tarde retoma)');
      break;
    }
  } else fallosSeguidos = 0;
  if (existe) { e.c = idioma; covers[e.id] = idioma; confirmadas++; conArte++; }
  if (++hechos % 50 === 0) {
    fs.writeFileSync(HEADS, JSON.stringify(heads));
    console.log(`  ${hechos}/${aConfirmar.length} · con carátula ${confirmadas}`);
  }
  if (!cacheada) await pausa(PAUSA_MS);
}
fs.writeFileSync(HEADS, JSON.stringify(heads));

fs.writeFileSync(OUT, JSON.stringify(covers));
fs.writeFileSync(CAT, JSON.stringify(cat));
const total = Object.keys(covers).length;
const sinArte = total - conArte;
console.log(`\n${total} ediciones · con carátula ${conArte} (${fueraDeLista} en un idioma fuera de la lista,` +
            ` ${confirmadas} confirmadas por HEAD) · sin carátula ${sinArte} (${(sinArte / total * 100).toFixed(1)}%)`);
