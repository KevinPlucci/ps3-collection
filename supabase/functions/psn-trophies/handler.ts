// Lógica HTTP de la Edge Function psn-trophies, separada de Deno.serve y de
// Supabase para poder probarla sin red (handler.test.ts).
//
// Contrato (lo usa src/app/core/psn.service.ts; no cambiarlo sin el cliente):
//   { list: true }                 → { games: PsnGame[], totalTitles }
//   { npCommId, platform }         → { npCommId, platform, trophies: PsnTrophy[] }
//   errores de la app (status 200) → { error, message }
//
// El cruce de títulos PSN ↔ catálogo vive SOLO en el cliente
// (src/app/core/psn-match.ts): acá llega ya resuelto el npCommunicationId.

import { Fetch, PsnApiError, accessToken, gameTrophies, listPs3Games } from './psn.ts';

export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

export interface Deps {
  fetch: Fetch;
  /** usuario dueño del JWT del pedido, o null si no hay sesión válida */
  getUser: (authorization: string) => Promise<{ user_metadata?: Record<string, unknown> } | null>;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

/** Un npsso de Sony: 64 letras y números. */
const NPSSO_RE = /^[A-Za-z0-9]{64}$/;

export async function handler(req: Request, deps: Deps): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  const user = await deps.getUser(req.headers.get('Authorization') ?? '');
  if (!user) return json({ error: 'sin sesión' }, 401);

  // token npsso del usuario: se carga al registrarse o en Ajustes → Cuenta PSN
  const npsso = String(user.user_metadata?.['psn_npsso'] ?? '').trim();
  if (!npsso) {
    return json({ error: 'sin_token', message: 'No hay token PSN configurado (Ajustes → Cuenta PSN).' });
  }
  // el perfil se puede escribir por la API sin pasar por la app: el token se
  // revisa acá también antes de meterlo en la cookie que va a Sony
  if (!NPSSO_RE.test(npsso)) {
    return json({
      error: 'token_invalido',
      message: 'El token PSN guardado no tiene el formato de un npsso (64 letras y números). ' +
        'Volvé a pegarlo en Ajustes → Cuenta PSN.',
    });
  }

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
  } catch { /* cuerpo inválido: 400 abajo */ }
  if (legacy) {
    return json({
      error: 'cliente_viejo',
      message: 'Tenés una versión vieja de la app en caché. Recargá la página (Ctrl+F5) y reintentá.',
    });
  }
  if (!listMode && !npCommId) return json({ error: 'npCommId requerido' }, 400);

  try {
    const access = await accessToken(deps.fetch, npsso);
    if (listMode) return json(await listPs3Games(deps.fetch, access));

    const trophies = await gameTrophies(deps.fetch, access, npCommId, platform);
    if (!trophies.length) {
      return json({ error: 'sin_trofeos', message: 'PSN no tiene trofeos cargados para ese juego.' });
    }
    return json({ npCommId, platform, trophies });
  } catch (e) {
    const message = e instanceof PsnApiError
      ? e.message
      : `No se pudo hablar con PSN: ${e instanceof Error ? e.message : String(e)}`;
    return json({ error: 'psn', message });
  }
}
