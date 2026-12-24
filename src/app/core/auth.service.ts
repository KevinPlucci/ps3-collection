import { Injectable, NgZone, computed, inject, signal } from '@angular/core';
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';
import { environment } from '../../environments/environment';
import { ApiService, ErrorApi, mensajeDe } from './api/api.service';
import { SesionNueva, SesionStore, Usuario } from './api/sesion.store';

const LS_RECENT = 'ps3_ultimos_usuarios_v1';

/**
 * La app de Android entra con Google desde el navegador del celular (Google no
 * deja hacerlo dentro de un WebView) y la API la devuelve a este link propio.
 */
const VUELTA_APP = 'ar.ps3coleccion.app://auth';
/**
 * Verificador PKCE del login con Google en curso (app de Android). Ese link
 * propio lo podría registrar otra app instalada; sin este verificador, el
 * código que se lleve no le sirve.
 */
const LS_PKCE = 'ps3_pkce_v1';

/** Usuario recordado en ESTA PC (solo email y nombre; jamás la contraseña). */
export interface RecentUser {
  email: string;
  name?: string;
}

export type { Usuario };

/** Lo que trae la URL al volver de un email o de Google, ya resuelto para mostrar. */
export interface AvisoDeVuelta {
  tipo: 'ok' | 'error';
  texto: string;
}

/** Motivos con los que la API vuelve de Google (#error=…). */
const ERRORES_GOOGLE: Record<string, string> = {
  google_cancelado: 'Se canceló el acceso con Google.',
  google_sin_email: 'Tu cuenta de Google no tiene el email verificado.',
  google_state: 'El inicio de sesión con Google venció. Probá de nuevo.',
  google_deshabilitado: 'El inicio de sesión con Google no está habilitado.',
};

