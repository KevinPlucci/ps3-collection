// Datos de cada copia, horas, link público, códigos compartidos y foro.
import { auth, crearEntorno, cuentaNueva, DEMO, Entorno } from './entorno';

type Cuenta = Awaited<ReturnType<typeof cuentaNueva>>;

describe('comunidad', () => {
  let e: Entorno;
  const api = () => e.api();
  const tener = (c: Cuenta, ...upsert: string[]) => api().patch('/coleccion').set(auth(c.token)).send({ upsert }).expect(200);
  const demo = async () => {
    const c = await cuentaNueva(e);
    await e.db.query('delete from users where email = $1', [DEMO]);
    await e.db.query('update users set email = $1 where id = $2', [DEMO, c.id]);
    return c;
  };

  beforeAll(async () => { e = await crearEntorno(); });
  afterAll(() => e.cerrar());

  describe('detalles de la copia', () => {
    it('guarda estado, fecha y notas solo de lo que se tiene, sin tocar el precio', async () => {
      const a = await cuentaNueva(e);
      await tener(a, 'BLUS30443', 'BCES00510');
      await api().patch('/coleccion/precios').set(auth(a.token)).send({ upsert: [{ serial: 'BLUS30443', precio: 20 }] }).expect(200);
      const r = await api().patch('/coleccion/detalles').set(auth(a.token)).send({ upsert: [
        { serial: 'BLUS30443', condicion: 'sellado', compradaEl: '2024-02-29', notas: '  de la feria ' },
        { serial: 'BLUS30404', condicion: 'completo' },
      ] }).expect(200);
      expect(r.body).toEqual({ ignorados: ['BLUS30404'] });
      const ver = async () => (await api().get('/coleccion/detalles').set(auth(a.token)).expect(200)).body;
      expect(await ver()).toEqual([{ serial: 'BLUS30443', condicion: 'sellado', compradaEl: '2024-02-29', notas: 'de la feria' }]);
      await api().patch('/coleccion/detalles').set(auth(a.token)).send({ remove: ['BLUS30443'] }).expect(200);
      expect(await ver()).toEqual([]);
      expect((await api().get('/coleccion/precios').set(auth(a.token))).body).toEqual([{ serial: 'BLUS30443', precio: 20 }]);
    });

    it('valida estado, fecha y largo', async () => {
      const a = await cuentaNueva(e);
      await tener(a, 'BLUS30443');
      for (const malo of [{ condicion: 'roto' }, { compradaEl: '2023-02-30' }, { compradaEl: '2023-02-10T10:00:00Z' }, { notas: 'x'.repeat(501) }]) {
        await api().patch('/coleccion/detalles').set(auth(a.token))
          .send({ upsert: [{ serial: 'BLUS30443', condicion: 'completo', ...malo }] }).expect(400);
      }
    });
  });

  it('horas jugadas: alta, cambio y baja, cada cuenta las suyas', async () => {
    const a = await cuentaNueva(e);
    const b = await cuentaNueva(e);
    const subir = (cuerpo: object) => api().patch('/horas').set(auth(a.token)).send(cuerpo);
    await subir({ upsert: [{ gameKey: 'god of war iii', minutos: 60 }, { gameKey: 'god of war iii', minutos: 90 }] }).expect(200);
    await subir({ upsert: [{ gameKey: 'god of war iii', minutos: 600 }] }).expect(200);
    await subir({ upsert: [{ gameKey: 'god of war iii', minutos: 0 }] }).expect(400);
    expect((await api().get('/horas').set(auth(a.token))).body).toEqual([{ gameKey: 'god of war iii', minutos: 600 }]);
    expect((await api().get('/horas').set(auth(b.token))).body).toEqual([]);
    await subir({ remove: ['god of war iii'] }).expect(200);
    expect((await api().get('/horas').set(auth(a.token))).body).toEqual([]);
  });

  describe('link público', () => {
    it('muestra ediciones y estado, nada privado; se renueva y se apaga', async () => {
      const a = await cuentaNueva(e);
      await tener(a, 'BLUS30443');
      await api().patch('/coleccion/detalles').set(auth(a.token))
        .send({ upsert: [{ serial: 'BLUS30443', condicion: 'sellado', notas: 'secreto' }] }).expect(200);
      expect((await api().get('/compartir').set(auth(a.token))).body).toEqual({ token: null });
      const activar = async (cuerpo: object) => (await api().post('/compartir').set(auth(a.token)).send(cuerpo).expect(200)).body.token;
      const t1 = await activar({ activo: true });
      expect(await activar({ activo: true })).toBe(t1);
      const { body } = await api().get(`/publico/coleccion/${t1}`).expect(200);
      expect(body).toEqual({ nombre: 'Kevin', ediciones: [{ serial: 'BLUS30443', condicion: 'sellado' }] });
      const t2 = await activar({ activo: true, renovar: true });
      await api().get(`/publico/coleccion/${t1}`).expect(404);
      await api().get(`/publico/coleccion/${t2}`).expect(200);
      expect(await activar({ activo: false })).toBeNull();
      await api().get(`/publico/coleccion/${t2}`).expect(404);
    });

    it('la cuenta demo no comparte', async () => {
      const d = await demo();
      await api().post('/compartir').set(auth(d.token)).send({ activo: true }).expect(403);
    });
  });

  it('códigos compartidos: una cuenta sugiere, dos confirman y el desacuerdo quita la confianza', async () => {
    const ean = '7000000000011';
    const [a, b, c, d] = [await cuentaNueva(e), await cuentaNueva(e), await cuentaNueva(e), await demo()];
    const vincular = (x: Cuenta, serial: string) =>
      api().patch('/codigos').set(auth(x.token)).send({ upsert: [{ ean, serial, variante: 'Platinum' }] }).expect(200);
    const ver = async () => (await api().get(`/codigos/comunidad/${ean}`).set(auth(c.token)).expect(200)).body;
    expect((await api().get(`/codigos/comunidad/${ean}`).set(auth(c.token))).text).toBe('');
    await vincular(a, 'BCES00510');
    await vincular(d, 'BCES00510'); // la demo no cuenta
    expect(await ver()).toEqual({ serial: 'BCES00510', variante: 'Platinum', personas: 1, confiable: false });
    await vincular(b, 'BCES00510');
    expect(await ver()).toMatchObject({ personas: 2, confiable: true });
    const [f, g] = [await cuentaNueva(e), await cuentaNueva(e)];
    await vincular(f, 'BLUS30443');
    expect(await ver()).toMatchObject({ serial: 'BCES00510', confiable: true });
    await vincular(g, 'BLUS30443');
    expect(await ver()).toMatchObject({ confiable: false });
    await api().get('/codigos/comunidad/abc').set(auth(c.token)).expect(400);
  });

  describe('foro', () => {
    const juego = 'demon s souls';
    const resenar = (c: Cuenta, cuerpo: object = {}) =>
      api().post('/foro/resenas').set(auth(c.token)).send({ juego, puntaje: 9, texto: 'Un clásico', ...cuerpo });
    const ver = async (c: Cuenta, j = juego) => (await api().get('/foro').query({ juego: j }).set(auth(c.token)).expect(200)).body;

    it('una reseña por persona, con respuestas y promedio; sin exponer emails', async () => {
      const [a, b] = [await cuentaNueva(e), await cuentaNueva(e)];
      const { body: r } = await resenar(a).expect(201);
      expect((await resenar(a).expect(409)).body.code).toBe('ya_resenaste');
      await resenar(b, { puntaje: 6 }).expect(201);
      await api().post(`/foro/resenas/${r.id}/respuestas`).set(auth(b.token)).send({ texto: ' De acuerdo ' }).expect(201);
      const foro = await ver(b);
      expect(foro).toMatchObject({ cantidad: 2, promedio: 7.5, mia: { puntaje: 6 } });
      const deA = foro.resenas.find((x: { id: string }) => x.id === r.id);
      expect(deA).toMatchObject({ autor: 'Kevin', mia: false, respuestas: [{ texto: 'De acuerdo', mia: true, puntaje: null }] });
      expect(JSON.stringify(foro)).not.toContain('@');
    });

    it('cada uno edita y borra solo lo suyo', async () => {
      const [a, b] = [await cuentaNueva(e), await cuentaNueva(e)];
      const j = 'god of war iii';
      const { body: r } = await resenar(a, { juego: j }).expect(201);
      const url = `/foro/publicaciones/${r.id}`;
      await api().patch(url).set(auth(b.token)).send({ texto: 'pisado' }).expect(404);
      await api().post(`${url}/borrar`).set(auth(b.token)).expect(404);
      await api().patch(url).set(auth(a.token)).send({ texto: 'mejor', puntaje: 10 }).expect(204);
      expect((await ver(b, j)).resenas[0]).toMatchObject({ texto: 'mejor', puntaje: 10 });
      await api().post(`${url}/borrar`).set(auth(a.token)).expect(204);
      expect(await ver(b, j)).toMatchObject({ cantidad: 0, promedio: null, resenas: [] });
    });

    it('valida juego, puntaje y texto; la demo lee pero no escribe', async () => {
      const a = await cuentaNueva(e);
      await resenar(a, { juego: 'no existe' }).expect(404);
      for (const malo of [{ puntaje: 0 }, { puntaje: 11 }, { puntaje: 7.5 }, { texto: '   ' }, { texto: 'x'.repeat(4001) }]) {
        await resenar(a, malo).expect(400);
      }
      const d = await demo();
      await ver(d);
      expect((await resenar(d).expect(403)).body.code).toBe('cuenta_demo');
      await api().get('/foro').query({ juego }).expect(401);
    });
  });
});
