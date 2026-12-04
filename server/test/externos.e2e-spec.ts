// Lo que habla con servicios de afuera: PSN, YouTube, PriceCharting y los mails.
import { EnvioBrevo } from '../src/mail/envio';
import { auth, crearEntorno, CRON_SECRET, cuentaNueva, Entorno } from './entorno';
import { ENVIOS_BREVO, fetchFalso, NPSSO } from './externos-falsos';

describe('servicios externos', () => {
  let e: Entorno;
  const api = () => e.api();

  beforeAll(async () => {
    e = await crearEntorno();
  });
  afterAll(() => e.cerrar());

  it('salud y ping responden sin sesión', async () => {
    await api().get('/salud').expect(200, { ok: true });
    await api().get('/ping').expect(200, { ok: true });
  });

  describe('PSN', () => {
    it('sin token de PSN avisa qué hacer', async () => {
      const u = await cuentaNueva(e);
      const { body } = await api().post('/psn/juegos').set(auth(u.token)).expect(200);
      expect(body.error).toBe('sin_token');
    });

    it('lista los juegos de PS3 de la cuenta (no los de PS4)', async () => {
      const u = await cuentaNueva(e);
      await api().patch('/cuenta').set(auth(u.token)).send({ psnNpsso: NPSSO }).expect(200);
      const { body } = await api().post('/psn/juegos').set(auth(u.token)).expect(200);
      expect(body.totalTitles).toBe(2);
      expect(body.games).toEqual([expect.objectContaining({ name: "Demon's Souls", npCommId: 'NPWR00001_00', earned: 13, total: 46 })]);
    });

    it('con un token vencido devuelve el mensaje de PSN', async () => {
      const u = await cuentaNueva(e);
      await api().patch('/cuenta').set(auth(u.token)).send({ psnNpsso: 'b'.repeat(64) }).expect(200);
      const { body } = await api().post('/psn/juegos').set(auth(u.token)).expect(200);
      expect(body).toMatchObject({ error: 'psn', message: expect.stringContaining('venció') });
    });
  });

  it('videos: busca el primero y pide sesión', async () => {
    await api().get('/videos?q=demon').expect(401);
    const u = await cuentaNueva(e);
    expect((await api().get('/videos?q=demon').set(auth(u.token)).expect(200)).body).toEqual({ videoId: 'dQw4w9WgXcQ' });
    await api().get('/videos').set(auth(u.token)).expect(400);
  });

  describe('precios', () => {
    it('actualizar pide la clave del cron', async () => {
      await api().post('/catalogo/precios/actualizar').expect(401);
      await api().post('/catalogo/precios/actualizar').set(auth('c'.repeat(39) + 'x')).expect(401);
      const u = await cuentaNueva(e);
      await api().post('/catalogo/precios/actualizar').set(auth(u.token)).expect(401);
    });

    it('toma primero las ediciones sin precio, elige la consola de la región y los publica', async () => {
      const r = await api().post('/catalogo/precios/actualizar?lote=3').set(auth(CRON_SECRET)).expect(200);
      expect(r.body).toEqual({ procesadas: 3, actualizadas: 3, sinDatos: 0 });
      const { rows } = await e.db.query(`select e.serial_code, e.region, p.loose_price from edition_prices p
        join editions e on e.id = p.edition_id order by e.id limit 3`);
      for (const f of rows) expect(Number(f.loose_price)).toBe(f.region === 'PAL' ? 15.5 : 10);

      // la siguiente corrida sigue con otras
      await api().post('/catalogo/precios/actualizar?lote=3').set(auth(CRON_SECRET)).expect(200);
      const { rows: [n] } = await e.db.query('select count(distinct edition_id)::int as n from edition_prices');
      expect(n.n).toBe(6);

      const { body } = await api().get('/catalogo/precios').expect(200);
      expect(body).toHaveLength(6);
      expect(body[0]).toEqual(expect.objectContaining({ serial: rows[0].serial_code }));
    });

    it('los precios públicos muestran el último de cada edición', async () => {
      const { rows } = await e.db.query(`select id from editions where serial_code = 'BCES00510'`);
      await e.db.query(`insert into edition_prices (edition_id, loose_price, cib_price, new_price, fetched_at) values
        ($1, 10, 20, 30, now() - interval '2 days'), ($1, 11, 21, 31, now() - interval '1 day')`, [rows[0].id]);
      const { body } = await api().get('/catalogo/precios').expect(200);
      expect(body.find((p: { serial: string }) => p.serial === 'BCES00510')).toEqual(expect.objectContaining({ loose: 11, cib: 21, nuevo: 31 }));
    });
  });

  it('Brevo recibe el remitente, el destinatario y el HTML', async () => {
    await new EnvioBrevo('clave', 'Mi Colección PS3 <yo@gmail.com>', fetchFalso)
      .enviar({ to: 'a@b.test', subject: 'Hola', html: '<p>hola</p>', link: 'https://x' });
    expect(ENVIOS_BREVO.at(-1)).toEqual({
      sender: { name: 'Mi Colección PS3', email: 'yo@gmail.com' },
      to: [{ email: 'a@b.test' }], subject: 'Hola', htmlContent: '<p>hola</p>',
    });
  });
});
