// Edge Function: trae la lista de trofeos de un juego desde PSN, con el
// estado ganado/no ganado de la cuenta del usuario (#24).
//
// El token npsso del usuario se guarda en su user_metadata (psn_npsso) al
// registrarse o desde Ajustes. Acá se hace la danza OAuth de PSN
// (npsso → code → access token, constantes públicas de la app móvil de Sony,
// las mismas que usa psn-api), se busca el juego entre los títulos con
// trofeos de la cuenta y se devuelven los trofeos con su estado.
//
// Nota: PSN solo expone listas de trofeos de juegos que la cuenta jugó
// alguna vez (no hay búsqueda pública por título para PS3).

import { createClient } from 'jsr:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

// client id/secret públicos de la app Android de PlayStation (los de psn-api)
const BASIC = 'MDk1MTUxNTktNzIzNy00MzcwLTliNDAtMzgwNmU2N2MwODkxOnVjUGprYTV0bnRCMktxc1A=';
const REDIRECT = 'com.scee.psxandroid.scecompcall://redirect';

async function psnAccessToken(npsso: string): Promise<string> {
  const auth = await fetch(
    'https://ca.account.sony.com/api/authz/v3/oauth/authorize' +
      '?access_type=offline&client_id=09515159-7237-4370-9b40-3806e67c0891' +
      `&redirect_uri=${encodeURIComponent(REDIRECT)}` +
      '&response_type=code&scope=psn%3Amobile.v2.core%20psn%3Aclientapp',
    { headers: { Cookie: `npsso=${npsso}` }, redirect: 'manual' },
  );
  const location = auth.headers.get('location') ?? '';
  const code = new URL(location.replace(REDIRECT, 'http://x')).searchParams.get('code');
  if (!code) throw new Error('npsso inválido o vencido');

  const token = await fetch('https://ca.account.sony.com/api/authz/v3/oauth/token', {
    method: 'POST',
    headers: { Authorization: `Basic ${BASIC}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `code=${encodeURIComponent(code)}&redirect_uri=${encodeURIComponent(REDIRECT)}` +
      '&grant_type=authorization_code&token_format=jwt',
  });
  if (!token.ok) throw new Error('PSN no entregó el access token');
  return (await token.json()).access_token as string;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  // usuario de la app (el JWT viene en Authorization vía functions.invoke)
  const supa = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const { data: { user } } = await supa.auth.getUser();
  if (!user) return json({ error: 'sin sesión' }, 401);

  const npsso = (user.user_metadata as { psn_npsso?: string }).psn_npsso?.trim();
  if (!npsso) return json({ error: 'sin_token', message: 'No hay token PSN configurado (Ajustes → Cuenta PSN).' }, 200);

  // El cruce de títulos PSN <-> catálogo vive SOLO en el cliente
  // (src/app/core/psn-match.ts). Acá llega ya resuelto el npCommunicationId.
  let npCommId = '';
  let platform = '';
  let listMode = false;
  let legacy = false;
  try {
    const body = await req.json();
    npCommId = String(body.npCommId ?? '').trim();
    platform = String(body.platform ?? '').trim();
    listMode = body.list === true;
    legacy = !listMode && !npCommId && !!body.gameTitle;
  } catch { /* 400 abajo */ }
  if (legacy) {
    return json({
      error: 'cliente_viejo',
      message: 'Tenés una versión vieja de la app en caché. Recargá la página (Ctrl+F5) y reintentá.',
    }, 200);
  }
  if (!listMode && !npCommId) return json({ error: 'npCommId requerido' }, 400);

  try {
    const access = await psnAccessToken(npsso);
    const psn = { Authorization: `Bearer ${access}`, 'Accept-Language': 'es-ES' };

    // títulos con trofeos de la cuenta (PS3 incluido), paginado
    interface Title {
      npCommunicationId: string;
      trophyTitleName: string;
      trophyTitlePlatform: string;
      progress?: number; // % de trofeos de la cuenta en ese juego
      earnedTrophies?: { bronze: number; silver: number; gold: number; platinum: number };
      definedTrophies?: { bronze: number; silver: number; gold: number; platinum: number };
      // fecha del último trofeo ganado: lo más cercano a "última vez jugado"
      // que expone PSN para PS3 (no hay tiempo de juego en esta generación)
      lastUpdatedDateTime?: string;
    }
    const titles: Title[] = [];
    if (listMode) for (let offset = 0; ; offset += 800) {
      const r = await fetch(
        `https://m.np.playstation.com/api/trophy/v1/users/me/trophyTitles?limit=800&offset=${offset}`,
        { headers: psn },
      );
      if (!r.ok) throw new Error(`trophyTitles ${r.status}`);
      const page = await r.json();
      titles.push(...(page.trophyTitles ?? []));
      if (!page.nextOffset) break;
    }

    // modo lista: todos los juegos de PS3 de la cuenta con su % de trofeos,
    // para vincularlos en masa con la colección (Míos)
    if (listMode) {
      const sum = (t?: { bronze: number; silver: number; gold: number; platinum: number }) =>
        t ? t.bronze + t.silver + t.gold + t.platinum : 0;
      const games = titles
        .filter((t) => t.trophyTitlePlatform.includes('PS3'))
        .map((t) => ({
          name: t.trophyTitleName,
          npCommId: t.npCommunicationId,
          platform: t.trophyTitlePlatform,
          progress: t.progress ?? 0,
          earned: sum(t.earnedTrophies),
          total: sum(t.definedTrophies),
          lastPlayed: t.lastUpdatedDateTime ?? null,
        }));
      return json({ games, totalTitles: titles.length });
    }

    // definiciones + estado ganado (PS3 requiere npServiceName=trophy)
    const svc = platform.includes('PS5') ? '' : '?npServiceName=trophy';
    const base = 'https://m.np.playstation.com/api/trophy/v1';
    const [defs, earned] = await Promise.all([
      fetch(`${base}/npCommunicationIds/${npCommId}/trophyGroups/all/trophies${svc}`, { headers: psn }).then((r) => r.json()),
      fetch(`${base}/users/me/npCommunicationIds/${npCommId}/trophyGroups/all/trophies${svc}`, { headers: psn }).then((r) => r.json()),
    ]);
    const earnedById = new Map<number, boolean>(
      (earned.trophies ?? []).map((t: { trophyId: number; earned: boolean }) => [t.trophyId, !!t.earned]),
    );
    const trophies = (defs.trophies ?? []).map((t: {
      trophyId: number; trophyName?: string; trophyDetail?: string; trophyType: string;
      trophyIconUrl?: string; trophyHidden?: boolean;
    }) => ({
      name: t.trophyName ?? `Trofeo ${t.trophyId}`,
      detail: t.trophyDetail ?? '',
      type: t.trophyType, // bronze | silver | gold | platinum
      earned: earnedById.get(t.trophyId) ?? false,
      icon: t.trophyIconUrl ?? null, // ícono real del trofeo (CDN de PSN)
      hidden: !!t.trophyHidden,      // trofeo oculto ("?" en la consola)
    }));

    if (!trophies.length) {
      return json({
        error: 'sin_trofeos',
        message: 'PSN no devolvió trofeos para ese juego. Probá de nuevo en unos segundos.',
      }, 200);
    }
    return json({ npCommId, platform, trophies });
  } catch (e) {
    return json({ error: 'psn', message: String(e instanceof Error ? e.message : e) }, 200);
  }
});
