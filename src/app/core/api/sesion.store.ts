import { Injectable, computed, signal } from '@angular/core';

const LS_SESION = 'ps3_sesion_v1';

/** La cuenta tal cual la devuelve la API (GET /cuenta y cada sesión nueva). */
export interface Usuario {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  /** si hay token de PSN guardado (el token en sí nunca vuelve de la API) */
  psnVinculado: boolean;
  /** false en cuentas que solo entran con Google */
  tienePassword: boolean;
  esDemo: boolean;
  /** ve el panel de Administración (ausente en sesiones guardadas por versiones anteriores) */
  esAdmin?: boolean;
}

/** Respuesta de login, registro, renovar, etc. */
export interface SesionNueva {
  accessToken: string;
  /** segundos de vida del accessToken */
  expiresIn: number;
  /** solo la app de Android: la web lo recibe en una cookie httpOnly */
  refreshToken?: string;
  user: Usuario;
}

export interface Sesion {
  /** solo en memoria: nunca se guarda en el dispositivo */
  accessToken: string | null;
  /** cuándo vence el accessToken (ms desde epoch); 0 = hay que renovar */
  venceEn: number;
  /** solo la app de Android (y la web en desarrollo); la web lo tiene en una cookie httpOnly */
  refreshToken?: string;
  user: Usuario;
}

/** Lo que queda guardado en el dispositivo: quién es y, en Android, el refresh token. */
type Guardada = Pick<Sesion, 'user' | 'refreshToken'>;

/**
 * La sesión de este dispositivo. El token de acceso vive solo en memoria (cada
 * pestaña tiene el suyo y lo renueva); en el almacenamiento quedan los datos
 * de la cuenta, para arrancar mostrando quién entró, y en la app de Android el
 * refresh token. En la web ese token está en una cookie httpOnly que ningún
 * script puede leer. Solo guarda: no habla con la API.
 */
@Injectable({ providedIn: 'root' })
export class SesionStore {
  private readonly _sesion = signal<Sesion | null>(desdeGuardada(leer()));
  readonly sesion = this._sesion.asReadonly();
  readonly usuario = computed(() => this._sesion()?.user ?? null);

  constructor() {
    // las versiones anteriores guardaban también el token de acceso: se limpia
    const s = this._sesion();
    if (s) this.persistir(s);
    window.addEventListener('storage', (e) => {
      if (e.key === LS_SESION || e.key === null) this.releer();
    });
  }

  guardar(n: SesionNueva): void {
    this.escribir({
      accessToken: n.accessToken,
      venceEn: Date.now() + n.expiresIn * 1000,
      ...(n.refreshToken && { refreshToken: n.refreshToken }),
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

  /**
   * Lo último guardado (otra pestaña pudo rotar el refresh token o cerrar la
   * sesión). El token de acceso de esta pestaña se conserva si es la misma cuenta.
   */
  releer(): Sesion | null {
    const g = leer();
    const actual = this._sesion();
    const s = !g ? null : actual && actual.user.id === g.user.id ? { ...actual, ...g, refreshToken: g.refreshToken } : desdeGuardada(g);
    this._sesion.set(s);
    return s;
  }

  private escribir(s: Sesion | null): void {
    this._sesion.set(s);
    this.persistir(s);
  }

  private persistir(s: Sesion | null): void {
    try {
      if (s) {
        const g: Guardada = { user: s.user, ...(s.refreshToken && { refreshToken: s.refreshToken }) };
        localStorage.setItem(LS_SESION, JSON.stringify(g));
      } else {
        localStorage.removeItem(LS_SESION);
      }
    } catch {
      // sin almacenamiento: la sesión dura lo que la pestaña
    }
  }
}

const desdeGuardada = (g: Guardada | null): Sesion | null => g && { ...g, accessToken: null, venceEn: 0 };

function leer(): Guardada | null {
  try {
    const s = JSON.parse(localStorage.getItem(LS_SESION) ?? 'null') as Guardada | null;
    if (!s || typeof s.user?.id !== 'string') return null;
    return { user: s.user, ...(typeof s.refreshToken === 'string' && { refreshToken: s.refreshToken }) };
  } catch {
    return null;
  }
}
