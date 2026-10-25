// Edge Function: juegos de PS3 de la cuenta PSN del usuario con su % de
// trofeos (modo lista, para vincularlos con Míos) y la lista de trofeos de un
// juego con lo ganado (#24). Toda la lógica está en handler.ts y psn.ts;
// acá solo se conectan con Supabase y Deno.serve.
//
// Nota: PSN solo expone listas de trofeos de juegos que la cuenta jugó
// alguna vez (no hay búsqueda pública por título para PS3).
//
// Tests: cd supabase/functions && deno task test

import { createClient } from 'jsr:@supabase/supabase-js@2';
import { handler } from './handler.ts';

Deno.serve((req) => handler(req, {
  fetch,
  getUser: async (authorization) => {
    const supa = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: authorization } },
    });
    const { data: { user } } = await supa.auth.getUser();
    return user;
  },
}));
