// Pruebas de punta a punta de la API contra un Postgres real (global-setup.mjs)
// con el catálogo cargado. PSN y YouTube son falsos: no sale nada a la red.
import { INestApplication } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import request from 'supertest';
import { cargarConfig } from '../src/config';
import { crearApp } from '../src/main';
import { MailService } from '../src/mail/mail.service';

const DEMO = 'demo@ps3.test';
const NPSSO = 'a'.repeat(64);

/** PSN y YouTube de mentira, con lo mínimo que lee la API. */
async function fetchFalso(url: string, init?: RequestInit): Promise<Response> {
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  if (url.includes('/oauth/authorize')) {
    const cookie = String((init?.headers as Record<string, string>)?.Cookie ?? '');
    return cookie === `npsso=${NPSSO}`
      ? new Response(null, { status: 302, headers: { location: 'com.scee.psxandroid.scecompcall://redirect?code=abc' } })
      : new Response(null, { status: 302, headers: { location: 'https://my.account.sony.com/login' } });
  }
  if (url.includes('/oauth/token')) return json({ access_token: 'acceso-psn' });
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
  return json({}, 404);
}

describe('API Mi Colección PS3', () => {
  let app: INestApplication;
  let mails: MailService;
  let db: Client;
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    const config = cargarConfig({
      DATABASE_URL: process.env.TEST_DATABASE_URL,
      JWT_SECRET: 'secreto-de-prueba-con-mas-de-32-caracteres!!',
      FRONT_URL: 'https://front.test',
      DEMO_EMAIL: DEMO,
      LIMITES: 'false',
    });
    app = await crearApp(config, fetchFalso as never);
    await app.init();
    mails = app.get(MailService);
    db = new Client({ connectionString: process.env.TEST_DATABASE_URL });
    await db.connect();
  });

  afterAll(async () => {
    await db.end();
    await app.close();
  });

  /** Token del último link mandado a ese email. */
  function tokenDelMail(email: string, param: 'confirmar' | 'recuperar'): string {
    const mail = [...mails.enviados].reverse().find((m) => m.to === email);
    const token = mail && new URL(mail.link).searchParams.get(param);
    if (!token) throw new Error(`sin mail de ${param} para ${email}`);
    return token;
  }

  /** Cuenta nueva, confirmada y con sesión. */
  async function cuentaNueva(password = 'clave-segura-1') {
    const email = `u${randomUUID().slice(0, 8)}@ps3.test`;
    await api().post('/auth/registro').send({ email, password, firstName: 'Kevin' }).expect(201);
    const { body } = await api().post('/auth/confirmar').send({ token: tokenDelMail(email, 'confirmar') }).expect(200);
    return { email, password, token: body.accessToken as string, refresh: body.refreshToken as string, id: body.user.id as string };
  }

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  it('responde la salud con la base andando', async () => {
    await api().get('/salud').expect(200, { ok: true });
  });

  describe('registro, confirmación y login', () => {
    it('pide confirmar el email antes de entrar', async () => {
      const email = 'Nuevo@PS3.test';
      const r = await api().post('/auth/registro').send({ email, password: 'clave-segura-1', firstName: 'Ana' }).expect(201);
      expect(r.body).toEqual({ session: null, confirmar: true });

      const sinConfirmar = await api().post('/auth/login').send({ email, password: 'clave-segura-1' }).expect(403);
      expect(sinConfirmar.body.code).toBe('email_no_confirmado');

      // el email se guarda en minúsculas
      const token = tokenDelMail('nuevo@ps3.test', 'confirmar');
      const conf = await api().post('/auth/confirmar').send({ token }).expect(200);
      expect(conf.body.user).toMatchObject({ email: 'nuevo@ps3.test', firstName: 'Ana', tienePassword: true, esDemo: false });

      // el link es de un solo uso
      const otra = await api().post('/auth/confirmar').send({ token }).expect(400);
      expect(otra.body.code).toBe('link_invalido');

      await api().post('/auth/login').send({ email, password: 'clave-segura-1' }).expect(200);
    });

    it('no deja registrar dos veces el mismo email', async () => {
      const { email } = await cuentaNueva();
      const r = await api().post('/auth/registro').send({ email, password: 'otra-clave-2', firstName: 'X' }).expect(409);
      expect(r.body).toEqual({ code: 'email_registrado', message: 'Ese email ya tiene una cuenta.' });
    });

    it('rechaza contraseña incorrecta y email inexistente con el mismo mensaje', async () => {
      const { email } = await cuentaNueva();
      const mala = await api().post('/auth/login').send({ email, password: 'no-es-esta' }).expect(401);
      const nadie = await api().post('/auth/login').send({ email: 'nadie@ps3.test', password: 'no-es-esta' }).expect(401);
      expect(mala.body).toEqual(nadie.body);
      expect(mala.body.message).toBe('Email o contraseña incorrectos.');
    });

    it('valida los datos del registro', async () => {
      const corta = await api().post('/auth/registro').send({ email: 'x@ps3.test', password: 'corta', firstName: 'X' }).expect(400);
      expect(corta.body.message).toEqual(['La contraseña tiene que tener entre 8 y 72 caracteres.']);
      await api().post('/auth/registro').send({ email: 'no-es-email', password: 'clave-segura-1', firstName: 'X' }).expect(400);
      // campos de más (como user_id) se rechazan
      await api().post('/auth/registro')
        .send({ email: 'y@ps3.test', password: 'clave-segura-1', firstName: 'X', emailConfirmedAt: '2020-01-01' }).expect(400);
    });

    it('acepta las contraseñas que vienen de Supabase ($2a$, costo 10)', async () => {
      const hashGo = (await bcrypt.hash('clave-vieja', 10)).replace(/^\$2b\$/, '$2a$');
      await db.query(`insert into users (email, password_hash, email_confirmed_at) values ('migrado@ps3.test', $1, now())`, [hashGo]);
      await api().post('/auth/login').send({ email: 'migrado@ps3.test', password: 'clave-vieja' }).expect(200);
    });
  });

  describe('sesiones', () => {
    it('sin token, las rutas privadas responden 401', async () => {
      const r = await api().get('/coleccion').expect(401);
      expect(r.body.code).toBe('sin_sesion');
      await api().get('/coleccion').set(auth('basura')).expect(401);
    });

    it('rota el refresh token y no acepta el viejo', async () => {
      const u = await cuentaNueva();
      const r = await api().post('/auth/renovar').send({ refreshToken: u.refresh }).expect(200);
      expect(r.body.refreshToken).not.toBe(u.refresh);
      await api().get('/cuenta').set(auth(r.body.accessToken)).expect(200);
      await api().post('/auth/renovar').send({ refreshToken: u.refresh }).expect(401);
    });

    it('logout corta la renovación de esa sesión', async () => {
      const u = await cuentaNueva();
      await api().post('/auth/logout').set(auth(u.token)).expect(204);
      await api().post('/auth/renovar').send({ refreshToken: u.refresh }).expect(401);
    });
  });

  describe('recuperar contraseña', () => {
    it('cambia la contraseña desde el link y cierra las otras sesiones', async () => {
      const u = await cuentaNueva();
      await api().post('/auth/recuperar').send({ email: u.email }).expect(204);
      // un email que no existe responde igual
      await api().post('/auth/recuperar').send({ email: 'nadie@ps3.test' }).expect(204);

      const token = tokenDelMail(u.email, 'recuperar');
      await api().post('/auth/recuperar/nueva').send({ token, password: 'clave-nueva-9' }).expect(200);
      await api().post('/auth/recuperar/nueva').send({ token, password: 'clave-nueva-9' }).expect(400);
      await api().post('/auth/login').send({ email: u.email, password: u.password }).expect(401);
      await api().post('/auth/login').send({ email: u.email, password: 'clave-nueva-9' }).expect(200);
      await api().post('/auth/renovar').send({ refreshToken: u.refresh }).expect(401);
    });
  });

  describe('cuenta', () => {
    it('actualiza nombre y token de PSN, y valida el token', async () => {
      const u = await cuentaNueva();
      await api().patch('/cuenta').set(auth(u.token)).send({ psnNpsso: 'corto' }).expect(400);
      const r = await api().patch('/cuenta').set(auth(u.token))
        .send({ firstName: 'Kevin', lastName: 'P', psnNpsso: NPSSO }).expect(200);
      expect(r.body).toMatchObject({ firstName: 'Kevin', lastName: 'P', psnNpsso: NPSSO });
      const borrado = await api().patch('/cuenta').set(auth(u.token)).send({ psnNpsso: '' }).expect(200);
      expect(borrado.body.psnNpsso).toBeNull();
    });

    it('cambia la contraseña solo con la actual correcta', async () => {
      const u = await cuentaNueva();
      const mal = await api().post('/cuenta/password').set(auth(u.token)).send({ actual: 'otra', nueva: 'clave-nueva-1' }).expect(400);
      expect(mal.body.code).toBe('password_actual');
      await api().post('/cuenta/password').set(auth(u.token)).send({ actual: u.password, nueva: 'clave-nueva-1' }).expect(204);
      await api().post('/auth/login').send({ email: u.email, password: 'clave-nueva-1' }).expect(200);
    });

    it('borra la cuenta con todos sus datos', async () => {
      const u = await cuentaNueva();
      await api().patch('/coleccion').set(auth(u.token)).send({ upsert: ['BLUS30443'] }).expect(200);
      await api().post('/cuenta/borrar').set(auth(u.token)).send({ password: 'mal' }).expect(400);
      await api().post('/cuenta/borrar').set(auth(u.token)).send({ password: u.password }).expect(204);
      const { rows } = await db.query('select count(*)::int as n from collection_items where user_id = $1', [u.id]);
      expect(rows[0].n).toBe(0);
      await api().post('/auth/login').send({ email: u.email, password: u.password }).expect(401);
    });

    it('la cuenta demo no se modifica ni se borra', async () => {
      await db.query(`insert into users (email, password_hash, email_confirmed_at) values ($1, $2, now())`,
        [DEMO, await bcrypt.hash('demo-clave', 10)]);
      const { body } = await api().post('/auth/login').send({ email: DEMO, password: 'demo-clave' }).expect(200);
      expect(body.user.esDemo).toBe(true);
      await api().patch('/cuenta').set(auth(body.accessToken)).send({ firstName: 'Otro' }).expect(403);
      await api().post('/cuenta/password').set(auth(body.accessToken)).send({ actual: 'demo-clave', nueva: 'clave-nueva-1' }).expect(403);
      await api().post('/cuenta/borrar').set(auth(body.accessToken)).send({ password: 'demo-clave' }).expect(403);
    });
  });

  describe('datos por usuario', () => {
    it('colección: agrega, ignora lo que no está en el catálogo, saca y no se mezcla entre cuentas', async () => {
      const a = await cuentaNueva();
      const b = await cuentaNueva();
      const r = await api().patch('/coleccion').set(auth(a.token))
        .send({ upsert: ['BLUS30443', 'BCES00510', 'BLUS30443', 'NOEX99999'] }).expect(200);
      expect(r.body).toEqual({ ignorados: ['NOEX99999'] });
      expect((await api().get('/coleccion').set(auth(a.token)).expect(200)).body).toEqual(['BLUS30443', 'BCES00510']);
      expect((await api().get('/coleccion').set(auth(b.token)).expect(200)).body).toEqual([]);

      await api().patch('/coleccion').set(auth(a.token)).send({ remove: ['BLUS30443'] }).expect(200);
      expect((await api().get('/coleccion').set(auth(a.token))).body).toEqual(['BCES00510']);
    });

    it('wishlist: guarda la edición exacta solo si es de ese juego', async () => {
      const u = await cuentaNueva();
      const otra = await api().patch('/wishlist').set(auth(u.token))
        .send({ upsert: [{ gameKey: 'the last of us', priority: 1, editionSerial: 'BCES00510' }] }).expect(400);
      expect(otra.body.code).toBe('edicion_de_otro_juego');

      await api().patch('/wishlist').set(auth(u.token)).send({ upsert: [
        { gameKey: 'the last of us', priority: 1, preferredRegion: 'PAL', maxPrice: 25.5, editionSerial: 'BCES01584' },
        { gameKey: 'god of war iii', priority: 3 },
      ] }).expect(200);
      // actualizar no pisa la fecha de alta
      await api().patch('/wishlist').set(auth(u.token)).send({ upsert: [{ gameKey: 'god of war iii', priority: 5 }] }).expect(200);
      const { body } = await api().get('/wishlist').set(auth(u.token)).expect(200);
      expect(body).toHaveLength(2);
      expect(body.find((w: { gameKey: string }) => w.gameKey === 'the last of us'))
        .toMatchObject({ priority: 1, preferredRegion: 'PAL', maxPrice: 25.5, editionSerial: 'BCES01584' });
      expect(body.find((w: { gameKey: string }) => w.gameKey === 'god of war iii')).toMatchObject({ priority: 5, editionSerial: null });

      await api().patch('/wishlist').set(auth(u.token)).send({ upsert: [{ gameKey: 'x', priority: 9 }] }).expect(400);
      await api().patch('/wishlist').set(auth(u.token)).send({ remove: ['god of war iii'] }).expect(200);
      expect((await api().get('/wishlist').set(auth(u.token))).body).toHaveLength(1);
    });

    it('códigos de barras: vincula, cambia la reedición y valida', async () => {
      const u = await cuentaNueva();
      await api().patch('/codigos').set(auth(u.token)).send({ upsert: [
        { ean: '711719802321', serial: 'BCES00510', coverUrl: 'https://img.test/a.jpg', variante: 'Platinum' },
      ] }).expect(200);
      await api().patch('/codigos').set(auth(u.token)).send({ upsert: [
        { ean: '711719802321', serial: 'BCES00510', variante: 'Essentials' },
      ] }).expect(200);
      expect((await api().get('/codigos').set(auth(u.token))).body).toEqual([
        { ean: '711719802321', serial: 'BCES00510', coverUrl: null, variante: 'Essentials' },
      ]);
      await api().patch('/codigos').set(auth(u.token)).send({ upsert: [{ ean: '12ab', serial: 'BCES00510' }] }).expect(400);
      await api().patch('/codigos').set(auth(u.token)).send({ upsert: [{ ean: '711719802321', serial: 'BCES00510', coverUrl: 'http://inseguro' }] }).expect(400);
      await api().patch('/codigos').set(auth(u.token)).send({ upsert: [{ ean: '711719802321', serial: 'BCES00510', variante: 'Rara' }] }).expect(400);
      await api().patch('/codigos').set(auth(u.token)).send({ remove: ['711719802321'] }).expect(200);
      expect((await api().get('/codigos').set(auth(u.token))).body).toEqual([]);
    });

    it('checklist: alta, cambio y baja por id', async () => {
      const u = await cuentaNueva();
      const id = randomUUID();
      const item = { id, gameKey: 'demon s souls', kind: 'trophy', title: 'Platino', category: 'platinum', position: 0 };
      await api().patch('/checklist').set(auth(u.token)).send({ upsert: [item] }).expect(200);
      await api().patch('/checklist').set(auth(u.token)).send({ upsert: [{ ...item, done: true, hidden: true }] }).expect(200);
      expect((await api().get('/checklist').set(auth(u.token))).body).toEqual([
        { ...item, done: true, hidden: true, detail: null, iconUrl: null },
      ]);
      await api().patch('/checklist').set(auth(u.token)).send({ upsert: [{ ...item, kind: 'otro' }] }).expect(400);
      await api().patch('/checklist').set(auth(u.token)).send({ remove: [id] }).expect(200);
      expect((await api().get('/checklist').set(auth(u.token))).body).toEqual([]);
    });

    it('progreso de PSN: guarda y valida los conteos', async () => {
      const u = await cuentaNueva();
      await api().patch('/psn/progreso').set(auth(u.token)).send({ upsert: [
        { gameKey: 'demon s souls', progress: 40, earned: 13, total: 46, psnTitle: "Demon's Souls", lastTrophyAt: '2024-05-01T10:00:00Z' },
      ] }).expect(200);
      const { body } = await api().get('/psn/progreso').set(auth(u.token)).expect(200);
      expect(body).toEqual([{ gameKey: 'demon s souls', progress: 40, earned: 13, total: 46, psnTitle: "Demon's Souls", lastTrophyAt: '2024-05-01T10:00:00.000Z' }]);
      const mal = await api().patch('/psn/progreso').set(auth(u.token))
        .send({ upsert: [{ gameKey: 'x', progress: 10, earned: 5, total: 2 }] }).expect(400);
      expect(mal.body.code).toBe('trofeos_rango');
    });
  });

  describe('PSN y videos', () => {
    it('sin token de PSN avisa qué hacer', async () => {
      const u = await cuentaNueva();
      const { body } = await api().post('/psn/juegos').set(auth(u.token)).expect(200);
      expect(body.error).toBe('sin_token');
    });

    it('lista los juegos de PS3 de la cuenta', async () => {
      const u = await cuentaNueva();
      await api().patch('/cuenta').set(auth(u.token)).send({ psnNpsso: NPSSO }).expect(200);
      const { body } = await api().post('/psn/juegos').set(auth(u.token)).expect(200);
      expect(body.totalTitles).toBe(2);
      expect(body.games).toEqual([expect.objectContaining({ name: "Demon's Souls", npCommId: 'NPWR00001_00', earned: 13, total: 46 })]);
    });

    it('con un token vencido devuelve el mensaje de PSN', async () => {
      const u = await cuentaNueva();
      await api().patch('/cuenta').set(auth(u.token)).send({ psnNpsso: 'b'.repeat(64) }).expect(200);
      const { body } = await api().post('/psn/juegos').set(auth(u.token)).expect(200);
      expect(body).toMatchObject({ error: 'psn', message: expect.stringContaining('venció') });
    });

    it('busca el video y pide sesión', async () => {
      await api().get('/videos?q=demon').expect(401);
      const u = await cuentaNueva();
      expect((await api().get('/videos?q=demon').set(auth(u.token)).expect(200)).body).toEqual({ videoId: 'dQw4w9WgXcQ' });
      await api().get('/videos').set(auth(u.token)).expect(400);
    });
  });

  it('los precios son públicos', async () => {
    const { rows } = await db.query(`select id from editions where serial_code = 'BCES00510'`);
    await db.query(`insert into edition_prices (edition_id, loose_price, cib_price, new_price, fetched_at) values
      ($1, 10, 20, 30, now() - interval '2 days'), ($1, 11, 21, 31, now())`, [rows[0].id]);
    const { body } = await api().get('/catalogo/precios').expect(200);
    expect(body).toEqual([expect.objectContaining({ serial: 'BCES00510', loose: 11, cib: 21, nuevo: 31 })]);
  });
});
