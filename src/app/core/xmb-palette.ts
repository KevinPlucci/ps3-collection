/**
 * Colores del fondo XMB. La PS3 cambiaba el color de su menú cada mes y lo
 * oscurecía de noche según la hora del reloj: acá se reproduce lo mismo.
 */
export interface XmbColor {
  /** nombre para el selector de Ajustes */
  nombre: string;
  /** zona iluminada, arriba (detrás de las categorías) */
  claro: string;
  /** zona en sombra, abajo */
  oscuro: string;
}

/** Un color por mes, de enero a diciembre, como el tema original de la consola. */
export const XMB_MESES: readonly XmbColor[] = [
  { nombre: 'Plata', claro: '#8e97a4', oscuro: '#1e2228' },
  { nombre: 'Oro', claro: '#b08c2b', oscuro: '#2a1e06' },
  { nombre: 'Lima', claro: '#83a538', oscuro: '#1b2707' },
  { nombre: 'Rosa', claro: '#bd6895', oscuro: '#330e22' },
  { nombre: 'Verde', claro: '#399853', oscuro: '#0a2412' },
  { nombre: 'Violeta', claro: '#8850b6', oscuro: '#200a34' },
  { nombre: 'Turquesa', claro: '#28a09d', oscuro: '#062827' },
  { nombre: 'Celeste', claro: '#3d90cc', oscuro: '#0a2439' },
  { nombre: 'Índigo', claro: '#5a5ec4', oscuro: '#14153a' },
  { nombre: 'Ámbar', claro: '#bd7d25', oscuro: '#2e1b05' },
  { nombre: 'Cobre', claro: '#985833', oscuro: '#261308' },
  { nombre: 'Rojo', claro: '#b93838', oscuro: '#2e0808' },
];

/** El azul de PlayStation, para quien prefiere un fondo fijo. */
export const XMB_AZUL: XmbColor = { nombre: 'Azul PlayStation', claro: '#2d63c8', oscuro: '#040d26' };

/** 'mes': cambia solo cada mes · 'azul': fijo de marca · 0–11: un mes fijo. */
export type FondoXmb = 'mes' | 'azul' | number;

/** Lee la preferencia guardada; cualquier valor raro vuelve al de fábrica. */
export function leerFondo(raw: string | null): FondoXmb {
  try {
    const v: unknown = JSON.parse(raw ?? '"mes"');
    if (v === 'mes' || v === 'azul') return v;
    if (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < 12) return v;
  } catch {
    // JSON roto: se ignora
  }
  return 'mes';
}

/** Color base según la preferencia y la fecha. */
export function colorXmb(fondo: FondoXmb, fecha: Date): XmbColor {
  if (fondo === 'azul') return XMB_AZUL;
  return XMB_MESES[fondo === 'mes' ? fecha.getMonth() : fondo];
}

/** Cuánta luz tiene el fondo a esa hora: 1 a las 13 h, 0,6 a la 1 de la mañana. */
export function luzDelDia(fecha: Date): number {
  const h = fecha.getHours() + fecha.getMinutes() / 60;
  return 0.6 + 0.2 * (1 + Math.cos(((h - 13) / 24) * 2 * Math.PI));
}

const canales = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const aHex = (c: number[]) =>
  '#' + c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('');

/** Multiplica cada canal de un #rrggbb (factor < 1 lo oscurece). */
export function atenuar(hex: string, factor: number): string {
  return aHex(canales(hex).map((v) => v * factor));
}

/** Punto intermedio entre dos colores (t = 0 → a, t = 1 → b). */
export function mezclar(a: string, b: string, t: number): string {
  const ca = canales(a);
  const cb = canales(b);
  return aHex(ca.map((v, i) => v + (cb[i] - v) * t));
}

/**
 * Los tonos del fondo en modo claro: el color del mes lavado con blanco, como
 * los temas claros de la PS3; sin la luz del día (de noche no se oscurece).
 */
export function tonosFondoClaro(fondo: FondoXmb, fecha: Date): { claro: string; medio: string; oscuro: string } {
  const c = colorXmb(fondo, fecha);
  return {
    claro: mezclar('#ffffff', c.claro, 0.22),
    medio: mezclar('#f3f5f9', c.claro, 0.38),
    oscuro: mezclar('#dfe4ee', c.oscuro, 0.42),
  };
}

/** Los tres tonos del degradé de fondo para ese momento, ya con la luz del día. */
export function tonosFondo(fondo: FondoXmb, fecha: Date): { claro: string; medio: string; oscuro: string } {
  const c = colorXmb(fondo, fecha);
  const luz = luzDelDia(fecha);
  return {
    claro: atenuar(c.claro, luz),
    medio: atenuar(mezclar(c.claro, c.oscuro, 0.6), luz),
    // la sombra cambia menos: de noche igual tiene que despegarse del negro
    oscuro: atenuar(c.oscuro, 0.8 + 0.2 * luz),
  };
}
