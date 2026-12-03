// Cliente mínimo de la API de trofeos de PSN (viene de la Edge Function
// supabase/functions/psn-trophies/psn.ts). Recibe el fetch por parámetro para
// poder probarlo sin red.

export type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

/** Error de PSN con un mensaje listo para mostrarle al usuario. */
export class PsnApiError extends Error {}

// client id/secret públicos de la app Android de PlayStation (los de psn-api)
const CLIENT_ID = '09515159-7237-4370-9b40-3806e67c0891';
const BASIC = 'MDk1MTUxNTktNzIzNy00MzcwLTliNDAtMzgwNmU2N2MwODkxOnVjUGprYTV0bnRCMktxc1A=';
const REDIRECT = 'com.scee.psxandroid.scecompcall://redirect';
const AUTH = 'https://ca.account.sony.com/api/authz/v3/oauth';
const TROFEOS = 'https://m.np.playstation.com/api/trophy/v1';

/** Mensaje para el usuario según el status con que respondió PSN. */
export function psnMessage(status: number, que: string): string {
  if (status === 401 || status === 403) {
    return `PSN rechazó la sesión al pedir ${que}: volvé a pegar tu token en Ajustes → Cuenta PSN.`;
  }
  if (status === 404) return `PSN no tiene ${que}.`;
  if (status === 429) return 'PSN está limitando los pedidos: esperá un minuto y reintentá.';
  if (status >= 500) return `PSN no respondió bien al pedir ${que} (${status}). Probá de nuevo en unos minutos.`;
  return `PSN respondió ${status} al pedir ${que}.`;
}

