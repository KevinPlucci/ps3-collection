import { Capacitor } from '@capacitor/core';
import { environment } from '../../environments/environment';
import { ErrorApi } from './api/api.service';
import { isStaleChunkError } from './chunk-reload.handler';

type SentryModulo = typeof import('@sentry/angular');

let sentry: SentryModulo | null = null;

/**
 * Reporte de errores del front con Sentry. Sin `sentryDsn` (desarrollo, o
 * hasta que se cargue) no hace nada ni descarga el SDK. Con DSN, el SDK se
 * baja aparte, después del arranque: no suma a la carga inicial.
 *
 * Privacidad: sin datos personales (ni IP, ni cookies, ni usuario), sin
 * grabación de sesiones ni medición de rendimiento; antes de enviar se tachan
 * emails, tokens y links con códigos (ver limpiarEvento).
 */
export async function iniciarMonitoreo(): Promise<void> {
  const dsn = environment.sentryDsn;
  if (!dsn || sentry) return;
  const S = await import('@sentry/angular');
  S.init({
    dsn,
    environment: Capacitor.isNativePlatform() ? 'android' : 'web',
    // nada del usuario ni de los pedidos: solo el error y dónde pasó
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      stackFrameVariables: false,
    },
    tracesSampleRate: 0,
    // solo los errores: sin las integraciones que juntan más contexto
    integrations: (base) => base.filter((i) => !['Breadcrumbs', 'BrowserSession'].includes(i.name)),
    beforeSend: (evento, hint) => (debeIgnorarse(hint?.originalException) ? null : limpiarEvento(evento)),
  });
  sentry = S;
}

/** Lo manda a Sentry si está activo (lo llama el ErrorHandler de Angular). */
export function reportarError(error: unknown): void {
  sentry?.captureException(error);
}

/**
 * Errores que no son bugs: la app ya los resuelve sola (un chunk viejo tras un
 * deploy recarga la página) o son del entorno (sin red). Reportarlos gastaría
 * la cuota gratis en ruido.
 */
export function debeIgnorarse(error: unknown): boolean {
  if (isStaleChunkError(error)) return true;
  if (error instanceof ErrorApi && (error.status === 0 || error.status === 429)) return true;
  const msg = String((error as { message?: string })?.message ?? '');
  return /^(Failed to fetch|NetworkError|Load failed|The network connection was lost)/.test(msg);
}

const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/g;
const JWT = /eyJ[\w-]+\.[\w-]+\.[\w-]+/g;
/**
 * Valores de parámetros que llevan secretos: confirmación, recuperación, login de Google
 * (`google`) y el link a una colección compartida (`c`, ver CompartirService.url).
 * `urlQueryParams: false` no alcanza: en un error sin stack, Sentry usa la URL
 * completa de la página como nombre de archivo del frame, sin filtrarla.
 */
const PARAMETRO = /([?&#](?:confirmar|recuperar|google|c|token|code|codigo|state|reto|verificador|npsso|refreshToken)=)[^&#\s"]+/gi;

/** Un evento sin datos personales ni secretos: se tacha sobre el JSON completo. */
export function limpiarEvento<T extends object>(evento: T): T {
  const copia = JSON.parse(
    JSON.stringify(evento).replace(EMAIL, '[email]').replace(JWT, '[token]').replace(PARAMETRO, '$1[x]'),
  ) as T & { user?: unknown; request?: { cookies?: unknown; headers?: unknown } };
  delete copia.user;
  if (copia.request) {
    delete copia.request.cookies;
    delete copia.request.headers;
  }
  return copia;
}
