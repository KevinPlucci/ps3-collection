import { assertEquals, assertStringIncludes } from 'jsr:@std/assert@1';
import { handler } from './handler.ts';
import { NPSSO_OK, psnFalso, titulo } from './fake_psn.ts';
import type { Escenario } from './fake_psn.ts';

const CON_TOKEN = { user_metadata: { psn_npsso: `  ${NPSSO_OK}  ` } };

function pedir(body: unknown, opts: { metodo?: string; usuario?: unknown; psn?: Escenario } = {}) {
  const { fetch, llamadas } = psnFalso(opts.psn ?? {});
  const req = new Request('https://x/functions/v1/psn-trophies', {
    method: opts.metodo ?? 'POST',
    headers: { Authorization: 'Bearer JWT' },
    body: opts.metodo === 'OPTIONS' ? undefined : JSON.stringify(body),
  });
  const usuario = 'usuario' in opts ? opts.usuario : CON_TOKEN;
  return { llamadas, res: handler(req, { fetch, getUser: () => Promise.resolve(usuario as never) }) };
}
const cuerpo = async (r: Promise<Response>) => { const x = await r; return { status: x.status, json: await x.json() }; };

Deno.test('OPTIONS responde el preflight de CORS', async () => {
  const r = await pedir(null, { metodo: 'OPTIONS' }).res;
  assertEquals(r.status, 200);
  assertEquals(r.headers.get('Access-Control-Allow-Origin'), '*');
});

Deno.test('sin sesión → 401 y no se le habla a PSN', async () => {
  const { res, llamadas } = pedir({ list: true }, { usuario: null });
  assertEquals((await cuerpo(res)).status, 401);
  assertEquals(llamadas.length, 0);
});

Deno.test('usuario sin token PSN → sin_token, sin llamar a PSN', async () => {
  const { res, llamadas } = pedir({ list: true }, { usuario: { user_metadata: {} } });
  const r = await cuerpo(res);
  assertEquals(r.json.error, 'sin_token');
  assertEquals(llamadas.length, 0);
});

Deno.test('token con formato inválido → token_invalido, sin mandarlo a Sony', async () => {
  for (const malo of ['npsso-ok', NPSSO_OK.slice(1), NPSSO_OK.slice(1) + ';', 'x'.repeat(63) + '\r\nX-Inyectado: 1']) {
    const { res, llamadas } = pedir({ list: true }, { usuario: { user_metadata: { psn_npsso: malo } } });
    const r = await cuerpo(res);
    assertEquals(r.json.error, 'token_invalido', malo);
    assertEquals(llamadas.length, 0);
  }
});

Deno.test('cliente viejo (mandaba gameTitle) → aviso de recargar', async () => {
  assertEquals((await cuerpo(pedir({ gameTitle: 'Nier' }).res)).json.error, 'cliente_viejo');
});

Deno.test('ni lista ni npCommId → 400', async () => {
  assertEquals((await cuerpo(pedir({}).res)).status, 400);
});

Deno.test('cuerpo inválido → 400', async () => {
  const req = new Request('https://x', { method: 'POST', body: 'no es json' });
  const r = await handler(req, { fetch: psnFalso({}).fetch, getUser: () => Promise.resolve(CON_TOKEN) });
  assertEquals(r.status, 400);
});

Deno.test('modo lista → { games, totalTitles } con el token del usuario (recortado)', async () => {
  const { res, llamadas } = pedir({ list: true }, {
    psn: { paginas: [{ trophyTitles: [titulo('Demon\'s Souls', 'PS3'), titulo('Bloodborne', 'PS4')] }] },
  });
  const r = await cuerpo(res);
  assertEquals(r.status, 200);
  assertEquals(r.json.totalTitles, 2);
  assertEquals(r.json.games.map((g: { name: string }) => g.name), ['Demon\'s Souls']);
  assertEquals(new Headers(llamadas[0].init?.headers).get('Cookie'), `npsso=${NPSSO_OK}`);
});

Deno.test('modo trofeos → { npCommId, platform, trophies }', async () => {
  const r = await cuerpo(pedir({ npCommId: 'NPWR1', platform: 'PS3' }, {
    psn: {
      defs: [{ trophyId: 3, trophyName: 'Uno', trophyType: 'silver' }],
      ganados: [{ trophyId: 3, earned: true }],
    },
  }).res);
  assertEquals(r.json.npCommId, 'NPWR1');
  assertEquals(r.json.platform, 'PS3');
  assertEquals(r.json.trophies, [{ name: 'Uno', detail: '', type: 'silver', earned: true, icon: null, hidden: false }]);
});

Deno.test('juego sin trofeos → sin_trofeos', async () => {
  const r = await cuerpo(pedir({ npCommId: 'NPWR1', platform: 'PS3' }, { psn: { defs: [] } }).res);
  assertEquals(r.json.error, 'sin_trofeos');
});

Deno.test('token vencido → error psn con el mensaje para el usuario (status 200, lo muestra la app)', async () => {
  const r = await cuerpo(pedir({ list: true }, { psn: { npssoValido: 'otro' } }).res);
  assertEquals(r.status, 200);
  assertEquals(r.json.error, 'psn');
  assertStringIncludes(r.json.message, 'venció');
});

Deno.test('PSN caído en mitad del pedido → error psn legible', async () => {
  const r = await cuerpo(pedir({ npCommId: 'NPWR1', platform: 'PS3' }, { psn: { defsStatus: 503 } }).res);
  assertEquals(r.json.error, 'psn');
  assertStringIncludes(r.json.message, 'no respondió bien');
});
