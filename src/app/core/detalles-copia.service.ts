import { Injectable } from '@angular/core';
import { DatosDeCopia } from './mapa-sincronizado';
import { SERIAL_RE } from './validacion';

export const CONDICIONES = [
  { id: 'sellado', nombre: 'Sellado' },
  { id: 'completo', nombre: 'Completo (con manual)' },
  { id: 'sin_manual', nombre: 'Sin manual' },
  { id: 'solo_disco', nombre: 'Solo el disco' },
] as const;
export type Condicion = (typeof CONDICIONES)[number]['id'];
export const nombreCondicion = (c: string): string => CONDICIONES.find((x) => x.id === c)?.nombre ?? '';

export const NOTAS_MAX = 500;

/** Lo que se anota de una copia; sin anotar nada es «completo», sin fecha ni notas. */
export interface DetalleCopia {
  condicion: Condicion;
  /** AAAA-MM-DD */
  compradaEl: string | null;
  notas: string | null;
}
export const DETALLE_VACIO: DetalleCopia = { condicion: 'completo', compradaEl: null, notas: null };

/** Un día que existe, entre 2006 (salió la PS3) y hoy; si no, null. */
export function fechaDeCompra(x: unknown, hoy = new Date()): string | null {
  if (typeof x !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(x)) return null;
  const d = new Date(`${x}T00:00:00Z`);
  if (isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== x) return null;
  const manana = new Date(hoy.getTime() + 86_400_000).toISOString().slice(0, 10);
  return x >= '2006-01-01' && x <= manana ? x : null;
}

/** undefined si no queda nada anotado: esa copia no necesita fila. */
export function detalleValido(x: unknown): DetalleCopia | undefined {
  if (!x || typeof x !== 'object') return undefined;
  const d = x as Record<string, unknown>;
  const limpio: DetalleCopia = {
    condicion: CONDICIONES.some((c) => c.id === d['condicion']) ? (d['condicion'] as Condicion) : 'completo',
    compradaEl: fechaDeCompra(d['compradaEl']),
    notas: (typeof d['notas'] === 'string' && d['notas'].trim().slice(0, NOTAS_MAX)) || null,
  };
  return limpio.condicion === 'completo' && !limpio.compradaEl && !limpio.notas ? undefined : limpio;
}

/** Estado, fecha de compra y notas de cada copia de la colección. */
@Injectable({ providedIn: 'root' })
export class DetallesCopiaService extends DatosDeCopia<DetalleCopia, DetalleCopia & { serial: string }> {
  constructor() {
    super({
      ruta: '/coleccion/detalles',
      ls: 'ps3_detalles_copia',
      leer: (serial, x) => (SERIAL_RE.test(serial) ? detalleValido(x) : undefined),
      deFila: (f) => [f.serial, f],
      aFila: (serial, d) => ({ serial, ...d }),
      errores: { bajar: 'Datos de tus copias sin sincronizar: {0}', subir: 'El último dato de la copia no llegó a la nube.' },
    });
  }

  /** Cambia solo algunos campos. */
  cambiar(serial: string, cambio: Partial<DetalleCopia>): void {
    this.fijar(serial, { ...(this.de(serial) ?? DETALLE_VACIO), ...cambio });
  }
}
