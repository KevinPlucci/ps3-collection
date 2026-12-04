import { Injectable, computed, signal } from '@angular/core';

const LS_SESION = 'ps3_sesion_v1';

/** La cuenta tal cual la devuelve la API (GET /cuenta y cada sesión nueva). */
export interface Usuario {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  psnNpsso: string | null;
  /** false en cuentas que solo entran con Google */
  tienePassword: boolean;
  esDemo: boolean;
}

/** Respuesta de login, registro, renovar, etc. */
export interface SesionNueva {
  accessToken: string;
  /** segundos de vida del accessToken */
  expiresIn: number;
  refreshToken: string;
  user: Usuario;
}

export interface Sesion {
  accessToken: string;
  refreshToken: string;
  /** cuándo vence el accessToken (ms desde epoch) */
  venceEn: number;
  user: Usuario;
}

/**
 * Guarda la sesión en este dispositivo y la comparte entre pestañas: cada
 * renovación rota el refresh token, y si una pestaña siguiera con el viejo
 * la API lo tomaría como robado. Solo guarda: no habla con la API.
 */
@Injectable({ providedIn: 'root' })
export class SesionStore {
  private readonly _sesion = signal<Sesion | null>(leer());
  readonly sesion = this._sesion.asReadonly();
  readonly usuario = computed(() => this._sesion()?.user ?? null);

  constructor() {
    window.addEventListener('storage', (e) => {
      if (e.key === LS_SESION || e.key === null) this._sesion.set(leer());
    });
  }

  guardar(n: SesionNueva): void {
    this.escribir({
      accessToken: n.accessToken,
      refreshToken: n.refreshToken,
      venceEn: Date.now() + n.expiresIn * 1000,
      user: n.user,
    });
  }

  /** La cuenta cambió (Ajustes): misma sesión, datos nuevos. */
  actualizarUsuario(user: Usuario): void {
    const s = this._sesion();
    if (s && s.user.id === user.id) this.escribir({ ...s, user });
  }

  borrar(): void {
    this.escribir(null);
  }

  /** Lo último guardado, por si otra pestaña renovó y este signal todavía no se enteró. */
  releer(): Sesion | null {
    const s = leer();
    this._sesion.set(s);
    return s;
  }

  private escribir(s: Sesion | null): void {
    this._sesion.set(s);
    try {
      if (s) localStorage.setItem(LS_SESION, JSON.stringify(s));
      else localStorage.removeItem(LS_SESION);
    } catch {
      // sin almacenamiento: la sesión dura lo que la pestaña
    }
  }
}

function leer(): Sesion | null {
  try {
    const s = JSON.parse(localStorage.getItem(LS_SESION) ?? 'null') as Sesion | null;
    return s && typeof s.refreshToken === 'string' && typeof s.user?.id === 'string' ? s : null;
  } catch {
    return null;
  }
}