/** npsso → code → access token (la danza OAuth de la app móvil de Sony). */
export async function accessToken(fetchFn: Fetch, npsso: string): Promise<string> {
  const auth = await fetchFn(
    `${AUTH}/authorize?access_type=offline&client_id=${CLIENT_ID}` +
      `&redirect_uri=${encodeURIComponent(REDIRECT)}` +
      '&response_type=code&scope=psn%3Amobile.v2.core%20psn%3Aclientapp',
    { headers: { Cookie: `npsso=${npsso}` }, redirect: 'manual' },
  );
  // con un npsso válido Sony redirige a REDIRECT?code=…; vencido, a su login
  // (o a ningún lado). new URL acepta el esquema propio de la app.
  let code: string | null = null;
  try {
    code = new URL(auth.headers.get('location') ?? '').searchParams.get('code');
  } catch { /* sin redirección válida */ }
  if (!code) {
    throw new PsnApiError(
      'Tu token de PSN venció o no es válido (duran unos 2 meses). Generá uno nuevo y pegalo en Ajustes → Cuenta PSN.',
    );
  }

  const token = await fetchFn(`${AUTH}/token`, {
    method: 'POST',
    headers: { Authorization: `Basic ${BASIC}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `code=${encodeURIComponent(code)}&redirect_uri=${encodeURIComponent(REDIRECT)}` +
      '&grant_type=authorization_code&token_format=jwt',
  });
  if (!token.ok) throw new PsnApiError(psnMessage(token.status, 'el acceso a tu cuenta'));
  const access = ((await token.json()) as { access_token?: unknown }).access_token;
  if (typeof access !== 'string' || !access) throw new PsnApiError('PSN no entregó el acceso a tu cuenta.');
  return access;
}

type Cuenta = { bronze: number; silver: number; gold: number; platinum: number };
const suma = (t?: Cuenta) => (t ? t.bronze + t.silver + t.gold + t.platinum : 0);

export interface PsnGame {
  name: string;
  npCommId: string;
  platform: string;
  /** % de trofeos de la cuenta en ese juego (PSN lo pondera por tipo de trofeo) */
  progress: number;
  earned: number;
  total: number;
  /** fecha del último trofeo ganado: lo más cercano a "última vez jugado" en PS3 */
  lastPlayed: string | null;
}

/** Juegos de PS3 con trofeos de la cuenta, recorriendo todas las páginas. */
export async function listPs3Games(fetchFn: Fetch, access: string): Promise<{ games: PsnGame[]; totalTitles: number }> {
  interface Title {
    npCommunicationId: string;
    trophyTitleName: string;
    trophyTitlePlatform: string;
    progress?: number;
    earnedTrophies?: Cuenta;
    definedTrophies?: Cuenta;
    lastUpdatedDateTime?: string;
  }
  const titles: Title[] = [];
  for (let offset = 0; ; ) {
    const r = await fetchFn(`${TROFEOS}/users/me/trophyTitles?limit=800&offset=${offset}`, { headers: cabeceras(access) });
    if (!r.ok) throw new PsnApiError(psnMessage(r.status, 'la lista de tus juegos'));
    const page = (await r.json()) as { trophyTitles?: Title[]; nextOffset?: number };
    titles.push(...(page.trophyTitles ?? []));
    if (!page.nextOffset || page.nextOffset <= offset) break;
    offset = page.nextOffset;
  }
  const games = titles
    // "PS3,PSVITA" también es de PS3 (títulos cross-buy)
    .filter((t) => t.trophyTitlePlatform.split(',').includes('PS3'))
    .map((t) => ({
      name: t.trophyTitleName,
      npCommId: t.npCommunicationId,
      platform: t.trophyTitlePlatform,
      progress: t.progress ?? 0,
      earned: suma(t.earnedTrophies),
      total: suma(t.definedTrophies),
      lastPlayed: t.lastUpdatedDateTime ?? null,
    }));
  return { games, totalTitles: titles.length };
}

export interface PsnTrophy {
  name: string;
  detail: string;
  /** bronze | silver | gold | platinum */
  type: string;
  earned: boolean;
  /** ícono real del trofeo (CDN de PSN) */
  icon: string | null;
  /** trofeo oculto ("?" en la consola) */
  hidden: boolean;
}

/** Trofeos de un juego con el estado ganado/no ganado de la cuenta. */
export async function gameTrophies(
  fetchFn: Fetch, access: string, npCommId: string, platform: string,
): Promise<PsnTrophy[]> {
  // PS3, PS4 y Vita van por el servicio "trophy"; PS5 por "trophy2" (el default)
  const svc = platform.includes('PS5') ? '' : '?npServiceName=trophy';
  const id = encodeURIComponent(npCommId);
  const [defs, earned] = await Promise.all([
    fetchFn(`${TROFEOS}/npCommunicationIds/${id}/trophyGroups/all/trophies${svc}`, { headers: cabeceras(access) }),
    fetchFn(`${TROFEOS}/users/me/npCommunicationIds/${id}/trophyGroups/all/trophies${svc}`, { headers: cabeceras(access) }),
  ]);
  if (!defs.ok) throw new PsnApiError(psnMessage(defs.status, 'los trofeos de ese juego'));
  // 404 en el progreso = la cuenta no tiene avance en ese título: ninguno ganado
  if (!earned.ok && earned.status !== 404) throw new PsnApiError(psnMessage(earned.status, 'tu progreso en ese juego'));

  const ganados = new Map<number, boolean>(
    (earned.ok ? ((await earned.json()) as { trophies?: { trophyId: number; earned: boolean }[] }).trophies ?? [] : [])
      .map((t: { trophyId: number; earned: boolean }) => [t.trophyId, !!t.earned]),
  );
  return (((await defs.json()) as { trophies?: never[] }).trophies ?? []).map((t: {
    trophyId: number; trophyName?: string; trophyDetail?: string; trophyType: string;
    trophyIconUrl?: string; trophyHidden?: boolean;
  }) => ({
    name: t.trophyName ?? `Trofeo ${t.trophyId}`,
    detail: t.trophyDetail ?? '',
    type: t.trophyType,
    earned: ganados.get(t.trophyId) ?? false,
    icon: t.trophyIconUrl ?? null,
    hidden: !!t.trophyHidden,
  }));
}

const cabeceras = (access: string) => ({ Authorization: `Bearer ${access}`, 'Accept-Language': 'es-ES' });
