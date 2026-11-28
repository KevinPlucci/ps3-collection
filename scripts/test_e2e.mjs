// Test end-to-end del backend con la misma librería que usa la app.
// Ejercita: registro/login, lectura del catálogo, RLS (negativo),
// colección, wishlist, barcode_links, checklist y psn_progress.
//
// Uso (PowerShell):
//   $env:E2E_EMAIL="prueba@..."; $env:E2E_PASSWORD="..."; node scripts/test_e2e.mjs
// Usar una cuenta de PRUEBA, nunca la personal: el test escribe y borra filas.
// Igual solo deshace lo que agrega (antes borraba la colección entera de la
// cuenta al terminar). Requiere que el usuario de prueba exista confirmado
// (o "Confirm email" desactivado en Supabase Auth).

import { createClient } from '@supabase/supabase-js';

const URL = 'https://obnvzyvtxmpyvflpyxic.supabase.co';
const KEY = 'sb_publishable_nooQEpgT_bf2kfDdz_0XEQ_BTgoxxYm'; // clave pública (va en la app)

// Antes la contraseña real estaba escrita acá y quedó en el historial de git:
// si no la cambiaste, cambiala.
const EMAIL = process.env.E2E_EMAIL;
const PASSWORD = process.env.E2E_PASSWORD;
if (!EMAIL || !PASSWORD) {
  console.error('Faltan E2E_EMAIL y E2E_PASSWORD (variables de entorno) de una cuenta de prueba.');
  process.exit(1);
}

let failures = 0;
const ok = (name) => console.log(`  [OK]   ${name}`);
const fail = (name, detail) => {
  failures++;
  console.log(`  [FAIL] ${name} -> ${detail}`);
};

