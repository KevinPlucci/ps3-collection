import { Injectable, computed } from '@angular/core';
import { MapaSincronizado } from './mapa-sincronizado';

/** el mismo tope que la API: 10 años seguidos */
const MINUTOS_MAX = 5_256_000;

export function minutosValidos(x: unknown): number | undefined {
  const n = typeof x === 'number' ? Math.round(x) : NaN;
  return n >= 1 && n <= MINUTOS_MAX ? n : undefined;
}

/** «12,5» horas → minutos; vacío = 0 (sin horas); null = no es un número válido. */
export function leerHoras(texto: string): number | null {
  const s = texto.trim().replace(',', '.');
  if (!s) return 0;
  const min = Math.round(Number(s) * 60);
  return Number.isFinite(min) && min >= 0 && min <= MINUTOS_MAX ? min : null;
}

export const horasDe = (minutos: number): number => Math.round((minutos / 60) * 10) / 10;

/** Tiempo jugado de cada juego (norm_key → minutos), anotado a mano: PSN no lo informa en PS3. */
@Injectable({ providedIn: 'root' })
export class HorasService extends MapaSincronizado<number, { gameKey: string; minutos: number }> {
  readonly total = computed(() => [...this.datos().values()].reduce((a, b) => a + b, 0));

  constructor() {
    super({
      ruta: '/horas',
      ls: 'ps3_horas',
      leer: (k, x) => (k && k.length <= 200 ? minutosValidos(x) : undefined),
      deFila: (f) => [f.gameKey, f.minutos],
      aFila: (gameKey, minutos) => ({ gameKey, minutos }),
      errores: { bajar: 'Horas sin sincronizar: {0}', subir: 'Las últimas horas no llegaron a la nube.' },
    });
  }
}
