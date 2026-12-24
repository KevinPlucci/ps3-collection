import { Injectable, computed } from '@angular/core';
import { DatosDeCopia } from './mapa-sincronizado';
import { LIMITE, SERIAL_RE } from './validacion';

/** Una fila de /coleccion/precios: lo que se pagó por una edición, en dólares. */
interface FilaPrecio {
  serial: string;
  precio: number;
}

/** Un precio aceptable (en dólares, con centavos), o undefined. */
export function precioValido(x: unknown): number | undefined {
  const n = typeof x === 'number' ? Math.round(x * 100) / 100 : NaN;
  return n > 0 && n <= LIMITE.precioMax ? n : undefined;
}

/**
 * Cuánto se pagó por cada edición de la colección (en dólares, como el tope de
 * la wishlist: la moneda elegida es solo para mostrar). Con eso se calcula el
 * valor de la colección.
 */
@Injectable({ providedIn: 'root' })
export class PreciosPagadosService extends DatosDeCopia<number, FilaPrecio> {
  /** Valor de la colección: la suma de lo pagado por las ediciones que se tienen. */
  readonly valor = computed(() => {
    const owned = this.collection.owned();
    let total = 0;
    let conPrecio = 0;
    for (const [serial, usd] of this.datos()) {
      if (!owned.has(serial)) continue;
      total += usd;
      conPrecio++;
    }
    return { total: Math.round(total * 100) / 100, conPrecio };
  });

  constructor() {
    super({
      ruta: '/coleccion/precios',
      ls: 'ps3_precios_pagados',
      leer: (serial, x) => (SERIAL_RE.test(serial) ? precioValido(x) : undefined),
      deFila: (f) => [f.serial, f.precio],
      aFila: (serial, precio) => ({ serial, precio }),
      errores: { bajar: 'Precios sin sincronizar: {0}', subir: 'El último precio no llegó a la nube.' },
    });
  }
}
