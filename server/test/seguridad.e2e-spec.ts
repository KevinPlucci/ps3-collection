// Pruebas de seguridad: lo que intentaría alguien que ataca la API.
// Tokens falsificados, inyección, campos de más, CORS, límites por IP, la
// cookie de sesión de la web y que una sesión cerrada deje de servir ya.
import { JwtService } from '@nestjs/jwt';
import { auth, crearEntorno, cuentaNueva, Entorno, ENV_TEST } from './entorno';

const SECRETO_PROXY = 'clave-del-proxy-de-prueba-con-32-caracteres-o-mas';
const PROXY = { 'X-Proxy-Secreto': SECRETO_PROXY };

const cookies = (r: { headers: Record<string, unknown> }) => ([] as string[]).concat((r.headers['set-cookie'] as string[]) ?? []);
const cookieSesion = (r: { headers: Record<string, unknown> }) => cookies(r).find((c) => c.startsWith('ps3_rt='));

describe('seguridad', () => {
  let e: Entorno;
  const api = () => e.api();

  beforeAll(async () => {
    e = await crearEntorno({ PROXY_SECRETO: SECRETO_PROXY });
  });
  afterAll(() => e.cerrar());

  describe('tokens de acceso', () => {
    const firmar = (payload: object, secreto = ENV_TEST.JWT_SECRET!) =>
      new JwtService({ secret: secreto }).signAsync(payload, { issuer: 'ps3-collection', expiresIn: '5m' });

    it('rechaza un JWT sin firma (alg: none)', async () => {
      const u = await cuentaNueva(e);
      const [, cuerpo] = u.token.split('.');
      const sinFirma = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${cuerpo}.`;
      await api().get('/cuenta').set(auth(sinFirma)).expect(401);
    });

    it('rechaza un JWT firmado con otra clave o con el contenido cambiado', async () => {
      const u = await cuentaNueva(e);
      const otro = await cuentaNueva(e);
      const falso = await firmar({ typ: 'acceso', sub: otro.id, email: otro.email, sid: 'x' }, 'otra-clave-que-no-es-la-de-la-api-123456');
      await api().get('/cuenta').set(auth(falso)).expect(401);
      // mismo token, pero diciendo ser otro usuario
      const [cab, cuerpo, firma] = u.token.split('.');
      const datos = JSON.parse(Buffer.from(cuerpo, 'base64url').toString());
      const cambiado = Buffer.from(JSON.stringify({ ...datos, sub: otro.id })).toString('base64url');
      await api().get('/cuenta').set(auth(`${cab}.${cambiado}.${firma}`)).expect(401);
    });

    it('no acepta como sesión otro JWT firmado por la API (el state de Google)', async () => {
      const u = await cuentaNueva(e);
      const state = await firmar({ n: 'nonce', v: 'https://front.test', sub: u.id, sid: 'x' });
      await api().get('/cuenta').set(auth(state)).expect(401);
    });

    it('rechaza un JWT vencido', async () => {
      const u = await cuentaNueva(e);
      const vencido = await new JwtService({ secret: ENV_TEST.JWT_SECRET }).signAsync(
        { typ: 'acceso', sub: u.id, email: u.email, sid: 'x', exp: Math.floor(Date.now() / 1000) - 10 }, { issuer: 'ps3-collection' });
      await api().get('/cuenta').set(auth(vencido)).expect(401);
    });

    it('cerrar sesión invalida el JWT de acceso en el momento, no a los 15 minutos', async () => {
      const u = await cuentaNueva(e);
      await api().get('/cuenta').set(auth(u.token)).expect(200);
      await api().post('/auth/logout').set(auth(u.token)).expect(204);
      await api().get('/cuenta').set(auth(u.token)).expect(401);
    });

    it('cambiar la contraseña corta en el momento las otras sesiones', async () => {
      const u = await cuentaNueva(e);
      const otra = await api().post('/auth/login').send({ email: u.email, password: u.password }).expect(200);
      await api().post('/cuenta/password').set(auth(u.token)).send({ actual: u.password, nueva: 'clave-nueva-2' }).expect(204);
      await api().get('/cuenta').set(auth(otra.body.accessToken)).expect(401);
      await api().get('/cuenta').set(auth(u.token)).expect(200);
    });
  });

  describe('inyección y datos de más', () => {
    it('inyección SQL en el login: no entra y no rompe', async () => {
      const u = await cuentaNueva(e);
      for (const password of ["' OR '1'='1", "' OR 1=1 --", "x'; drop table users; --"]) {
        await api().post('/auth/login').send({ email: u.email, password }).expect(401);
      }
      await api().post('/auth/login').send({ email: "' OR 1=1 --", password: 'x'.repeat(10) }).expect(400);
      // la tabla sigue ahí
      await api().post('/auth/login').send({ email: u.email, password: u.password }).expect(200);
    });

    it('inyección SQL en los datos: se guarda como texto o se rechaza', async () => {
      const u = await cuentaNueva(e);
      await api().patch('/coleccion').set(auth(u.token)).send({ upsert: ["BLUS30443' OR '1'='1"] }).expect(400);
      const r = await api().patch('/cuenta').set(auth(u.token)).send({ firstName: "Robert'); DROP TABLE users;--" }).expect(200);
      expect(r.body.firstName).toBe("Robert'); DROP TABLE users;--");
    });

    it('no deja tocar campos que no son del usuario (asignación masiva)', async () => {
      const u = await cuentaNueva(e);
      await api().patch('/cuenta').set(auth(u.token)).send({ email: 'otro@ps3.test' }).expect(400);
      await api().patch('/cuenta').set(auth(u.token)).send({ id: '00000000-0000-0000-0000-000000000000' }).expect(400);
      await api().patch('/cuenta').set(auth(u.token)).send({ esDemo: true }).expect(400);
      await api().post('/auth/registro')
        .send({ email: 'masiva@ps3.test', password: 'clave-segura-1', firstName: 'M', emailConfirmedAt: '2020-01-01' }).expect(400);
    });

    it('un JSON con __proto__ no contamina nada', async () => {
      const u = await cuentaNueva(e);
      const r = await api().patch('/cuenta').set(auth(u.token)).set('Content-Type', 'application/json')
        .send('{"__proto__":{"esDemo":true,"esAdmin":true},"firstName":"Ana"}').expect(200);
      expect(r.body).toMatchObject({ firstName: 'Ana', esDemo: false });
      expect(({} as Record<string, unknown>).esAdmin).toBeUndefined();
    });

    it('rechaza cuerpos enormes', async () => {
      const u = await cuentaNueva(e);
      await api().patch('/coleccion').set(auth(u.token)).send({ upsert: ['x'.repeat(3 * 1024 * 1024)] }).expect(413);
    });

    it('PSN: el id del juego no puede salir de la URL de Sony', async () => {
      const u = await cuentaNueva(e);
      for (const npCommId of ['..', '../../users/otro', 'NPWR00001_00/../x', 'https://evil.test']) {
        await api().post('/psn/trofeos').set(auth(u.token)).send({ npCommId }).expect(400);
      }
    });
  });

  describe('lo que ve el navegador', () => {
    it('headers de seguridad y sin pistas del framework', async () => {
      const r = await api().get('/ping').expect(200);
      expect(r.headers['x-content-type-options']).toBe('nosniff');
      expect(r.headers['strict-transport-security']).toBeDefined();
      expect(r.headers['x-frame-options']).toBeDefined();
      expect(r.headers['x-powered-by']).toBeUndefined();
    });

    it('CORS: solo los orígenes de la lista', async () => {
      const malo = await api().options('/auth/login').set('Origin', 'https://evil.test').set('Access-Control-Request-Method', 'POST');
      expect(malo.headers['access-control-allow-origin']).toBeUndefined();
      const bueno = await api().options('/auth/login').set('Origin', 'https://front.test').set('Access-Control-Request-Method', 'POST');
      expect(bueno.headers['access-control-allow-origin']).toBe('https://front.test');
      expect(bueno.headers['access-control-allow-credentials']).toBeUndefined();
    });

    it('no dice qué emails tienen cuenta', async () => {
      const u = await cuentaNueva(e);
      await api().post('/auth/recuperar').send({ email: u.email }).expect(204);
      await api().post('/auth/recuperar').send({ email: 'nadie-nunca@ps3.test' }).expect(204);
      await api().post('/auth/reenviar-confirmacion').send({ email: 'nadie-nunca@ps3.test' }).expect(204);
    });

    it('Google: no vuelve a un origen que no está en la lista (redirección abierta)', async () => {
      const ida = await api().get('/auth/google').query({ vuelta: 'https://evil.test' }).expect(302);
      const state = new URL(ida.headers.location).searchParams.get('state')!;
      const datos = JSON.parse(Buffer.from(state.split('.')[1], 'base64url').toString());
      expect(datos.v).toBe('https://front.test');
    });
  });

  describe('sesión de la web por el proxy (cookie httpOnly)', () => {
    async function loginWeb() {
      const u = await cuentaNueva(e);
      const r = await api().post('/auth/login').set(PROXY).send({ email: u.email, password: u.password }).expect(200);
      return { u, r, cookie: cookieSesion(r)! };
    }

    it('el refresh token va en una cookie httpOnly, Secure, SameSite=Strict, y no en el cuerpo', async () => {
      const { r, cookie } = await loginWeb();
      expect(r.body.refreshToken).toBeUndefined();
      expect(r.body.accessToken).toBeDefined();
      expect(cookie).toMatch(/HttpOnly/i);
      expect(cookie).toMatch(/Secure/i);
      expect(cookie).toMatch(/SameSite=Strict/i);
      expect(cookie).toMatch(/Path=\/api\/auth/i);
    });

    it('renueva con la cookie, la rota y la vieja ya no sirve', async () => {
      const { cookie } = await loginWeb();
      const r = await api().post('/auth/renovar').set(PROXY).set('Cookie', cookie.split(';')[0]).send({}).expect(200);
      expect(r.body.refreshToken).toBeUndefined();
      const nueva = cookieSesion(r)!;
      expect(nueva.split(';')[0]).not.toBe(cookie.split(';')[0]);
      await api().get('/cuenta').set(auth(r.body.accessToken)).expect(200);
    });

    it('una sesión vieja de la web (refresh en el cuerpo) pasa a la cookie al renovar', async () => {
      const u = await cuentaNueva(e);
      const r = await api().post('/auth/renovar').set(PROXY).send({ refreshToken: u.refresh }).expect(200);
      expect(r.body.refreshToken).toBeUndefined();
      expect(cookieSesion(r)).toBeDefined();
    });

    it('logout borra la cookie y la sesión', async () => {
      const { r, cookie } = await loginWeb();
      const salir = await api().post('/auth/logout').set(PROXY).set(auth(r.body.accessToken)).expect(204);
      expect(cookieSesion(salir)).toMatch(/ps3_rt=;/);
      await api().post('/auth/renovar').set(PROXY).set('Cookie', cookie.split(';')[0]).send({}).expect(401);
    });

    it('sin la clave del proxy, la cookie no se usa ni se entrega (pedido directo o clave falsa)', async () => {
      const { cookie } = await loginWeb();
      for (const headers of [{}, { 'X-Proxy-Secreto': 'no-es-la-clave-del-proxy-pero-es-largaaaa' }]) {
        await api().post('/auth/renovar').set(headers).set('Cookie', cookie.split(';')[0]).send({}).expect(401);
      }
      const u = await cuentaNueva(e);
      const directo = await api().post('/auth/login').send({ email: u.email, password: u.password }).expect(200);
      expect(directo.body.refreshToken).toBeDefined();
      expect(cookieSesion(directo)).toBeUndefined();
    });
  });

  describe('límites por IP', () => {
    let l: Entorno;
    beforeAll(async () => {
      l = await crearEntorno({ PROXY_SECRETO: SECRETO_PROXY, LIMITES: 'true' });
    });
    afterAll(() => l.cerrar());

    const intentar = (headers: Record<string, string>) =>
      l.api().post('/auth/login').set(headers).send({ email: 'fuerza@ps3.test', password: 'probando-1234' });

    it('corta la fuerza bruta del login a los 10 intentos por minuto', async () => {
      const h = { 'X-Forwarded-For': '203.0.113.1' };
      for (let i = 0; i < 10; i++) expect((await intentar(h)).status).toBe(401);
      expect((await intentar(h)).status).toBe(429);
    });

    it('cambiar el header de IP sin la clave del proxy no saltea el límite', async () => {
      const base = { 'X-Forwarded-For': '203.0.113.2' };
      for (let i = 0; i < 10; i++) await intentar({ ...base, 'X-Cliente-IP': `198.51.100.${i}` });
      expect((await intentar({ ...base, 'X-Cliente-IP': '198.51.100.99' })).status).toBe(429);
    });

    it('el estado de Google (se pide en cada carga) no gasta el cupo del login', async () => {
      const h = { 'X-Forwarded-For': '203.0.113.4' };
      for (let i = 0; i < 15; i++) await l.api().get('/auth/google/estado').set(h).expect(200);
      expect((await intentar(h)).status).toBe(401);
    });

    it('por el proxy cuenta la IP real de cada visitante, no la de Cloudflare', async () => {
      const cf = { 'X-Forwarded-For': '203.0.113.3', ...PROXY };
      for (let i = 0; i < 10; i++) await intentar({ ...cf, 'X-Cliente-IP': '198.51.100.10' });
      expect((await intentar({ ...cf, 'X-Cliente-IP': '198.51.100.10' })).status).toBe(429);
      // otro visitante detrás del mismo Cloudflare sigue pudiendo entrar
      expect((await intentar({ ...cf, 'X-Cliente-IP': '198.51.100.11' })).status).toBe(401);
    });
  });
});
