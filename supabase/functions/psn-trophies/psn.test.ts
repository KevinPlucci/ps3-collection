import { assertEquals, assertRejects, assertStringIncludes } from 'jsr:@std/assert@1';
import { PsnApiError, accessToken, gameTrophies, listPs3Games, psnMessage } from './psn.ts';
import { NPSSO_OK, psnFalso, titulo } from './fake_psn.ts';

Deno.test('accessToken: npsso válido → code → access token', async () => {
  const { fetch, llamadas } = psnFalso({ npssoValido: 'NPSSO123' });
  assertEquals(await accessToken(fetch, 'NPSSO123'), 'ACCESO');
  // la cookie va en el authorize y el canje usa Basic con el client de la app
  assertEquals(new Headers(llamadas[0].init?.headers).get('Cookie'), 'npsso=NPSSO123');
  assertEquals(llamadas[0].init?.redirect, 'manual');
  assertStringIncludes(new Headers(llamadas[1].init?.headers).get('Authorization') ?? '', 'Basic ');
  assertStringIncludes(String(llamadas[1].init?.body), 'code=v3.CODIGO');
});

Deno.test('accessToken: npsso vencido → mensaje que dice qué hacer', async () => {
  const { fetch } = psnFalso({ npssoValido: 'otro' });
  const e = await assertRejects(() => accessToken(fetch, 'viejo'), PsnApiError);
  assertStringIncludes(e.message, 'venció');
  assertStringIncludes(e.message, 'Ajustes → Cuenta PSN');
});

Deno.test('accessToken: authorize sin redirección (respuesta rara) no explota con "Invalid URL"', async () => {
  const fetch = () => Promise.resolve(new Response(null, { status: 200 }));
  const e = await assertRejects(() => accessToken(fetch, 'x'), PsnApiError);
  assertStringIncludes(e.message, 'venció');
});

Deno.test('accessToken: canje rechazado', async () => {
  const { fetch } = psnFalso({ tokenStatus: 400 });
  const e = await assertRejects(() => accessToken(fetch, NPSSO_OK), PsnApiError);
  assertStringIncludes(e.message, 'PSN respondió 400');
});

Deno.test('listPs3Games: recorre todas las páginas y se queda solo con PS3', async () => {
  const { fetch, llamadas } = psnFalso({
    paginas: [
      { trophyTitles: [titulo('Gran Turismo®6', 'PS3'), titulo('Bloodborne', 'PS4')], nextOffset: 2 },
      { trophyTitles: [titulo('Rayman Origins', 'PS3,PSVITA'), titulo('Astro Bot', 'PS5')] },
    ],
  });
  const r = await listPs3Games(fetch, 'ACCESO');
  assertEquals(r.totalTitles, 4);
  assertEquals(r.games.map((g) => g.name), ['Gran Turismo®6', 'Rayman Origins']);
  assertEquals(llamadas.map((l) => new URL(l.url).searchParams.get('offset')), ['0', '2']);
  const gt6 = r.games[0];
  assertEquals([gt6.progress, gt6.earned, gt6.total], [29, 13, 45]);
  assertEquals(gt6.lastPlayed, '2026-08-20T21:15:00Z');
  assertEquals(new Headers(llamadas[0].init?.headers).get('Authorization'), 'Bearer ACCESO');
});

Deno.test('listPs3Games: título sin progreso ni fechas → valores neutros', async () => {
  const { fetch } = psnFalso({
    paginas: [{ trophyTitles: [titulo('Nuevo', 'PS3', { progress: undefined, earnedTrophies: undefined, lastUpdatedDateTime: undefined })] }],
  });
  const [g] = (await listPs3Games(fetch, 'A')).games;
  assertEquals([g.progress, g.earned, g.lastPlayed], [0, 0, null]);
});

Deno.test('listPs3Games: un nextOffset que no avanza no deja la función en un bucle', async () => {
  const { fetch, llamadas } = psnFalso({ paginas: [{ trophyTitles: [titulo('A', 'PS3')], nextOffset: 0 }] });
  await listPs3Games(fetch, 'A');
  assertEquals(llamadas.length, 1);
});

Deno.test('listPs3Games: 401 → mensaje de sesión rechazada', async () => {
  const { fetch } = psnFalso({ titlesStatus: 401 });
  const e = await assertRejects(() => listPs3Games(fetch, 'A'), PsnApiError);
  assertStringIncludes(e.message, 'rechazó la sesión');
});

const DEFS = [
  { trophyId: 0, trophyName: 'Leyenda', trophyDetail: 'Todos los trofeos', trophyType: 'platinum', trophyIconUrl: 'https://psn/0.png' },
  { trophyId: 1, trophyName: 'Primera vuelta', trophyDetail: 'Ganá una carrera', trophyType: 'bronze', trophyIconUrl: 'https://psn/1.png' },
  { trophyId: 2, trophyType: 'gold', trophyHidden: true },
];

Deno.test('gameTrophies PS3: definiciones + lo ganado por trophyId, ocultos e íconos', async () => {
  const { fetch, llamadas } = psnFalso({ defs: DEFS, ganados: [{ trophyId: 1, earned: true }, { trophyId: 2, earned: false }] });
  const t = await gameTrophies(fetch, 'A', 'NPWR00123_00', 'PS3');
  assertEquals(t.map((x) => [x.name, x.type, x.earned, x.hidden]), [
    ['Leyenda', 'platinum', false, false],
    ['Primera vuelta', 'bronze', true, false],
    ['Trofeo 2', 'gold', false, true],
  ]);
  assertEquals(t[1].icon, 'https://psn/1.png');
  assertEquals(t[2].icon, null);
  assertEquals(t[2].detail, '');
  // PS3 va por el servicio "trophy", en los dos pedidos
  for (const l of llamadas) assertEquals(new URL(l.url).searchParams.get('npServiceName'), 'trophy');
});

Deno.test('gameTrophies PS5: sin npServiceName', async () => {
  const { fetch, llamadas } = psnFalso({ defs: DEFS });
  await gameTrophies(fetch, 'A', 'NPWR1', 'PS5');
  for (const l of llamadas) assertEquals(new URL(l.url).search, '');
});

Deno.test('gameTrophies: 404 en el progreso = ninguno ganado, no un error', async () => {
  const { fetch } = psnFalso({ defs: DEFS, ganadosStatus: 404 });
  const t = await gameTrophies(fetch, 'A', 'NPWR1', 'PS3');
  assertEquals(t.every((x) => !x.earned), true);
});

Deno.test('regresión: un error de PSN en las definiciones ya no se informa como "sin trofeos"', async () => {
  const { fetch } = psnFalso({ defsStatus: 500 });
  const e = await assertRejects(() => gameTrophies(fetch, 'A', 'NPWR1', 'PS3'), PsnApiError);
  assertStringIncludes(e.message, 'no respondió bien');
});

Deno.test('psnMessage cubre los status que devuelve PSN', () => {
  assertStringIncludes(psnMessage(403, 'x'), 'rechazó la sesión');
  assertStringIncludes(psnMessage(404, 'los trofeos'), 'no tiene los trofeos');
  assertStringIncludes(psnMessage(429, 'x'), 'limitando');
  assertStringIncludes(psnMessage(503, 'x'), '(503)');
  assertStringIncludes(psnMessage(418, 'x'), 'respondió 418');
});