async function main() {
  const supa = createClient(URL, KEY);

  // ---------- catálogo público ----------
  const EXPECTED_GAMES = 2142; // tras la tanda 4 de fusiones (todo el catálogo)
  {
    const { count, error } = await supa.from('games').select('*', { count: 'exact', head: true });
    if (error || count !== EXPECTED_GAMES) {
      fail(`catálogo games=${EXPECTED_GAMES}`, error?.message ?? `count=${count}`);
    } else ok(`catálogo games=${EXPECTED_GAMES} (lectura anónima)`);
  }

  // ---------- RLS negativo: anónimo no puede escribir ----------
  {
    const { error } = await supa.from('collection_items').insert({ edition_id: 1 });
    if (error) ok(`RLS bloquea escritura anónima (${error.code ?? 'error'})`);
    else fail('RLS escritura anónima', '¡la insert anónima FUE ACEPTADA!');
  }

  // ---------- registro / login ----------
  let session = null;
  {
    const { data, error } = await supa.auth.signUp({ email: EMAIL, password: PASSWORD });
    if (data?.session) {
      session = data.session;
      ok('signUp con sesión inmediata (autoconfirm)');
    } else if (error?.message.includes('already registered') || !error) {
      const { data: d2, error: e2 } = await supa.auth.signInWithPassword({ email: EMAIL, password: PASSWORD });
      if (e2) {
        fail('login', e2.message + ' — ¿está desactivado "Confirm email" en Auth?');
        report();
        return;
      }
      session = d2.session;
      ok('signIn con usuario existente');
    } else {
      fail('signUp', error.message);
      report();
      return;
    }
  }
  const uid = session.user.id;

  // ---------- colección: alta, lectura, baja ----------
  // lo que la cuenta ya tenía no se toca: al final se borra solo lo agregado acá
  const agregadas = [];
  const serials = ['BLUS30443', 'BLES00826'];
  const { data: eds, error: edErr } = await supa
    .from('editions').select('id, serial_code').in('serial_code', serials);
  if (edErr || eds.length !== 2) {
    fail('mapeo serial->edition_id', edErr?.message ?? `encontradas=${eds?.length}`);
  } else {
    ok('mapeo serial->edition_id');
    const { data: previas } = await supa.from('collection_items')
      .select('edition_id').eq('user_id', uid).in('edition_id', eds.map((e) => e.id));
    const yaEstaban = new Set((previas ?? []).map((p) => p.edition_id));
    const nuevas = eds.filter((e) => !yaEstaban.has(e.id));
    agregadas.push(...nuevas.map((e) => e.id));
    const rows = eds.map((e) => ({ user_id: uid, edition_id: e.id }));
    const { error: upErr } = await supa.from('collection_items')
      .upsert(rows, { onConflict: 'user_id,edition_id', ignoreDuplicates: true });
    if (upErr) fail('colección: upsert', upErr.message);
    else ok('colección: upsert de 2 ediciones');

    const { count } = await supa.from('collection_items')
      .select('*', { count: 'exact', head: true }).eq('user_id', uid);
    if (count >= 2) ok(`colección: lectura propia (${count} filas)`);
    else fail('colección: lectura propia', `count=${count}`);

    if (nuevas.length) {
      const { error: delErr } = await supa.from('collection_items')
        .delete().eq('user_id', uid).eq('edition_id', nuevas[0].id);
      if (delErr) fail('colección: delete', delErr.message);
      else ok('colección: delete');
    } else ok('colección: delete (omitido: la cuenta ya tenía ambas ediciones)');
  }

  // ---------- wishlist: alta, update, baja ----------
  {
    const { data: g } = await supa.from('games').select('id').limit(1).single();
    // si la cuenta ya lo tenía en la wishlist, se restaura tal cual al final
    const { data: previo } = await supa.from('wishlist_items')
      .select('*').eq('user_id', uid).eq('game_id', g.id).maybeSingle();
    const row = { user_id: uid, game_id: g.id, priority: 1, preferred_region: 'PAL', max_price: 25 };
    const { error: e1 } = await supa.from('wishlist_items').upsert(row, { onConflict: 'user_id,game_id' });
    if (e1) fail('wishlist: upsert', e1.message);
    else ok('wishlist: upsert (prioridad, región, precio)');

    const { error: e2 } = await supa.from('wishlist_items')
      .update({ priority: 5, max_price: null }).eq('user_id', uid).eq('game_id', g.id);
    if (e2) fail('wishlist: update', e2.message);
    else ok('wishlist: update');

    // la edición exacta: una de ese juego sí, una de otro juego no
    const { data: propia } = await supa.from('editions').select('id').eq('game_id', g.id).limit(1).single();
    const { data: ajena } = await supa.from('editions').select('id').neq('game_id', g.id).limit(1).single();
    const { error: e4 } = await supa.from('wishlist_items')
      .update({ edition_id: propia.id }).eq('user_id', uid).eq('game_id', g.id);
    if (e4) fail('wishlist: edición exacta', e4.message);
    else ok('wishlist: edición exacta del juego');
    const { error: e5 } = await supa.from('wishlist_items')
      .update({ edition_id: ajena.id }).eq('user_id', uid).eq('game_id', g.id);
    if (e5) ok('wishlist: la base rechaza una edición de otro juego');
    else fail('wishlist: edición de otro juego', '¡la base la aceptó!');

    const { error: e3 } = await supa.from('wishlist_items')
      .delete().eq('user_id', uid).eq('game_id', g.id);
    if (e3) fail('wishlist: delete', e3.message);
    else ok('wishlist: delete');
    if (previo) await supa.from('wishlist_items').upsert(previo, { onConflict: 'user_id,game_id' });
  }

  // ---------- barcode_links: alta, lectura, baja ----------
  {
    const { data: e } = await supa.from('editions').select('id').limit(1).single();
    const { error: e1 } = await supa.from('barcode_links')
      .upsert({ user_id: uid, ean: '0123456789012', edition_id: e.id, variante: 'Platinum' }, { onConflict: 'user_id,ean' });
    if (e1) fail('barcodes: upsert con reedición', e1.message);
    else ok('barcodes: upsert con reedición');

    // la cuenta puede tener sus propios códigos: se lee solo el de la prueba
    const { data: d2 } = await supa.from('barcode_links')
      .select('variante').eq('user_id', uid).eq('ean', '0123456789012').single();
    if (d2?.variante === 'Platinum') ok('barcodes: lectura propia (con la reedición)');
    else fail('barcodes: lectura propia', `variante=${d2?.variante}`);

    const { error: e2 } = await supa.from('barcode_links')
      .update({ variante: 'Inventada' }).eq('user_id', uid).eq('ean', '0123456789012');
    if (e2) ok('barcodes: la base rechaza una reedición desconocida');
    else fail('barcodes: reedición desconocida', '¡la base la aceptó!');

    const { error: e3 } = await supa.from('barcode_links')
      .delete().eq('user_id', uid).eq('ean', '0123456789012');
    if (e3) fail('barcodes: delete', e3.message);
    else ok('barcodes: delete');
  }

  // ---------- checklist_items: alta, toggle, lectura, baja ----------
  {
    const id = crypto.randomUUID();
    const row = { user_id: uid, id, game_key: 'test e2e checklist', kind: 'trophy',
                  title: 'Trofeo de prueba', category: 'bronce', done: false, position: 0 };
    const { error: e1 } = await supa.from('checklist_items').upsert(row, { onConflict: 'user_id,id' });
    if (e1) fail('checklist: upsert', e1.message);
    else ok('checklist: upsert');

    const { error: e2 } = await supa.from('checklist_items')
      .update({ done: true }).eq('user_id', uid).eq('id', id);
    if (e2) fail('checklist: toggle done', e2.message);
    else ok('checklist: toggle done');

    const { data: d3 } = await supa.from('checklist_items')
      .select('done').eq('user_id', uid).eq('id', id).single();
    if (d3?.done === true) ok('checklist: lectura propia');
    else fail('checklist: lectura propia', `done=${d3?.done}`);

    const { error: e4 } = await supa.from('checklist_items')
      .delete().eq('user_id', uid).eq('id', id);
    if (e4) fail('checklist: delete', e4.message);
    else ok('checklist: delete');
  }

  // ---------- psn_progress: alta, lectura, baja ----------
  {
    const row = { user_id: uid, game_key: 'test e2e psn', progress: 87,
                  earned: 26, total: 30, psn_title: 'Juego de prueba' };
    const { error: e1 } = await supa.from('psn_progress')
      .upsert(row, { onConflict: 'user_id,game_key' });
    if (e1) fail('psn_progress: upsert', e1.message);
    else ok('psn_progress: upsert');

    const { data: d2 } = await supa.from('psn_progress')
      .select('progress').eq('user_id', uid).eq('game_key', 'test e2e psn').single();
    if (d2?.progress === 87) ok('psn_progress: lectura propia');
    else fail('psn_progress: lectura propia', `progress=${d2?.progress}`);

    const { error: e3 } = await supa.from('psn_progress')
      .delete().eq('user_id', uid).eq('game_key', 'test e2e psn');
    if (e3) fail('psn_progress: delete', e3.message);
    else ok('psn_progress: delete');
  }

  // (game_playtime ya no se prueba: la app dejó de usar esa tabla)

  // ---------- limpieza: solo lo que agregó este test ----------
  if (agregadas.length) {
    await supa.from('collection_items').delete().eq('user_id', uid).in('edition_id', agregadas);
  }
  await supa.auth.signOut();
  report();
}

function report() {
  console.log(failures === 0
    ? '\nTODO OK — backend listo para la app.'
    : `\n${failures} verificaciones FALLARON.`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error('Error inesperado:', e);
  process.exit(1);
});
