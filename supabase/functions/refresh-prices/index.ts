// Edge Function: refresca precios de PriceCharting hacia edition_prices.
//
// Procesa un lote por invocación (las más antiguas primero), pensada para
// correr por cron cada hora: ~19 h para el ciclo completo de 5.632 ediciones.
//
// Secrets requeridos (supabase secrets set):
//   PRICECHARTING_TOKEN  — token de la API (suscripción, ~US$6/mes)
// SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY los inyecta la plataforma.
//
// Deploy:    supabase functions deploy refresh-prices
// Cron:      en el dashboard, Integrations → Cron → cada hora →
//            select net.http_post(
//              url := 'https://<ref>.supabase.co/functions/v1/refresh-prices',
//              headers := jsonb_build_object('Authorization', 'Bearer <SERVICE_ROLE_KEY>'))
//            La función rechaza cualquier otra llamada: con la anon key (pública)
//            cualquiera podía dispararla y gastar la cuota paga de PriceCharting.

import { createClient } from 'jsr:@supabase/supabase-js@2';

const BATCH = 250; // ediciones por invocación (límite de tiempo de la función)

// consola de PriceCharting según la región del serial
const CONSOLE_BY_REGION: Record<string, string> = {
  'NTSC-U': 'playstation-3',
  'PAL': 'pal-playstation-3',
  'NTSC-J': 'jp-playstation-3',
  // Asia y Corea no tienen catálogo propio en PriceCharting: se aproxima con JP
  'NTSC-A': 'jp-playstation-3',
  'NTSC-K': 'jp-playstation-3',
};

interface PcProduct {
  'product-name': string;
  'console-name': string;
  'loose-price'?: number; // centavos
  'cib-price'?: number;
  'new-price'?: number;
}

const cents = (v: number | undefined): number | null =>
  v === undefined || v === null ? null : Math.round(v) / 100;

Deno.serve(async (req) => {
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  if (req.headers.get('Authorization') !== `Bearer ${serviceKey}`) {
    return new Response('no autorizado', { status: 401 });
  }
  const supa = createClient(Deno.env.get('SUPABASE_URL')!, serviceKey);
  const token = Deno.env.get('PRICECHARTING_TOKEN');
  if (!token) {
    return new Response('Falta el secret PRICECHARTING_TOKEN', { status: 500 });
  }

  // ediciones con el precio más viejo (o sin precio) primero
  const { data: editions, error } = await supa.rpc('editions_stalest_prices', { lim: BATCH });
  if (error) return new Response('rpc: ' + error.message, { status: 500 });

  let updated = 0;
  let misses = 0;
  for (const ed of editions as { id: number; serial_code: string; region: string; title: string; full_title: string | null }[]) {
    const consoleName = CONSOLE_BY_REGION[ed.region] ?? 'playstation-3';
    const query = encodeURIComponent(ed.full_title ?? ed.title);
    try {
      const res = await fetch(
        `https://www.pricecharting.com/api/products?t=${token}&q=${query}`,
      );
      if (!res.ok) continue;
      const body = (await res.json()) as { products?: PcProduct[] };
      const match = body.products?.find((p) => p['console-name']?.toLowerCase().replace(/\s+/g, '-') === consoleName)
        ?? body.products?.[0];
      if (!match) {
        misses++;
        continue;
      }
      const { error: insErr } = await supa.from('edition_prices').insert({
        edition_id: ed.id,
        source: 'pricecharting',
        loose_price: cents(match['loose-price']),
        cib_price: cents(match['cib-price']),
        new_price: cents(match['new-price']),
        currency: 'USD',
      });
      if (!insErr) updated++;
    } catch {
      misses++;
    }
    // cortesía con la API
    await new Promise((r) => setTimeout(r, 150));
  }

  return new Response(JSON.stringify({ processed: editions.length, updated, misses }), {
    headers: { 'content-type': 'application/json' },
  });
});
