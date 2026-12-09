import { Injectable, computed, inject, signal } from '@angular/core';
import { AuthService } from './auth.service';
import { watchAccount } from './sync-utils';
import { UpcService } from './upc.service';
import { errorCodigo } from './validacion';

const LS_KEY = 'ps3_historial_escaneos_v1';
const LS_LAST_UID = 'ps3_historial_escaneos_last_uid';
/** cuántos escaneos se recuerdan */
export const MAX_HISTORIAL = 50;

/**
 * - `pendiente`: código nuevo que no se pudo consultar (sin red o sin cupo);
 *   se consulta solo cuando vuelve la conexión
 * - `consultado`: ya se consultó (con o sin producto)
 */
export type EstadoEscaneo = 'pendiente' | 'consultado';

export interface Escaneo {
  code: string;
  /** cuándo se leyó (ISO) */
  at: string;
  estado: EstadoEscaneo;
  /** nombre del producto según la base de códigos, si lo trajo */
  sugerencia?: string;
}

/**
 * Los últimos códigos leídos en este dispositivo. Sirve de cola sin red: en
 * una feria sin señal se escanean las cajas y las desconocidas quedan
 * pendientes; al volver la conexión se consultan solas y queda la sugerencia,
 * para vincularlas de un toque (nada se vincula sin que el usuario lo vea).
 * Si un código ya está vinculado lo resuelve BarcodeService, también sin red.
 */
@Injectable({ providedIn: 'root' })
export class HistorialEscaneosService {
  private readonly upc = inject(UpcService);
  private readonly auth = inject(AuthService);

  private readonly _items = signal<readonly Escaneo[]>(leer());
  readonly items = this._items.asReadonly();
  readonly pendientes = computed(() => this._items().filter((e) => e.estado === 'pendiente').length);
  /** hay una ronda de consultas en curso */
  readonly consultando = signal(false);

  constructor() {
    // como los demás datos locales: no se mezclan entre cuentas
    watchAccount(this.auth, LS_LAST_UID, { cambioDeCuenta: () => this.guardar([]), conUsuario: () => undefined });
    if (typeof window !== 'undefined') window.addEventListener('online', () => void this.reintentar());
  }

  /** Anota una lectura (arriba de todo; si el código ya estaba, se mueve). */
  registrar(code: string, estado: EstadoEscaneo = 'consultado'): void {
    const previo = this._items().find((e) => e.code === code);
    const nuevo: Escaneo = { code, at: new Date().toISOString(), estado, ...(previo?.sugerencia ? { sugerencia: previo.sugerencia } : {}) };
    this.guardar([nuevo, ...this._items().filter((e) => e.code !== code)].slice(0, MAX_HISTORIAL));
  }

  marcar(code: string, cambios: Partial<Pick<Escaneo, 'estado' | 'sugerencia'>>): void {
    if (!this._items().some((e) => e.code === code)) return;
    this.guardar(this._items().map((e) => (e.code === code ? { ...e, ...cambios } : e)));
  }

  quitar(code: string): void {
    this.guardar(this._items().filter((e) => e.code !== code));
  }

  vaciar(): void {
    this.guardar([]);
  }

  /**
   * Consulta los pendientes, del más viejo al más nuevo. Corta en el primer
   * error o con el cupo agotado (siguen pendientes). Devuelve cuántos resolvió.
   */
  async reintentar(): Promise<number> {
    if (this.consultando() || !this.pendientes()) return 0;
    this.consultando.set(true);
    let resueltos = 0;
    try {
      const cola = this._items().filter((e) => e.estado === 'pendiente').map((e) => e.code).reverse();
      for (const code of cola) {
        const r = await this.upc.consultar(code);
        if (r.tipo !== 'producto') break;
        const titulo = r.producto.titulo?.trim();
        this.marcar(code, { estado: 'consultado', ...(titulo ? { sugerencia: titulo.slice(0, 200) } : {}) });
        resueltos++;
      }
    } finally {
      this.consultando.set(false);
    }
    return resueltos;
  }

  private guardar(items: readonly Escaneo[]): void {
    this._items.set(items);
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(items));
    } catch {
      /* sin espacio: queda en memoria */
    }
  }
}

/** Lo guardado, revisado campo por campo (el almacenamiento local se puede tocar a mano). */
function leer(): Escaneo[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(LS_KEY) ?? '[]');
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((x): Escaneo[] => {
      const code = typeof x?.code === 'string' ? x.code : '';
      if (errorCodigo(code) || typeof x.at !== 'string' || Number.isNaN(Date.parse(x.at))) return [];
      const estado: EstadoEscaneo = x.estado === 'pendiente' ? 'pendiente' : 'consultado';
      const sugerencia = typeof x.sugerencia === 'string' && x.sugerencia ? x.sugerencia.slice(0, 200) : undefined;
      return [{ code, at: x.at, estado, ...(sugerencia ? { sugerencia } : {}) }];
    }).slice(0, MAX_HISTORIAL);
  } catch {
    return [];
  }
}
