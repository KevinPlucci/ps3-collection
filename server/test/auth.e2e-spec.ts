// Cuentas: registro, confirmación, login, sesiones, recuperación, Google y Ajustes → Cuenta.
import bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'node:crypto';
import { auth, crearEntorno, cuentaNueva, DEMO, Entorno, tokenDelMail } from './entorno';
import { NPSSO, PERFILES_GOOGLE } from './externos-falsos';

describe('cuentas', () => {
  let e: Entorno;
  const api = () => e.api();

  beforeAll(async () => {
    e = await crearEntorno();
  });
  afterAll(() => e.cerrar());

  describe('registro, confirmación y login', () => {
    it('pide confirmar el email antes de entrar', async () => {
      const email = 'Nuevo@PS3.test';
      const r = await api().post('/auth/registro').send({ email, password: 'clave-segura-1', firstName: 'Ana' }).expect(201);
      expect(r.body).toEqual({ session: null, confirmar: true });

      const sinConfirmar = await api().post('/auth/login').send({ email, password: 'clave-segura-1' }).expect(403);
      expect(sinConfirmar.body.code).toBe('email_no_confirmado');

      // el email se guarda en minúsculas
      const token = tokenDelMail(e, 'nuevo@ps3.test', 'confirmar');
      const conf = await api().post('/auth/confirmar').send({ token }).expect(200);
      expect(conf.body.user).toMatchObject({ email: 'nuevo@ps3.test', firstName: 'Ana', tienePassword: true, esDemo: false });

      // el link es de un solo uso
      const otra = await api().post('/auth/confirmar').send({ token }).expect(400);
      expect(otra.body.code).toBe('link_invalido');

      await api().post('/auth/login').send({ email, password: 'clave-segura-1' }).expect(200);
    });

    it('registrarse de nuevo sin confirmar reenvía el mail', async () => {
      const email = 'olvidadizo@ps3.test';
      await api().post('/auth/registro').send({ email, password: 'clave-segura-1', firstName: 'O' }).expect(201);
      const antes = e.mails.enviados.length;
      await api().post('/auth/registro').send({ email, password: 'clave-segura-1', firstName: 'O' }).expect(201);
      expect(e.mails.enviados.length).toBe(antes + 1);
      await api().post('/auth/reenviar-confirmacion').send({ email }).expect(204);
      expect(e.mails.enviados.length).toBe(antes + 2);
    });

    it('no deja registrar dos veces el mismo email', async () => {
      const { email } = await cuentaNueva(e);
      const r = await api().post('/auth/registro').send({ email, password: 'otra-clave-2', firstName: 'X' }).expect(409);
      expect(r.body).toEqual({ code: 'email_registrado', message: 'Ese email ya tiene una cuenta.' });
    });

    it('rechaza contraseña incorrecta y email inexistente con el mismo mensaje', async () => {
      const { email } = await cuentaNueva(e);
      const mala = await api().post('/auth/login').send({ email, password: 'no-es-esta' }).expect(401);
      const nadie = await api().post('/auth/login').send({ email: 'nadie@ps3.test', password: 'no-es-esta' }).expect(401);
      expect(mala.body).toEqual(nadie.body);
      expect(mala.body.message).toBe('Email o contraseña incorrectos.');
    });

    it('valida los datos del registro', async () => {
      const corta = await api().post('/auth/registro').send({ email: 'x@ps3.test', password: 'corta', firstName: 'X' }).expect(400);
      expect(corta.body.message).toEqual(['La contraseña tiene que tener entre 8 y 72 caracteres.']);
      await api().post('/auth/registro').send({ email: 'no-es-email', password: 'clave-segura-1', firstName: 'X' }).expect(400);
      // campos de más se rechazan: nadie se confirma el email solo
      await api().post('/auth/registro')
        .send({ email: 'y@ps3.test', password: 'clave-segura-1', firstName: 'X', emailConfirmedAt: '2020-01-01' }).expect(400);
    });

    it('acepta las contraseñas que vienen de Supabase ($2a$, costo 10)', async () => {
      const hashGo = (await bcrypt.hash('clave-vieja', 10)).replace(/^\$2b\$/, '$2a$');
      await e.db.query(`insert into users (email, password_hash, email_confirmed_at) values ('migrado@ps3.test', $1, now())`, [hashGo]);
      await api().post('/auth/login').send({ email: 'migrado@ps3.test', password: 'clave-vieja' }).expect(200);
    });
  });

  describe('sesiones', () => {
    it('sin token, las rutas privadas responden 401', async () => {
      const r = await api().get('/coleccion').expect(401);
      expect(r.body.code).toBe('sin_sesion');
      await api().get('/coleccion').set(auth('basura')).expect(401);
    });

    it('rota el refresh token', async () => {
      const u = await cuentaNueva(e);
      const r = await api().post('/auth/renovar').send({ refreshToken: u.refresh }).expect(200);
      expect(r.body.refreshToken).not.toBe(u.refresh);
      await api().get('/cuenta').set(auth(r.body.accessToken)).expect(200);
    });

    it('si la respuesta de la renovación se perdió, el refresh viejo sirve un minuto más', async () => {
      const u = await cuentaNueva(e);
      await api().post('/auth/renovar').send({ refreshToken: u.refresh }).expect(200);
      // la página se recargó antes de recibir el nuevo: vuelve con el viejo
      const otra = await api().post('/auth/renovar').send({ refreshToken: u.refresh }).expect(200);
      await api().get('/cuenta').set(auth(otra.body.accessToken)).expect(200);
      await e.db.query(`update refresh_tokens set revoked_at = now() - interval '2 minutes' where user_id = $1 and revoked_at is not null`, [u.id]);
      await api().post('/auth/renovar').send({ refreshToken: u.refresh }).expect(401);
    });

    it('si un refresh viejo reaparece después del margen, cierra todas las sesiones', async () => {
      const u = await cuentaNueva(e);
      const nueva = await api().post('/auth/renovar').send({ refreshToken: u.refresh }).expect(200);
      await e.db.query(`update refresh_tokens set revoked_at = now() - interval '5 minutes' where user_id = $1 and revoked_at is not null`, [u.id]);
      await api().post('/auth/renovar').send({ refreshToken: u.refresh }).expect(401);
      await api().post('/auth/renovar').send({ refreshToken: nueva.body.refreshToken }).expect(401);
    });

    it('dos renovaciones a la vez con el mismo refresh: las dos siguen con sesión', async () => {
      const u = await cuentaNueva(e);
      const [a, b] = await Promise.all([1, 2].map(() => api().post('/auth/renovar').send({ refreshToken: u.refresh })));
      expect([a.status, b.status]).toEqual([200, 200]);
    });

    it('logout corta la renovación de esa sesión en el momento (sin margen)', async () => {
      const u = await cuentaNueva(e);
      await api().post('/auth/logout').set(auth(u.token)).expect(204);
      await api().post('/auth/renovar').send({ refreshToken: u.refresh }).expect(401);
    });

    it('logout de una sesión recién renovada también corta el refresh anterior', async () => {
      const u = await cuentaNueva(e);
      const r = await api().post('/auth/renovar').send({ refreshToken: u.refresh }).expect(200);
      await api().post('/auth/logout').set(auth(r.body.accessToken)).expect(204);
      await api().post('/auth/renovar').send({ refreshToken: r.body.refreshToken }).expect(401);
      await api().post('/auth/renovar').send({ refreshToken: u.refresh }).expect(401);
    });
  });

  describe('recuperar contraseña', () => {
    it('cambia la contraseña desde el link y cierra las otras sesiones', async () => {
      const u = await cuentaNueva(e);
      await api().post('/auth/recuperar').send({ email: u.email }).expect(204);
      // un email que no existe responde igual
      await api().post('/auth/recuperar').send({ email: 'nadie@ps3.test' }).expect(204);

      const token = tokenDelMail(e, u.email, 'recuperar');
      await api().post('/auth/recuperar/nueva').send({ token, password: 'clave-nueva-9' }).expect(200);
      await api().post('/auth/recuperar/nueva').send({ token, password: 'clave-nueva-9' }).expect(400);
      await api().post('/auth/login').send({ email: u.email, password: u.password }).expect(401);
      await api().post('/auth/login').send({ email: u.email, password: 'clave-nueva-9' }).expect(200);
      await api().post('/auth/renovar').send({ refreshToken: u.refresh }).expect(401);
    });
  });

  describe('Google', () => {
    /** Recorre el flujo entero como lo haría el navegador; devuelve a dónde vuelve. */
    async function entrarConGoogle(code: string, vuelta?: string, reto?: string): Promise<URL> {
      const ida = await api().get('/auth/google').query({ ...(vuelta && { vuelta }), ...(reto && { reto }) }).expect(302);
      const aGoogle = new URL(ida.headers.location);
      expect(aGoogle.origin).toBe('https://accounts.google.com');
      expect(aGoogle.searchParams.get('redirect_uri')).toBe('https://api.test/auth/google/vuelta');
      const cookie = ([] as string[]).concat(ida.headers['set-cookie'] ?? []).find((c) => c.startsWith('g_nonce='))!;
      const vueltaGoogle = await api().get('/auth/google/vuelta')
        .query({ code, state: aGoogle.searchParams.get('state') })
        .set('Cookie', cookie.split(';')[0]).expect(302);
      return new URL(vueltaGoogle.headers.location);
    }

    it('dice si está habilitado', async () => {
      expect((await api().get('/auth/google/estado').expect(200)).body).toEqual({ habilitado: true });
    });

    it('crea la cuenta, vuelve al front con un código y lo canjea por la sesión', async () => {
      PERFILES_GOOGLE['code-1'] = { sub: 'g-1', email: 'Gamer@Gmail.com', email_verified: true, given_name: 'Gamer', family_name: 'Uno' };
      const destino = await entrarConGoogle('code-1');
      expect(destino.origin + destino.pathname).toBe('https://front.test/entrar');
      const codigo = new URLSearchParams(destino.hash.slice(1)).get('google')!;
      const { body } = await api().post('/auth/google/canje').send({ token: codigo }).expect(200);
      expect(body.user).toMatchObject({ email: 'gamer@gmail.com', firstName: 'Gamer', tienePassword: false });
      await api().post('/auth/google/canje').send({ token: codigo }).expect(400);
    });

    it('vincula una cuenta existente con el mismo email verificado y vuelve al origen pedido', async () => {
      const u = await cuentaNueva(e);
      PERFILES_GOOGLE['code-2'] = { sub: 'g-2', email: u.email, email_verified: true };
      const destino = await entrarConGoogle('code-2', 'https://localhost');
      expect(destino.origin).toBe('https://localhost');
      const codigo = new URLSearchParams(destino.hash.slice(1)).get('google')!;
      const { body } = await api().post('/auth/google/canje').send({ token: codigo }).expect(200);
      expect(body.user.id).toBe(u.id);
      // sigue entrando también con su contraseña
      await api().post('/auth/login').send({ email: u.email, password: u.password }).expect(200);
    });

    it('si otro registró tu email sin confirmarlo, entrar con Google anula la contraseña que puso', async () => {
      const email = 'duenio@gmail.com';
      const ajena = 'clave-del-impostor-1';
      await api().post('/auth/registro').send({ email, password: ajena, firstName: 'Impostor', lastName: 'X', psnNpsso: NPSSO }).expect(201);

      PERFILES_GOOGLE['code-duenio'] = { sub: 'g-duenio', email, email_verified: true, given_name: 'Ana' };
      const destino = await entrarConGoogle('code-duenio');
      const codigo = new URLSearchParams(destino.hash.slice(1)).get('google')!;
      const { body } = await api().post('/auth/google/canje').send({ token: codigo }).expect(200);
      // nada de lo que cargó el otro queda en la cuenta
      expect(body.user).toMatchObject({ email, firstName: 'Ana', lastName: null, tienePassword: false, psnVinculado: false });
      const r = await api().post('/auth/login').send({ email, password: ajena }).expect(401);
      expect(r.body.code).toBe('credenciales');

      // el dueño puede ponerle una contraseña suya desde su correo
      await api().post('/auth/recuperar').send({ email }).expect(204);
      const token = tokenDelMail(e, email, 'recuperar');
      await api().post('/auth/recuperar/nueva').send({ token, password: 'clave-del-duenio-1' }).expect(200);
      await api().post('/auth/login').send({ email, password: 'clave-del-duenio-1' }).expect(200);
    });

    it('la app de Android vuelve a su link propio y el código solo sirve con su verificador PKCE', async () => {
      PERFILES_GOOGLE['code-app'] = { sub: 'g-app', email: 'android@gmail.com', email_verified: true };
      const verificador = randomBytes(32).toString('base64url');
      const reto = createHash('sha256').update(verificador).digest('base64url');
      const destino = await entrarConGoogle('code-app', 'ar.ps3coleccion.app://auth', reto);
      expect(destino.href).toMatch(/^ar\.ps3coleccion\.app:\/\/auth\/entrar#google=/);
      const codigo = new URLSearchParams(destino.hash.slice(1)).get('google')!;
      // otra app que intercepte el link no tiene el verificador
      await api().post('/auth/google/canje').send({ token: codigo }).expect(400);
      await api().post('/auth/google/canje').send({ token: codigo, verificador: 'x'.repeat(43) }).expect(400);
      const { body } = await api().post('/auth/google/canje').send({ token: codigo, verificador }).expect(200);
      expect(body.user.email).toBe('android@gmail.com');
    });

    it('la app de Android sin reto PKCE no puede empezar el login', async () => {
      const r = await api().get('/auth/google').query({ vuelta: 'ar.ps3coleccion.app://auth' }).expect(400);
      expect(r.body.code).toBe('google_pkce');
    });

    it('no vincula si Google no verificó el email, y no acepta un origen fuera de la lista', async () => {
      const u = await cuentaNueva(e);
      PERFILES_GOOGLE['code-3'] = { sub: 'g-3', email: u.email, email_verified: false };
      const destino = await entrarConGoogle('code-3', 'https://malicioso.test');
      expect(destino.origin).toBe('https://front.test');
      expect(destino.hash).toBe('#error=google_sin_email');
    });

    it('rechaza la vuelta sin la cookie del inicio', async () => {
      const ida = await api().get('/auth/google').expect(302);
      const state = new URL(ida.headers.location).searchParams.get('state');
      const r = await api().get('/auth/google/vuelta').query({ code: 'x', state }).expect(302);
      expect(r.headers.location).toBe('https://front.test/entrar#error=google_state');
    });

    it('un state de Google no sirve como sesión', async () => {
      const ida = await api().get('/auth/google').expect(302);
      const state = new URL(ida.headers.location).searchParams.get('state')!;
      await api().get('/cuenta').set(auth(state)).expect(401);
    });
  });

  describe('cuenta', () => {
    it('actualiza nombre y token de PSN, y valida el token', async () => {
      const u = await cuentaNueva(e);
      await api().patch('/cuenta').set(auth(u.token)).send({ psnNpsso: 'corto' }).expect(400);
      const r = await api().patch('/cuenta').set(auth(u.token)).send({ firstName: 'Kevin', lastName: 'P', psnNpsso: NPSSO }).expect(200);
      expect(r.body).toMatchObject({ firstName: 'Kevin', lastName: 'P', psnVinculado: true });
      // el token de PSN se guarda pero no vuelve nunca al front
      expect(JSON.stringify(r.body)).not.toContain(NPSSO);
      const borrado = await api().patch('/cuenta').set(auth(u.token)).send({ psnNpsso: '' }).expect(200);
      expect(borrado.body.psnVinculado).toBe(false);
    });

    it('cambia la contraseña solo con la actual correcta y cierra las otras sesiones', async () => {
      const u = await cuentaNueva(e);
      const otra = await api().post('/auth/login').send({ email: u.email, password: u.password }).expect(200);
      const mal = await api().post('/cuenta/password').set(auth(u.token)).send({ actual: 'otra', nueva: 'clave-nueva-1' }).expect(400);
      expect(mal.body.code).toBe('password_actual');
      await api().post('/cuenta/password').set(auth(u.token)).send({ actual: u.password, nueva: 'clave-nueva-1' }).expect(204);
      await api().post('/auth/login').send({ email: u.email, password: 'clave-nueva-1' }).expect(200);
      await api().post('/auth/renovar').send({ refreshToken: otra.body.refreshToken }).expect(401);
      await api().post('/auth/renovar').send({ refreshToken: u.refresh }).expect(200);
    });

    it('borra la cuenta con todos sus datos', async () => {
      const u = await cuentaNueva(e);
      await api().patch('/coleccion').set(auth(u.token)).send({ upsert: ['BLUS30443'] }).expect(200);
      await api().post('/cuenta/borrar').set(auth(u.token)).send({ password: 'mal' }).expect(400);
      await api().post('/cuenta/borrar').set(auth(u.token)).send({ password: u.password }).expect(204);
      const { rows } = await e.db.query('select count(*)::int as n from collection_items where user_id = $1', [u.id]);
      expect(rows[0].n).toBe(0);
      await api().post('/auth/login').send({ email: u.email, password: u.password }).expect(401);
      // el JWT de acceso que quedó vivo ya no sirve: la cuenta no existe
      await api().get('/cuenta').set(auth(u.token)).expect(401);
    });

    it('la cuenta demo no se modifica, no se borra ni guarda token de PSN', async () => {
      // (otro archivo de tests puede haberla creado antes)
      await e.db.query(`insert into users (email, password_hash, email_confirmed_at) values ($1, $2, now())
        on conflict (email) do update set password_hash = excluded.password_hash`,
        [DEMO, await bcrypt.hash('demo-clave', 10)]);
      const { body } = await api().post('/auth/login').send({ email: DEMO, password: 'demo-clave' }).expect(200);
      expect(body.user.esDemo).toBe(true);
      const t = auth(body.accessToken);
      await api().patch('/cuenta').set(t).send({ firstName: 'Otro' }).expect(403);
      // la demo es compartida: no guarda token de PSN (otro importaría tus trofeos)
      await api().patch('/cuenta').set(t).send({ psnNpsso: NPSSO }).expect(403);
      await api().post('/cuenta/password').set(t).send({ actual: 'demo-clave', nueva: 'clave-nueva-1' }).expect(403);
      await api().post('/cuenta/borrar').set(t).send({ password: 'demo-clave' }).expect(403);
      await api().post('/auth/recuperar').send({ email: DEMO }).expect(204);
      const token = tokenDelMail(e, DEMO, 'recuperar');
      await api().post('/auth/recuperar/nueva').send({ token, password: 'clave-nueva-1' }).expect(403);
    });
  });
});
