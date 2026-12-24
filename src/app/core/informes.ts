/**
 * Los cálculos de Informes: funciones puras sobre el catálogo y los datos del
 * usuario, sin Angular, para poder probarlas con casos chicos.
 */
import type { CollectionMode } from './collection.service';
import type { DetalleCopia } from './detalles-copia.service';
import { Edition, Game, REGION_LABEL, normalize } from './models';

// ---------- para jugar ----------

export interface Avance { progress: number }

export interface InformeJuego {
  /** los tenés y no aparecen en PSN ni les anotaste horas */
  pendientes: Game[];
  /** 80 % o más, sin llegar al 100 */
  casiPlatino: { game: Game; progreso: number }[];
  completos: Game[];
  /** los tenés, pero no tienen trofeos: no se puede saber si los jugaste */
  sinTrofeos: number;
}

export function informeParaJugar(d: {
  juegos: readonly Game[];
  owned: ReadonlySet<string>;
  avance: ReadonlyMap<string, Avance>;
  horas: ReadonlyMap<string, number>;
  sinTrofeos: (g: Game) => boolean;
}): InformeJuego {
  const r: InformeJuego = { pendientes: [], casiPlatino: [], completos: [], sinTrofeos: 0 };
  for (const game of d.juegos) {
    const p = d.avance.get(game.k);
    if (p) {
      if (p.progress >= 100) r.completos.push(game);
      else if (p.progress >= 80) r.casiPlatino.push({ game, progreso: p.progress });
    }
    if ((p && p.progress > 0) || d.horas.has(game.k) || !game.eds.some((e) => d.owned.has(e.id))) continue;
    if (d.sinTrofeos(game)) r.sinTrofeos++;
    else r.pendientes.push(game);
  }
  r.casiPlatino.sort((a, b) => b.progreso - a.progreso);
  return r;
}

// ---------- gastos ----------

export interface Compra {
  game: Game;
  edition: Edition;
  /** en dólares */
  precio: number;
  detalle?: DetalleCopia;
}
export interface Parte { clave: string; total: number; n: number }

export interface InformeGastos {
  total: number;
  promedio: number;
  compras: Compra[];
  masCaras: Compra[];
  porAnio: Parte[];
  porMes: Parte[];
  porRegion: Parte[];
  /** compras con precio pero sin fecha: no entran en porAnio ni porMes */
  sinFecha: number;
}

export function informeGastos(
  juegos: readonly Game[],
  precios: ReadonlyMap<string, number>,
  detalles: ReadonlyMap<string, DetalleCopia>,
): InformeGastos {
  const compras: Compra[] = [];
  for (const game of juegos) {
    for (const edition of game.eds) {
      const precio = precios.get(edition.id);
      if (precio !== undefined) compras.push({ game, edition, precio, detalle: detalles.get(edition.id) });
    }
  }
  const total = redondear(compras.reduce((n, c) => n + c.precio, 0));
  const fecha = (c: Compra) => c.detalle?.compradaEl ?? null;
  const porClave = (a: Parte, b: Parte) => b.clave.localeCompare(a.clave);
  return {
    total,
    promedio: compras.length ? redondear(total / compras.length) : 0,
    compras,
    masCaras: [...compras].sort((a, b) => b.precio - a.precio).slice(0, 5),
    porAnio: sumarPor(compras, (c) => fecha(c)?.slice(0, 4)).sort(porClave),
    porMes: sumarPor(compras, (c) => fecha(c)?.slice(0, 7)).sort(porClave),
    porRegion: sumarPor(compras, (c) => REGION_LABEL[c.edition.r]).sort((a, b) => b.total - a.total),
    sinFecha: compras.filter((c) => !fecha(c)).length,
  };
}

function sumarPor(compras: readonly Compra[], clave: (c: Compra) => string | undefined): Parte[] {
  const m = new Map<string, Parte>();
  for (const c of compras) {
    const k = clave(c);
    if (!k) continue;
    const p = m.get(k) ?? { clave: k, total: 0, n: 0 };
    m.set(k, { clave: k, total: redondear(p.total + c.precio), n: p.n + 1 });
  }
  return [...m.values()];
}

const redondear = (n: number) => Math.round(n * 100) / 100;

/** Celda de CSV: comillas dobladas, y sin que Excel ejecute como fórmula lo que escribió el usuario. */
export function celdaCsv(v: string | number): string {
  const s = String(v);
  const segura = typeof v === 'string' && /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${segura.replace(/"/g, '""')}"`;
}

// ---------- casi completo ----------

export interface CasiCompleto { game: Game; falta: Edition[] }

/**
 * Juegos a los que les falta UNA cosa según el criterio de colección: una
 * edición, o una región (`falta` = las ediciones que la completan). Con el
 * criterio «el juego» no aplica: con una edición ya está completo.
 */
export function casiCompletos(juegos: readonly Game[], owned: ReadonlySet<string>, modo: CollectionMode): CasiCompleto[] {
  if (modo === 'juego') return [];
  return juegos.flatMap((game) => {
    const tengo = game.eds.filter((e) => owned.has(e.id));
    if (!tengo.length) return [];
    if (modo === 'ediciones') {
      const falta = game.eds.filter((e) => !owned.has(e.id));
      return falta.length === 1 ? [{ game, falta }] : [];
    }
    const regiones = new Set(tengo.map((e) => e.r));
    const faltan = game.regions.filter((r) => !regiones.has(r));
    return faltan.length === 1 ? [{ game, falta: game.eds.filter((e) => e.r === faltan[0]) }] : [];
  });
}

export interface Saga { nombre: string; total: number; falta: Game }

const NUMERO_FINAL = /\s+(\d{1,4}|[ivx]+)$/;

/** «Uncharted 2: Among Thieves» → «uncharted»; «God of War III» → «god of war». */
export function claveSaga(titulo: string): string {
  return normalize(titulo).split(/:| - /)[0].replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim().replace(NUMERO_FINAL, '').trim();
}

/** Sagas de tres juegos o más (según el título) a las que les falta uno solo. */
export function sagasCasiCompletas(juegos: readonly Game[], owned: ReadonlySet<string>): Saga[] {
  const sagas = new Map<string, Game[]>();
  for (const g of juegos) {
    const k = claveSaga(g.t);
    if (k) sagas.set(k, [...(sagas.get(k) ?? []), g]);
  }
  const r: Saga[] = [];
  for (const lista of sagas.values()) {
    if (lista.length < 3) continue;
    const faltan = lista.filter((g) => !g.eds.some((e) => owned.has(e.id)));
    if (faltan.length !== 1) continue;
    const corto = lista.reduce((a, b) => (b.t.length < a.t.length ? b : a)).t;
    r.push({ nombre: corto.split(/:| - /)[0].replace(/\s+(\d{1,4}|[IVX]+)$/, ''), total: lista.length, falta: faltan[0] });
  }
  return r.sort((a, b) => b.total - a.total);
}

// ---------- horas ----------

export function masJugados(juegos: readonly Game[], horas: ReadonlyMap<string, number>): { game: Game; minutos: number }[] {
  return juegos
    .flatMap((game) => (horas.has(game.k) ? [{ game, minutos: horas.get(game.k)! }] : []))
    .sort((a, b) => b.minutos - a.minutos);
}
