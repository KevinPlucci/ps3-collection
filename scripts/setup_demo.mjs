// Crea (o reutiliza) la cuenta demo y le siembra una pequeña colección de
// ejemplo. Requiere que el email de confirmación se haya clickeado antes de
// poder loguear — este script te avisa en qué paso está.
//
// Uso:  node scripts/setup_demo.mjs

import { createClient } from '@supabase/supabase-js';

const URL = 'https://obnvzyvtxmpyvflpyxic.supabase.co';
const KEY = 'sb_publishable_nooQEpgT_bf2kfDdz_0XEQ_BTgoxxYm';
const DEMO_EMAIL = 'kmplucci9911+demo@gmail.com';
const DEMO_PASSWORD = 'PS3demo!2026';

async function main() {
  const supa = createClient(URL, KEY);

  // 1) intentar iniciar sesión directamente (ya existe y está confirmada)
  const { data: signInData, error: signInErr } = await supa.auth.signInWithPassword({
    email: DEMO_EMAIL, password: DEMO_PASSWORD,
  });

  if (signInErr?.message.toLowerCase().includes('email not confirmed')) {
    console.log('La cuenta demo existe pero falta confirmar el email.');
    console.log('Revisá la bandeja de kmplucci9911@gmail.com (llega igual, es un alias +demo)');
    console.log('y hacé clic en el link de confirmación. Después volvé a correr este script.');
    process.exit(1);
  }

  let session = signInData?.session;

  if (!session) {
    console.log('La cuenta demo no existe todavía: registrando...');
    const { data: signUpData, error: signUpErr } = await supa.auth.signUp({
      email: DEMO_EMAIL,
      password: DEMO_PASSWORD,
      options: { data: { first_name: 'Cuenta', last_name: 'Demo' } },
    });
    if (signUpErr) {
      console.error('Error al registrar la cuenta demo:', signUpErr.message);
      process.exit(1);
    }
    if (!signUpData.session) {
      console.log('Cuenta demo creada. Se mandó un email de confirmación a kmplucci9911@gmail.com');
      console.log('(alias +demo, llega a la misma bandeja). Confirmalo y volvé a correr este script.');
      process.exit(0);
    }
    session = signUpData.session;
  }

  console.log('Sesión demo OK, uid =', session.user.id);

  // 2) sembrar colección de ejemplo si está vacía (juegos conocidos y variados)
  const { count } = await supa.from('collection_items')
    .select('*', { count: 'exact', head: true }).eq('user_id', session.user.id);
  if (count > 0) {
    console.log(`La cuenta demo ya tiene ${count} ediciones cargadas — no se vuelve a sembrar.`);
    await supa.auth.signOut();
    return;
  }

  const SAMPLE_SERIALS = [
    'BLUS30443', 'BLES00826', 'BLUS30198', 'BLES00406', 'BLUS30490',
    'BLES00875', 'BLJM60180', 'BCAS20106', 'BLUS30096', 'BLES00826',
  ];
  const { data: eds } = await supa.from('editions')
    .select('id, serial_code, game_id').in('serial_code', SAMPLE_SERIALS);

  if (eds?.length) {
    await supa.from('collection_items').upsert(
      eds.map((e) => ({ user_id: session.user.id, edition_id: e.id })),
      { onConflict: 'user_id,edition_id', ignoreDuplicates: true },
    );
    console.log(`Sembradas ${eds.length} ediciones de ejemplo en la colección demo.`);

    // un par de deseos en la wishlist también
    const gameIds = [...new Set(eds.map((e) => e.game_id))].slice(0, 3);
    await supa.from('wishlist_items').upsert(
      gameIds.map((game_id, i) => ({ user_id: session.user.id, game_id, priority: i === 0 ? 1 : 3 })),
      { onConflict: 'user_id,game_id', ignoreDuplicates: true },
    );
    console.log(`Sembrados ${gameIds.length} deseos de ejemplo en la wishlist demo.`);
  }

  await supa.auth.signOut();
  console.log('Listo — cuenta demo lista para usar.');
}

main().catch((e) => {
  console.error('Error inesperado:', e);
  process.exit(1);
});
