// Datos por usuario: colección, wishlist, códigos, checklist y progreso de PSN.
import { randomUUID } from 'node:crypto';
import { auth, crearEntorno, cuentaNueva, Entorno } from './entorno';

describe('datos por usuario', () => {
  let e: Entorno;
  const api = () => e.api();

  beforeAll(async () => {
    e = await crearEntorno();
  });
  afterAll(() => e.cerrar());

  it('colección: agrega, ignora lo que no está en el catálogo, saca y no se mezcla entre cuentas', async () => {
    const a = await cuentaNueva(e);
    const b = await cuentaNueva(e);
    const r = await api().patch('/coleccion').set(auth(a.token))
      .send({ upsert: ['BLUS30443', 'BCES00510', 'BLUS30443', 'NOEX99999'] }).expect(200);
    expect(r.body).toEqual({ ignorados: ['NOEX99999'] });
    expect((await api().get('/coleccion').set(auth(a.token)).expect(200)).body).toEqual(['BLUS30443', 'BCES00510']);
    expect((await api().get('/coleccion').set(auth(b.token)).expect(200)).body).toEqual([]);

    // b no puede sacar lo de a
    await api().patch('/coleccion').set(auth(b.token)).send({ remove: ['BLUS30443'] }).expect(200);
    expect((await api().get('/coleccion').set(auth(a.token))).body).toHaveLength(2);

    await api().patch('/coleccion').set(auth(a.token)).send({ remove: ['BLUS30443'] }).expect(200);
    expect((await api().get('/coleccion').set(auth(a.token))).body).toEqual(['BCES00510']);
  });

  it('colección: un respaldo con miles de seriales entra en una sola subida', async () => {
    const u = await cuentaNueva(e);
    const { rows } = await e.db.query<{ serial_code: string }>('select serial_code from editions order by id limit 3000');
    const serials = rows.map((r) => r.serial_code);
    await api().patch('/coleccion').set(auth(u.token)).send({ upsert: serials }).expect(200);
    expect((await api().get('/coleccion').set(auth(u.token))).body).toHaveLength(3000);
  });

  it('colección: no acepta campos de más ni formatos raros', async () => {
    const u = await cuentaNueva(e);
    await api().patch('/coleccion').set(auth(u.token)).send({ upsert: ['BLUS30443'], user_id: u.id }).expect(400);
    await api().patch('/coleccion').set(auth(u.token)).send({ upsert: ["x'; drop table users;--"] }).expect(400);
    await api().patch('/coleccion').set(auth(u.token)).send({ upsert: 'BLUS30443' }).expect(400);
  });

  it('precios pagados: solo en ediciones que se tienen, sin agregar nada a la colección', async () => {
    const a = await cuentaNueva(e);
    const b = await cuentaNueva(e);
    await api().patch('/coleccion').set(auth(a.token)).send({ upsert: ['BLUS30443', 'BCES00510'] }).expect(200);

    // BLUS30404 no la tiene (todavía) y NOEX99999 no existe: las dos vuelven ignoradas
    const r = await api().patch('/coleccion/precios').set(auth(a.token)).send({
      upsert: [{ serial: 'BLUS30443', precio: 25.5 }, { serial: 'BLUS30404', precio: 10 }, { serial: 'NOEX99999', precio: 1 }],
    }).expect(200);
    expect(r.body.ignorados.sort()).toEqual(['BLUS30404', 'NOEX99999']);
    expect((await api().get('/coleccion/precios').set(auth(a.token)).expect(200)).body)
      .toEqual([{ serial: 'BLUS30443', precio: 25.5 }]);
    expect((await api().get('/coleccion').set(auth(a.token))).body).toEqual(['BLUS30443', 'BCES00510']);

    // b no ve ni toca los precios de a
    expect((await api().get('/coleccion/precios').set(auth(b.token))).body).toEqual([]);
    const rb = await api().patch('/coleccion/precios').set(auth(b.token))
      .send({ upsert: [{ serial: 'BLUS30443', precio: 1 }] }).expect(200);
    expect(rb.body).toEqual({ ignorados: ['BLUS30443'] });
    await api().patch('/coleccion/precios').set(auth(b.token)).send({ remove: ['BLUS30443'] }).expect(200);
    expect((await api().get('/coleccion/precios').set(auth(a.token))).body).toHaveLength(1);

    // cambiar, sacar el precio (la edición sigue) y sacar la edición (se va con su precio)
    await api().patch('/coleccion/precios').set(auth(a.token)).send({ upsert: [{ serial: 'BLUS30443', precio: 30 }, { serial: 'BCES00510', precio: 12 }] }).expect(200);
    await api().patch('/coleccion/precios').set(auth(a.token)).send({ remove: ['BCES00510'] }).expect(200);
    expect((await api().get('/coleccion/precios').set(auth(a.token))).body).toEqual([{ serial: 'BLUS30443', precio: 30 }]);
    expect((await api().get('/coleccion').set(auth(a.token))).body).toHaveLength(2);
    await api().patch('/coleccion').set(auth(a.token)).send({ remove: ['BLUS30443'] }).expect(200);
    await api().patch('/coleccion').set(auth(a.token)).send({ upsert: ['BLUS30443'] }).expect(200);
    expect((await api().get('/coleccion/precios').set(auth(a.token))).body).toEqual([]);
  });

  it('precios pagados: valida el monto y la forma', async () => {
    const u = await cuentaNueva(e);
    await api().patch('/coleccion').set(auth(u.token)).send({ upsert: ['BLUS30443'] }).expect(200);
    for (const precio of [0, -5, 100000, 1.234, '10', null]) {
      await api().patch('/coleccion/precios').set(auth(u.token)).send({ upsert: [{ serial: 'BLUS30443', precio }] }).expect(400);
    }
    await api().patch('/coleccion/precios').set(auth(u.token)).send({ upsert: [{ serial: 'BLUS30443', precio: 5, userId: u.id }] }).expect(400);
    await api().patch('/coleccion/precios').set(auth(u.token)).send({ upsert: [{ serial: "x'; drop", precio: 5 }] }).expect(400);
    await api().patch('/coleccion/precios').send({ upsert: [{ serial: 'BLUS30443', precio: 5 }] }).expect(401);
    await api().patch('/coleccion/precios').set(auth(u.token)).send({ upsert: [{ serial: 'BLUS30443', precio: 99999 }] }).expect(200);
  });

  it('wishlist: guarda la edición exacta solo si es de ese juego', async () => {
    const u = await cuentaNueva(e);
    const otra = await api().patch('/wishlist').set(auth(u.token))
      .send({ upsert: [{ gameKey: 'the last of us', priority: 1, editionSerial: 'BCES00510' }] }).expect(400);
    expect(otra.body.code).toBe('edicion_de_otro_juego');

    await api().patch('/wishlist').set(auth(u.token)).send({ upsert: [
      { gameKey: 'the last of us', priority: 1, preferredRegion: 'PAL', maxPrice: 25.5, editionSerial: 'BCES01584' },
      { gameKey: 'god of war iii', priority: 3 },
    ] }).expect(200);
    const { rows: [alta] } = await e.db.query(`select created_at from wishlist_items w join games g on g.id = w.game_id
      where w.user_id = $1 and g.norm_key = 'god of war iii'`, [u.id]);
    // actualizar no pisa la fecha de alta
    await api().patch('/wishlist').set(auth(u.token)).send({ upsert: [{ gameKey: 'god of war iii', priority: 5 }] }).expect(200);
    const { body } = await api().get('/wishlist').set(auth(u.token)).expect(200);
    expect(body).toHaveLength(2);
    expect(body.find((w: { gameKey: string }) => w.gameKey === 'the last of us'))
      .toMatchObject({ priority: 1, preferredRegion: 'PAL', maxPrice: 25.5, editionSerial: 'BCES01584' });
    const gow = body.find((w: { gameKey: string }) => w.gameKey === 'god of war iii');
    expect(gow).toMatchObject({ priority: 5, editionSerial: null });
    expect(new Date(gow.createdAt).getTime()).toBe(new Date(alta.created_at).getTime());

    await api().patch('/wishlist').set(auth(u.token)).send({ upsert: [{ gameKey: 'x', priority: 9 }] }).expect(400);
    await api().patch('/wishlist').set(auth(u.token)).send({ upsert: [{ gameKey: 'x', priority: 1, maxPrice: 0 }] }).expect(400);
    await api().patch('/wishlist').set(auth(u.token)).send({ remove: ['god of war iii'] }).expect(200);
    expect((await api().get('/wishlist').set(auth(u.token))).body).toHaveLength(1);
  });

  it('códigos de barras: vincula, cambia la reedición y valida', async () => {
    const u = await cuentaNueva(e);
    await api().patch('/codigos').set(auth(u.token)).send({ upsert: [
      { ean: '711719802321', serial: 'BCES00510', coverUrl: 'https://img.test/a.jpg', variante: 'Platinum' },
    ] }).expect(200);
    await api().patch('/codigos').set(auth(u.token)).send({ upsert: [
      { ean: '711719802321', serial: 'BCES00510', variante: 'Essentials' },
    ] }).expect(200);
    expect((await api().get('/codigos').set(auth(u.token))).body).toEqual([
      { ean: '711719802321', serial: 'BCES00510', coverUrl: null, variante: 'Essentials' },
    ]);
    const malos = [
      { ean: '12ab', serial: 'BCES00510' },
      { ean: '711719802321', serial: 'BCES00510', coverUrl: 'http://inseguro' },
      { ean: '711719802321', serial: 'BCES00510', coverUrl: 'https://x.test/"><script>' },
      { ean: '711719802321', serial: 'BCES00510', variante: 'Rara' },
    ];
    for (const malo of malos) await api().patch('/codigos').set(auth(u.token)).send({ upsert: [malo] }).expect(400);
    await api().patch('/codigos').set(auth(u.token)).send({ remove: ['711719802321'] }).expect(200);
    expect((await api().get('/codigos').set(auth(u.token))).body).toEqual([]);
  });

  it('checklist: alta, cambio y baja por id', async () => {
    const u = await cuentaNueva(e);
    const id = randomUUID();
    const item = { id, gameKey: 'demon s souls', kind: 'trophy', title: 'Platino', category: 'platinum', position: 0 };
    await api().patch('/checklist').set(auth(u.token)).send({ upsert: [item] }).expect(200);
    await api().patch('/checklist').set(auth(u.token)).send({ upsert: [{ ...item, done: true, hidden: true }] }).expect(200);
    expect((await api().get('/checklist').set(auth(u.token))).body).toEqual([
      { ...item, done: true, hidden: true, detail: null, iconUrl: null },
    ]);
    await api().patch('/checklist').set(auth(u.token)).send({ upsert: [{ ...item, kind: 'otro' }] }).expect(400);
    await api().patch('/checklist').set(auth(u.token)).send({ upsert: [{ ...item, title: '' }] }).expect(400);
    await api().patch('/checklist').set(auth(u.token)).send({ remove: [id] }).expect(200);
    expect((await api().get('/checklist').set(auth(u.token))).body).toEqual([]);
  });

  it('progreso de PSN: guarda y valida los conteos', async () => {
    const u = await cuentaNueva(e);
    await api().patch('/psn/progreso').set(auth(u.token)).send({ upsert: [
      { gameKey: 'demon s souls', progress: 40, earned: 13, total: 46, psnTitle: "Demon's Souls", lastTrophyAt: '2024-05-01T10:00:00Z' },
    ] }).expect(200);
    const { body } = await api().get('/psn/progreso').set(auth(u.token)).expect(200);
    expect(body).toEqual([{ gameKey: 'demon s souls', progress: 40, earned: 13, total: 46, psnTitle: "Demon's Souls", lastTrophyAt: '2024-05-01T10:00:00.000Z' }]);
    const mal = await api().patch('/psn/progreso').set(auth(u.token))
      .send({ upsert: [{ gameKey: 'x', progress: 10, earned: 5, total: 2 }] }).expect(400);
    expect(mal.body.code).toBe('trofeos_rango');
    await api().patch('/psn/progreso').set(auth(u.token)).send({ upsert: [{ gameKey: 'x', progress: 101 }] }).expect(400);
    await api().patch('/psn/progreso').set(auth(u.token)).send({ remove: ['demon s souls'] }).expect(200);
    expect((await api().get('/psn/progreso').set(auth(u.token))).body).toEqual([]);
  });
});
