import { ApiService } from './api.service';
import { Op, PendingOps, SerialQueue } from '../pending-ops';

/** Filas por PATCH: holgado bajo los topes de la API (2.000 filas, 10.000 seriales). */
const TANDA = 1000;

/** Respuesta de un PATCH: las claves que el catálogo de la API no conoce. */
export interface ResultadoPatch {
  ignorados: string[];
}

/** PATCH { upsert, remove } en tandas. */
export async function patchEnTandas<F>(api: ApiService, ruta: string, upsert: F[], remove: string[]): Promise<void> {
  for (let i = 0; i < Math.max(upsert.length, remove.length); i += TANDA) {
    await api.patch<ResultadoPatch>(ruta, { upsert: upsert.slice(i, i + TANDA), remove: remove.slice(i, i + TANDA) });
  }
}

/**
 * El protocolo de sincronización de un recurso de la cuenta (colección,
 * wishlist, códigos, checklist): GET trae todo y PATCH aplica altas y bajas.
 * Lleva además lo que este dispositivo cambió y la API todavía no confirmó
 * (PendingOps) y sube de a un pedido por vez, en orden (SerialQueue).
 *
 * Los servicios solo deciden cómo se ve una fila y qué hacen con lo que baja.
 */
export class CanalSync<Fila> {
  readonly pendientes: PendingOps;
  private readonly cola = new SerialQueue();

  constructor(
    private readonly api: ApiService,
    private readonly ruta: string,
    lsPendientes: string,
    /** id de la cuenta con sesión ahora (null = sin sesión) */
    private readonly uidActual: () => string | null,
  ) {
    this.pendientes = new PendingOps(lsPendientes);
  }

  get activo(): boolean {
    return this.api.configurada;
  }

  bajar<T>(): Promise<T[]> {
    return this.api.get<T[]>(this.ruta);
  }

  marcar(claves: string[], op: Op): void {
    claves.forEach((k) => this.pendientes.marcar(k, op));
  }

  /**
   * Sube altas/cambios y bajas en orden. `fila` se evalúa al momento de subir:
   * si la clave cambió mientras esperaba, va el último valor. Lo que no llega
   * queda pendiente para la próxima sincronización. Devuelve si llegó.
   */
  subir(uid: string, subir: string[], borrar: string[], fila: (clave: string) => Fila | undefined): Promise<boolean> {
    return this.cola.run(async () => {
      if (!this.activo || (!subir.length && !borrar.length)) return true;
      // se cerró la sesión o se cambió de cuenta mientras esperaba: no es de esta cuenta
      if (this.uidActual() !== uid) return true;
      try {
        const filas = subir.flatMap((k) => {
          const f = fila(k);
          return f === undefined ? [] : [f];
        });
        await patchEnTandas(this.api, this.ruta, filas, borrar);
        subir.forEach((k) => this.pendientes.confirmar(k, 'put'));
        borrar.forEach((k) => this.pendientes.confirmar(k, 'del'));
        return true;
      } catch {
        return false;
      }
    });
  }
}
