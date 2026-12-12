import { Injectable, computed, inject, signal } from '@angular/core';
import { AuthService } from './auth.service';
import { watchAccount } from './sync-utils';

const LS_KEY = 'ps3_promocionales_v1';
const LS_LAST_UID = 'ps3_promocionales_last_uid';

/**
 * ¿Es el código genérico de las copias promocionales? Las «Not for Resale»
 * traen 0 00000 00000 0: el mismo para muchos juegos distintos, así que no
 * se puede vincular a uno solo como un código normal.
 */
export function esCodigoGenerico(codigo: string): boolean {
  return /^0+$/.test(codigo);
}

/**
 * Las copias promocionales («Not for Resale») que registraste escaneando el
 * código genérico: al volver a leerlo, el escáner las ofrece para elegir.
 * Se guardan en este dispositivo (la nube guarda un juego por código).
 */
@Injectable({ providedIn: 'root' })
export class PromocionalesService {
  private readonly auth = inject(AuthService);
  private readonly _serials = signal<readonly string[]>(leer());

  /** las ediciones, la última registrada primero */
  readonly serials = this._serials.asReadonly();
  private readonly conjunto = computed(() => new Set(this._serials()));

  constructor() {
    watchAccount(this.auth, LS_LAST_UID, {
      // las copias de otra cuenta no se mezclan con las de esta
      cambioDeCuenta: () => this.persistir([]),
      conUsuario: () => undefined,
    });
  }

  /** ¿Esa edición está registrada como copia promocional? */
  es(serial: string): boolean {
    return this.conjunto().has(serial);
  }

  agregar(serial: string): void {
    this.persistir([serial, ...this._serials().filter((s) => s !== serial)]);
  }

  quitar(serial: string): void {
    this.persistir(this._serials().filter((s) => s !== serial));
  }

  private persistir(lista: string[]): void {
    this._serials.set(lista);
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(lista));
    } catch {
      // sin almacenamiento: vale para esta sesión
    }
  }
}

function leer(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(LS_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string' && /^[A-Z]{4}\d{5}$/.test(s)) : [];
  } catch {
    return [];
  }
}
