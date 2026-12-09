import { Injectable, inject } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { environment } from '../../../environments/environment';
import { SesionStore } from './sesion.store';

/** Error de la API con un código estable y un mensaje en español listo para mostrar. */
export class ErrorApi extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

const SIN_RED = 'No pudimos conectar con el servidor. Revisá tu conexión y probá de nuevo en unos minutos.';
/** renovar un poco antes de que venza, para no mandar pedidos con un token a punto de morir */
const MARGEN_MS = 30_000;
/** el plan gratis de Render duerme el servidor: despertarlo lleva ~50 s */
const ESPERA_MS = 90_000;

type Metodo = 'GET' | 'POST' | 'PATCH';
interface Opciones {
  /** false = ruta pública: sin token ni renovación (login, catálogo…) */
  sesion?: boolean;
}

/**
 * Cliente HTTP de la API propia (server/). Agrega el token de la sesión, lo
 * renueva cuando vence (una sola renovación a la vez, también entre pestañas)
 * y convierte toda falla en ErrorApi. Los servicios no ven ni fetch ni tokens.
 */
@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly sesiones = inject(SesionStore);
  /** la API directa: la app de Android y la vuelta de Google */
  private readonly directa = environment.apiUrl.replace(/\/+$/, '');
  /**
   * La web publicada habla con la API a través de /api (functions/api), del
   * mismo sitio: así la sesión puede ir en una cookie httpOnly.
   */
  private readonly base = !Capacitor.isNativePlatform() && environment.apiWeb ? environment.apiWeb : this.directa;
  private renovando: Promise<boolean> | null = null;

  /** Sin API (apiUrl vacía): la app funciona solo con los datos de este dispositivo. */
  get configurada(): boolean {
    return this.directa !== '';
  }

  /** URL absoluta de la API, para navegar a ella (login con Google: Google vuelve a la API directa). */
  url(ruta: string): string {
    return this.directa + ruta;
  }

  get<T>(ruta: string, op?: Opciones): Promise<T> {
    return this.pedir<T>('GET', ruta, undefined, op);
  }

  post<T = void>(ruta: string, cuerpo?: unknown, op?: Opciones): Promise<T> {
    return this.pedir<T>('POST', ruta, cuerpo, op);
  }

  patch<T = void>(ruta: string, cuerpo: unknown, op?: Opciones): Promise<T> {
    return this.pedir<T>('PATCH', ruta, cuerpo, op);
  }

  private async pedir<T>(metodo: Metodo, ruta: string, cuerpo: unknown, { sesion = true }: Opciones = {}): Promise<T> {
    if (!this.configurada) throw new ErrorApi(0, 'sin_api', 'La sincronización no está configurada.');
    const token = sesion ? await this.tokenVigente() : null;
    let res = await this.enviar(metodo, ruta, cuerpo, token);
    if (res.status === 401 && token && (await this.renovar())) {
      res = await this.enviar(metodo, ruta, cuerpo, this.sesiones.sesion()?.accessToken ?? null);
    }
    return leerRespuesta<T>(res);
  }

  /** El access token de la sesión, renovado antes si está por vencer (o si recién arranca). */
  private async tokenVigente(): Promise<string | null> {
    const s = this.sesiones.sesion();
    if (!s) return null;
    if (s.accessToken && s.venceEn - Date.now() > MARGEN_MS) return s.accessToken;
    await this.renovar();
    return this.sesiones.sesion()?.accessToken ?? null;
  }

  /**
   * Una sola renovación en vuelo por pestaña. Entre pestañas las ordena Web
   * Locks: cada renovación rota el refresh token, y dos a la vez con el mismo
   * harían que la API lo tome como robado.
   */
  private renovar(): Promise<boolean> {
    this.renovando ??= this.renovarYa().finally(() => (this.renovando = null));
    return this.renovando;
  }

  private async renovarYa(): Promise<boolean> {
    const renovar = async (): Promise<boolean> => {
      // el refresh token más nuevo: otra pestaña pudo rotarlo mientras esperábamos
      const s = this.sesiones.releer();
      if (!s) return false;
      try {
        // en la web no hay refresh token a mano: lo pone el navegador (cookie httpOnly)
        const res = await this.enviar('POST', '/auth/renovar', s.refreshToken ? { refreshToken: s.refreshToken } : {}, null);
        if (res.ok) {
          this.sesiones.guardar(await res.json());
          return true;
        }
        // la sesión venció o se cerró desde otro lado: a iniciar sesión de nuevo
        if (res.status === 401) this.sesiones.borrar();
        return false;
      } catch {
        return false; // sin red: la sesión sigue y se reintenta con el próximo pedido
      }
    };
    return navigator.locks ? await navigator.locks.request('ps3-renovar-sesion', renovar) : renovar();
  }

  private async enviar(metodo: Metodo, ruta: string, cuerpo: unknown, token: string | null): Promise<Response> {
    const headers: Record<string, string> = {};
    if (cuerpo !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers['Authorization'] = `Bearer ${token}`;
    try {
      return await fetch(this.base + ruta, {
        method: metodo,
        headers,
        body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
        signal: AbortSignal.timeout?.(ESPERA_MS),
      });
    } catch {
      throw new ErrorApi(0, 'sin_red', SIN_RED);
    }
  }
}

async function leerRespuesta<T>(res: Response): Promise<T> {
  if (res.status === 204) return undefined as T;
  const cuerpo: unknown = await res.json().catch(() => null);
  if (res.ok) return cuerpo as T;
  throw errorDe(res.status, cuerpo);
}

/** { code, message } de la API, o el formato de validación de Nest ({ message: string[] }). */
function errorDe(status: number, cuerpo: unknown): ErrorApi {
  const c = (cuerpo ?? {}) as { code?: unknown; message?: unknown };
  const code = typeof c.code === 'string' ? c.code : `http_${status}`;
  // el freno por cuenta trae su propio mensaje (cuánto esperar); el de la IP, no
  if (status === 429 && code !== 'cuenta_frenada') return new ErrorApi(status, 'demasiados_intentos', 'Demasiados intentos, esperá un momento.');
  if (status >= 500 || status === 0) {
    return new ErrorApi(status, code, 'El servidor tuvo un problema. Probá de nuevo en unos minutos.');
  }
  const message = Array.isArray(c.message) ? c.message[0] : c.message;
  return new ErrorApi(status, code, typeof message === 'string' && message ? message : 'No se pudo completar el pedido.');
}

/** El mensaje para mostrar de cualquier error (ErrorApi o no). */
export function mensajeDe(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
