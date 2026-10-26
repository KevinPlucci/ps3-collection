// PSN falso para los tests: responde según la URL, como la API real.
import type { Fetch } from './psn.ts';

/** npsso con el formato real (64 letras y números) que el PSN falso acepta */
export const NPSSO_OK = 'Np550k'.padEnd(64, 'x');

export const REDIRECT_OK = 'com.scee.psxandroid.scecompcall://redirect/?code=v3.CODIGO&cid=abc';

export interface Escenario {
  /** npsso que Sony acepta; cualquier otro "venció" */
  npssoValido?: string;
  /** status del canje code → token */
  tokenStatus?: number;
  /** páginas de trophyTitles en orden */
  paginas?: { trophyTitles: unknown[]; nextOffset?: number }[];
  titlesStatus?: number;
  defs?: unknown[];
  defsStatus?: number;
  ganados?: { trophyId: number; earned: boolean }[];
  ganadosStatus?: number;
}

export interface Llamada { url: string; init?: RequestInit }

export function psnFalso(e: Escenario): { fetch: Fetch; llamadas: Llamada[] } {
  const llamadas: Llamada[] = [];
  const res = (status: number, body?: unknown, headers?: Record<string, string>) =>
    new Response(body === undefined ? null : JSON.stringify(body), { status, headers });
  const fetchFn: Fetch = (url, init) => {
    llamadas.push({ url, init });
    const u = new URL(url);
    if (u.pathname.endsWith('/oauth/authorize')) {
      const cookie = new Headers(init?.headers).get('Cookie') ?? '';
      return Promise.resolve(cookie === `npsso=${e.npssoValido ?? NPSSO_OK}`
        ? res(302, undefined, { location: REDIRECT_OK })
        : res(302, undefined, { location: 'https://my.account.sony.com/central/signin/?error=login_required' }));
    }
    if (u.pathname.endsWith('/oauth/token')) {
      const st = e.tokenStatus ?? 200;
      return Promise.resolve(st === 200 ? res(200, { access_token: 'ACCESO' }) : res(st, { error: 'invalid_grant' }));
    }
    if (u.pathname.endsWith('/users/me/trophyTitles')) {
      if (e.titlesStatus && e.titlesStatus !== 200) return Promise.resolve(res(e.titlesStatus, { error: {} }));
      const offset = Number(u.searchParams.get('offset') ?? 0);
      const paginas = e.paginas ?? [{ trophyTitles: [] }];
      // la página k empieza en el nextOffset de la anterior
      let k = 0, desde = 0;
      while (k < paginas.length - 1 && desde !== offset) { desde = paginas[k].nextOffset ?? desde; k++; }
      return Promise.resolve(res(200, paginas[k]));
    }
    if (u.pathname.includes('/users/me/npCommunicationIds/')) {
      const st = e.ganadosStatus ?? 200;
      return Promise.resolve(st === 200 ? res(200, { trophies: e.ganados ?? [] }) : res(st, { error: {} }));
    }
    if (u.pathname.includes('/npCommunicationIds/')) {
      const st = e.defsStatus ?? 200;
      return Promise.resolve(st === 200 ? res(200, { trophies: e.defs ?? [] }) : res(st, { error: {} }));
    }
    return Promise.resolve(res(599, { error: 'URL no prevista en el test: ' + url }));
  };
  return { fetch: fetchFn, llamadas };
}

/** Título de trophyTitles como lo devuelve PSN. */
export function titulo(nombre: string, plataforma: string, extra: Record<string, unknown> = {}) {
  return {
    npCommunicationId: 'NPWR' + nombre.length.toString().padStart(5, '0'),
    trophyTitleName: nombre,
    trophyTitlePlatform: plataforma,
    progress: 29,
    earnedTrophies: { bronze: 10, silver: 2, gold: 1, platinum: 0 },
    definedTrophies: { bronze: 30, silver: 10, gold: 4, platinum: 1 },
    lastUpdatedDateTime: '2026-08-20T21:15:00Z',
    ...extra,
  };
}
