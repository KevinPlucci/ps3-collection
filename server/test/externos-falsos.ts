// Servicios externos de mentira (PSN, YouTube, PriceCharting, Google y Brevo)
// con lo mínimo que lee la API. En los tests no sale nada a la red.
import type { Fetch } from '../src/common/fetch';

export const NPSSO = 'a'.repeat(64);
export const GOOGLE_ID = 'cliente.apps.googleusercontent.com';

/** Perfil que "devuelve Google" para cada code. */
export const PERFILES_GOOGLE: Record<string, Record<string, unknown>> = {};
/** Pedidos que recibió el Brevo falso. */
export const ENVIOS_BREVO: unknown[] = [];

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const idToken = (payload: object) =>
  `x.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.firma`;

export const fetchFalso: Fetch = async (url, init) => {
  if (url.includes('/oauth/authorize')) {
    const cookie = String((init?.headers as Record<string, string>)?.Cookie ?? '');
    const location = cookie === `npsso=${NPSSO}`
      ? 'com.scee.psxandroid.scecompcall://redirect?code=abc'
      : 'https://my.account.sony.com/login';
    return new Response(null, { status: 302, headers: { location } });
  }
  if (url.includes('ca.account.sony.com') && url.includes('/oauth/token')) return json({ access_token: 'acceso-psn' });
  if (url.includes('/users/me/trophyTitles')) {
    return json({
      trophyTitles: [
        { npCommunicationId: 'NPWR00001_00', trophyTitleName: "Demon's Souls", trophyTitlePlatform: 'PS3', progress: 40,
          earnedTrophies: { bronze: 10, silver: 2, gold: 1, platinum: 0 }, definedTrophies: { bronze: 30, silver: 10, gold: 5, platinum: 1 } },
        { npCommunicationId: 'NPWR99999_00', trophyTitleName: 'Juego de PS4', trophyTitlePlatform: 'PS4', progress: 100 },
      ],
    });
  }
  if (url.includes('youtube.com/results')) return new Response('..."videoId":"dQw4w9WgXcQ"...');
  if (url.includes('pricecharting.com/api/products')) {
    const q = new URL(url).searchParams.get('q') ?? '';
    if (q.includes('Sin Datos')) return json({ products: [] });
    return json({ products: [
      { 'product-name': q, 'console-name': 'Playstation 3', 'loose-price': 1000, 'cib-price': 2000, 'new-price': 3000 },
      { 'product-name': q, 'console-name': 'PAL Playstation 3', 'loose-price': 1550, 'cib-price': 2550, 'new-price': 3550 },
    ] });
  }
  if (url === 'https://oauth2.googleapis.com/token') {
    const code = new URLSearchParams(String(init?.body)).get('code') ?? '';
    const perfil = PERFILES_GOOGLE[code];
    return perfil ? json({ id_token: idToken({ aud: GOOGLE_ID, ...perfil }) }) : json({ error: 'invalid_grant' }, 400);
  }
  if (url === 'https://api.brevo.com/v3/smtp/email') {
    ENVIOS_BREVO.push(JSON.parse(String(init?.body)));
    return json({ messageId: '1' }, 201);
  }
  return json({}, 404);
};