/**
 * Sesión y cuenta del usuario contra la API propia. Todos los métodos de
 * acción devuelven un mensaje de error para mostrar, o null si salió bien.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly api = inject(ApiService);
  private readonly sesiones = inject(SesionStore);

  readonly user = this.sesiones.usuario;
  /** true cuando ya se resolvió la sesión inicial (evita parpadeo de UI). */
  readonly ready = signal(false);
  /** true mientras el usuario llegó desde un link de recuperación de contraseña. */
  readonly recovering = signal(false);
  /** resultado de confirmar el email o de volver de Google, para mostrarlo en el login */
  readonly aviso = signal<AvisoDeVuelta | null>(null);
  /** email al que le falta confirmar la cuenta (el login ofrece reenviar el correo) */
  readonly sinConfirmar = signal<string | null>(null);
  /** si la API tiene el login con Google configurado */
  readonly googleHabilitado = signal(false);

  readonly firstName = computed(() => this.user()?.firstName?.trim() || null);
  readonly lastName = computed(() => this.user()?.lastName?.trim() || null);
  /** Si la cuenta tiene un token de PSN guardado (#24). El token queda en el servidor. */
  readonly psnVinculado = computed(() => !!this.user()?.psnVinculado);
  /** La cuenta demo la comparte todo el que prueba la app: no se cambia ni se borra. */
  readonly esDemo = computed(() => !!this.user()?.esDemo);
  readonly esAdmin = computed(() => !!this.user()?.esAdmin);
  /** false en cuentas que solo entran con Google: no hay contraseña que cambiar */
  readonly tienePassword = computed(() => this.user()?.tienePassword ?? true);

  private tokenRecuperacion: string | null = null;

  private readonly zone = inject(NgZone);

  constructor() {
    void this.arrancar();
    if (Capacitor.isNativePlatform()) {
      void App.addListener('appUrlOpen', ({ url }) => {
        if (!url.startsWith(VUELTA_APP)) return;
        void Browser.close().catch(() => undefined);
        this.zone.run(() => void this.procesarVuelta(new URLSearchParams(), new URLSearchParams(url.split('#')[1] ?? '')));
      });
    }
  }

  private async arrancar(): Promise<void> {
    if (!this.api.configurada) {
      this.ready.set(true);
      return;
    }
    try {
      await this.leerVuelta();
      // la cuenta pudo cambiar desde otro dispositivo: se refresca sin frenar el arranque
      if (this.sesiones.sesion()) void this.refrescarCuenta();
    } finally {
      this.ready.set(true);
    }
    this.api.get<{ habilitado: boolean }>('/auth/google/estado', { sesion: false })
      .then((r) => this.googleHabilitado.set(r.habilitado))
      .catch(() => undefined);
  }

  /**
   * Los links de los emails y la vuelta de Google traen un token de un solo
   * uso en la URL: /entrar?confirmar=…, ?recuperar=…, #google=… o #error=….
   */
  private async leerVuelta(): Promise<void> {
    const search = (window as { __initialSearch?: string }).__initialSearch ?? location.search;
    const query = new URLSearchParams(search);
    const hash = new URLSearchParams(location.hash.slice(1));
    const confirmar = query.get('confirmar');
    const recuperar = query.get('recuperar');
    const google = hash.get('google');
    const error = hash.get('error');
    if (!confirmar && !recuperar && !google && !error) return;
    // que un F5 no vuelva a gastar el token
    history.replaceState(history.state, '', location.pathname);
    (window as { __initialSearch?: string }).__initialSearch = '';
    await this.procesarVuelta(query, hash);
  }

  private async procesarVuelta(query: URLSearchParams, hash: URLSearchParams): Promise<void> {
    const confirmar = query.get('confirmar');
    const recuperar = query.get('recuperar');
    const google = hash.get('google');
    const error = hash.get('error');

    if (recuperar) {
      this.tokenRecuperacion = recuperar;
      this.recovering.set(true);
    } else if (confirmar) {
      const r = await this.entrar(this.api.post<SesionNueva>('/auth/confirmar', { token: confirmar }, { sesion: false }));
      this.aviso.set(r ? { tipo: 'error', texto: r } : { tipo: 'ok', texto: '¡Email confirmado! Ya podés usar tu cuenta.' });
    } else if (google) {
      const verificador = localStorage.getItem(LS_PKCE);
      localStorage.removeItem(LS_PKCE);
      const r = await this.entrar(this.api.post<SesionNueva>('/auth/google/canje',
        { token: google, ...(verificador && { verificador }) }, { sesion: false }));
      if (r) this.aviso.set({ tipo: 'error', texto: r });
    } else if (error) {
      this.aviso.set({ tipo: 'error', texto: ERRORES_GOOGLE[error] ?? 'No se pudo entrar con Google. Probá de nuevo.' });
    }
  }

  // ---------- entrar y salir ----------

  async signIn(email: string, password: string): Promise<string | null> {
    this.sinConfirmar.set(null);
    return this.entrar(this.api.post<SesionNueva>('/auth/login', { email, password }, { sesion: false }), (e) => {
      if (e.code === 'email_no_confirmado') this.sinConfirmar.set(email);
    });
  }

  /** null si entró; 'CONFIRM_EMAIL' si tiene que confirmar el email; si no, el error. */
  async signUp(
    email: string,
    password: string,
    datos: { firstName: string; lastName: string; psnNpsso?: string },
  ): Promise<string | null> {
    try {
      const r = await this.api.post<{ session: SesionNueva | null; confirmar: boolean }>(
        '/auth/registro', { email, password, ...datos }, { sesion: false });
      if (!r.session) return 'CONFIRM_EMAIL';
      this.empezar(r.session);
      return null;
    } catch (e) {
      return mensajeDe(e);
    }
  }

  async reenviarConfirmacion(email: string): Promise<string | null> {
    return this.accion(() => this.api.post('/auth/reenviar-confirmacion', { email }, { sesion: false }));
  }

  /** Va a Google a través de la API, que vuelve a /entrar#google=… */
  signInWithGoogle(): string | null {
    if (!this.api.configurada) return 'La sincronización no está configurada.';
    if (!this.googleHabilitado()) return 'El acceso con Google todavía no está habilitado.';
    if (Capacitor.isNativePlatform()) {
      // vuelve por appUrlOpen (ver el constructor)
      void this.googleNativo();
      return null;
    }
    location.assign(this.api.url(`/auth/google?vuelta=${encodeURIComponent(location.origin)}`));
    return null;
  }

  private async googleNativo(): Promise<void> {
    const { verificador, reto } = await pkce();
    localStorage.setItem(LS_PKCE, verificador);
    const q = new URLSearchParams({ vuelta: VUELTA_APP, reto });
    await Browser.open({ url: this.api.url(`/auth/google?${q}`) });
  }

  /** Cuenta demo real y confirmada (#5), con contraseña fija. */
  signInDemo(): Promise<string | null> {
    return this.signIn(environment.demoEmail, environment.demoPassword);
  }

  async signOut(): Promise<void> {
    // la sesión se cierra en la API si se puede; la local se borra siempre
    await this.api.post('/auth/logout').catch(() => undefined);
    this.sesiones.borrar();
  }

  // ---------- contraseña olvidada ----------

  /** Envía el email de recuperación (con el link a /entrar?recuperar=…). */
  resetPassword(email: string): Promise<string | null> {
    return this.accion(() => this.api.post('/auth/recuperar', { email }, { sesion: false }));
  }

  /** Define la contraseña nueva al volver del link de recuperación; queda con sesión. */
  async updatePassword(password: string): Promise<string | null> {
    const token = this.tokenRecuperacion;
    if (!token) return 'El link de recuperación ya se usó: pedí uno nuevo.';
    const error = await this.entrar(this.api.post<SesionNueva>('/auth/recuperar/nueva', { token, password }, { sesion: false }));
    if (!error) {
      this.tokenRecuperacion = null;
      this.recovering.set(false);
    }
    return error;
  }

  // ---------- la cuenta, desde Ajustes ----------

  updateName(nombre: string, apellido: string): Promise<string | null> {
    if (this.esDemo()) return Promise.resolve('La cuenta demo no se puede modificar.');
    return this.cambiarCuenta({ firstName: nombre, lastName: apellido });
  }

  /** Guarda (o borra, con '') el token npsso de PSN. */
  updatePsnToken(npsso: string): Promise<string | null> {
    return this.cambiarCuenta({ psnNpsso: npsso.trim() || null });
  }

  /** Cambia la contraseña confirmando la actual; cierra las otras sesiones. */
  changePassword(actual: string, nueva: string): Promise<string | null> {
    if (this.esDemo()) return Promise.resolve('La cuenta demo no se puede modificar.');
    return this.accion(() => this.api.post('/cuenta/password', { actual, nueva }));
  }

  /** Borra la cuenta y todos sus datos, confirmando antes la contraseña. */
  async deleteAccount(password: string): Promise<string | null> {
    if (this.esDemo()) return 'La cuenta demo no se puede borrar.';
    const error = await this.accion(() => this.api.post('/cuenta/borrar', this.tienePassword() ? { password } : {}));
    if (!error) this.sesiones.borrar();
    return error;
  }

  private async refrescarCuenta(): Promise<void> {
    try {
      this.sesiones.actualizarUsuario(await this.api.get<Usuario>('/cuenta'));
    } catch {
      // sin red: sigue con la copia guardada; si la sesión venció, la API ya la borró
    }
  }

  private cambiarCuenta(cambios: Partial<Pick<Usuario, 'firstName' | 'lastName'>> & { psnNpsso?: string | null }): Promise<string | null> {
    return this.accion(async () => this.sesiones.actualizarUsuario(await this.api.patch<Usuario>('/cuenta', cambios)));
  }

  // ---------- internos ----------

  /** Corre la acción y devuelve null o el mensaje de error. */
  private async accion(hacer: () => Promise<unknown>): Promise<string | null> {
    try {
      await hacer();
      return null;
    } catch (e) {
      return mensajeDe(e);
    }
  }

  /** Espera una sesión nueva y la inicia; devuelve null o el mensaje de error. */
  private async entrar(pedido: Promise<SesionNueva>, siFalla?: (e: ErrorApi) => void): Promise<string | null> {
    try {
      this.empezar(await pedido);
      return null;
    } catch (e) {
      if (e instanceof ErrorApi) siFalla?.(e);
      return mensajeDe(e);
    }
  }

  private empezar(s: SesionNueva): void {
    this.sesiones.guardar(s);
    this.rememberRecent(s.user.email, s.user.firstName ?? undefined);
  }

  // ---------- últimos usuarios de esta PC (#9) ----------

  /** Máx. 2, solo email+nombre, anclado a este dispositivo vía localStorage. */
  recentUsers(): RecentUser[] {
    try {
      const raw = JSON.parse(localStorage.getItem(LS_RECENT) ?? '[]');
      return Array.isArray(raw)
        ? raw.filter((u): u is RecentUser => typeof u?.email === 'string').slice(0, 2)
        : [];
    } catch {
      return [];
    }
  }

  private rememberRecent(email: string, name?: string): void {
    if (email === environment.demoEmail) return; // la demo no es "tu" usuario
    const rest = this.recentUsers().filter((u) => u.email !== email);
    localStorage.setItem(LS_RECENT, JSON.stringify([{ email, name }, ...rest].slice(0, 2)));
  }
}

/** Verificador PKCE al azar y su reto S256 (RFC 7636). */
export async function pkce(): Promise<{ verificador: string; reto: string }> {
  const base64url = (b: ArrayBuffer | Uint8Array) =>
    btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const verificador = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const reto = base64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verificador)));
  return { verificador, reto };
}
