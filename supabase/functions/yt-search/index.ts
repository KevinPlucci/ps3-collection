// Edge Function: resuelve el primer video de YouTube para una búsqueda.
//
// El embed por búsqueda (listType=search) fue eliminado por YouTube (error
// 153), y la Data API exige key propia — acá se lee la página pública de
// resultados server-side y se extrae el primer videoId del ytInitialData.
// El cliente después embebe https://www.youtube-nocookie.com/embed/<id>.
//
// Deploy: vía Management API (scripts en scratchpad) o
//         supabase functions deploy yt-search

import { createClient } from 'jsr:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  // Solo usuarios de la app: la anon key es pública (viaja en el bundle) y sin
  // esto cualquiera podía usar el proyecto como proxy de búsquedas de YouTube.
  const supa = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const { data: { user } } = await supa.auth.getUser();
  if (!user) {
    return new Response(JSON.stringify({ error: 'sin sesión' }),
      { status: 401, headers: { ...CORS, 'Content-Type': 'application/json' } });
  }

  let q = '';
  try {
    q = String((await req.json()).q ?? '').trim();
  } catch {
    // body inválido: q queda vacío y se responde 400 abajo
  }
  if (!q || q.length > 200) {
    return new Response(JSON.stringify({ error: 'q requerido' }),
      { status: 400, headers: { ...CORS, 'Content-Type': 'application/json' } });
  }

  try {
    // sp=EgIQAQ== filtra "solo videos" (sin canales ni playlists)
    const res = await fetch(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&sp=EgIQAQ%253D%253D&hl=es`,
      { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'Accept-Language': 'es' } },
    );
    const html = await res.text();
    const m = html.match(/"videoId":"([\w-]{11})"/);
    return new Response(JSON.stringify({ videoId: m?.[1] ?? null }),
      { headers: { ...CORS, 'Content-Type': 'application/json' } });
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e) }),
      { status: 502, headers: { ...CORS, 'Content-Type': 'application/json' } });
  }
});
