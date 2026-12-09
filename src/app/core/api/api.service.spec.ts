import { TestBed } from '@angular/core/testing';
import { ApiService, ErrorApi } from './api.service';
import { SesionNueva, SesionStore } from './sesion.store';

const USUARIO = {
  id: 'u1', email: 'a@b.com', firstName: 'Ana', lastName: null, psnVinculado: false, tienePassword: true, esDemo: false,
};
const sesion = (n: number, expiresIn = 900): SesionNueva => ({
  accessToken: `acceso-${n}`, refreshToken: `refresh-${n}`, expiresIn, user: USUARIO,
});
const json = (status: number, cuerpo?: unknown) =>
  new Response(cuerpo === undefined ? null : JSON.stringify(cuerpo), { status, headers: { 'Content-Type': 'application/json' } });

describe('ApiService', () => {
  let api: ApiService;
  let store: SesionStore;
  let fetchSpy: jasmine.Spy;
  /** pedidos recibidos: método, ruta y token */
  const pedidos = (): (string | null)[][] => fetchSpy.calls.allArgs().map((args) => {
    const [url, init] = args as [string, RequestInit];
    return [init.method ?? null, new URL(url).pathname, (init.headers as Record<string, string>)['Authorization'] ?? null];
  });

  beforeEach(() => {
    localStorage.removeItem('ps3_sesion_v1');
    fetchSpy = spyOn(window, 'fetch');
    TestBed.configureTestingModule({});
    api = TestBed.inject(ApiService);
    store = TestBed.inject(SesionStore);
  });
  afterEach(() => localStorage.removeItem('ps3_sesion_v1'));

  it('manda el token de la sesión y devuelve el JSON', async () => {
    store.guardar(sesion(1));
    fetchSpy.and.resolveTo(json(200, ['BLUS30404']));
    expect(await api.get<string[]>('/coleccion')).toEqual(['BLUS30404']);
    expect(pedidos()).toEqual([['GET', '/coleccion', 'Bearer acceso-1']]);
  });

  it('las rutas públicas no llevan token', async () => {
    store.guardar(sesion(1));
    fetchSpy.and.resolveTo(json(200, []));
    await api.get('/auth/google/estado', { sesion: false });
    expect(pedidos()).toEqual([['GET', '/auth/google/estado', null]]);
  });

  it('con el token vencido renueva antes, y una sola vez aunque haya pedidos en paralelo', async () => {
    store.guardar(sesion(1, 0));
    fetchSpy.and.callFake(async (url: string) =>
      url.endsWith('/auth/renovar') ? json(200, sesion(2)) : json(200, []));
    await Promise.all([api.get('/coleccion'), api.get('/wishlist'), api.get('/checklist')]);
    const renovaciones = pedidos().filter(([, ruta]) => ruta === '/auth/renovar');
    expect(renovaciones.length).toBe(1);
    expect(pedidos().filter(([, ruta]) => ruta !== '/auth/renovar').every(([, , token]) => token === 'Bearer acceso-2')).toBeTrue();
    expect(store.sesion()?.refreshToken).toBe('refresh-2');
  });

  it('un 401 renueva y reintenta el pedido', async () => {
    store.guardar(sesion(1));
    let primero = true;
    fetchSpy.and.callFake(async (url: string) => {
      if (url.endsWith('/auth/renovar')) return json(200, sesion(2));
      if (primero) {
        primero = false;
        return json(401, { code: 'token_invalido', message: 'Sesión inválida' });
      }
      return json(200, { ok: true });
    });
    expect(await api.get('/cuenta')).toEqual({ ok: true });
    expect(pedidos().map(([, ruta, token]) => `${ruta} ${token}`)).toEqual([
      '/cuenta Bearer acceso-1', '/auth/renovar null', '/cuenta Bearer acceso-2',
    ]);
  });

  it('si la renovación da 401 la sesión se borra (hay que volver a entrar)', async () => {
    store.guardar(sesion(1, 0));
    fetchSpy.and.callFake(async (url: string) =>
      url.endsWith('/auth/renovar')
        ? json(401, { code: 'sesion_vencida', message: 'La sesión venció: volvé a iniciar sesión.' })
        : json(401, { code: 'token_invalido', message: 'Iniciá sesión.' }));
    await expectAsync(api.get('/coleccion')).toBeRejectedWith(jasmine.objectContaining({ status: 401 }));
    expect(store.sesion()).toBeNull();
  });

  it('renueva con el refresh token que rotó otra pestaña', async () => {
    store.guardar(sesion(1, 0));
    // otra pestaña rota el refresh token y lo guarda
    localStorage.setItem('ps3_sesion_v1', JSON.stringify({ refreshToken: 'refresh-9', user: USUARIO }));
    let cuerpo: unknown;
    fetchSpy.and.callFake(async (url: string, init: RequestInit) => {
      if (url.endsWith('/auth/renovar')) {
        cuerpo = JSON.parse(String(init.body));
        return json(200, sesion(10));
      }
      return json(200, []);
    });
    await api.get('/coleccion');
    expect(cuerpo).toEqual({ refreshToken: 'refresh-9' });
    expect(pedidos().at(-1)).toEqual(['GET', '/coleccion', 'Bearer acceso-10']);
  });

  it('el token de acceso no se guarda en el dispositivo', () => {
    store.guardar(sesion(1));
    const guardado = localStorage.getItem('ps3_sesion_v1')!;
    expect(guardado).not.toContain('acceso-1');
    expect(JSON.parse(guardado)).toEqual({ refreshToken: 'refresh-1', user: USUARIO });
  });

  it('en la web (cookie httpOnly) no queda ningún token en el dispositivo y renueva sin mandar uno', async () => {
    const { refreshToken: _, ...sinRefresh } = sesion(1, 0);
    store.guardar(sinRefresh);
    expect(JSON.parse(localStorage.getItem('ps3_sesion_v1')!)).toEqual({ user: USUARIO });
    let cuerpo: unknown;
    fetchSpy.and.callFake(async (url: string, init: RequestInit) => {
      if (url.endsWith('/auth/renovar')) {
        cuerpo = JSON.parse(String(init.body));
        const { refreshToken: __, ...nueva } = sesion(2);
        return json(200, nueva);
      }
      return json(200, []);
    });
    await api.get('/coleccion');
    expect(cuerpo).toEqual({});
    expect(localStorage.getItem('ps3_sesion_v1')).not.toContain('acceso');
  });

  it('una sesión guardada por una versión anterior pierde el token de acceso al arrancar', () => {
    localStorage.setItem('ps3_sesion_v1', JSON.stringify({
      accessToken: 'acceso-viejo', refreshToken: 'refresh-viejo', venceEn: Date.now() + 900_000, user: USUARIO,
    }));
    TestBed.resetTestingModule();
    const nuevo = TestBed.inject(SesionStore);
    expect(nuevo.sesion()?.accessToken).toBeNull();
    expect(localStorage.getItem('ps3_sesion_v1')).not.toContain('acceso-viejo');
  });

  it('traduce los errores: los de la API, la validación de Nest, el límite y la red', async () => {
    fetchSpy.and.resolveTo(json(409, { code: 'email_registrado', message: 'Ese email ya tiene una cuenta.' }));
    await expectAsync(api.post('/auth/registro', {}, { sesion: false }))
      .toBeRejectedWith(new ErrorApi(409, 'email_registrado', 'Ese email ya tiene una cuenta.'));

    fetchSpy.and.resolveTo(json(400, { message: ['El email no es válido.'], error: 'Bad Request', statusCode: 400 }));
    await expectAsync(api.post('/auth/login', {}, { sesion: false })).toBeRejectedWithError(ErrorApi, 'El email no es válido.');

    fetchSpy.and.resolveTo(json(429, { message: 'ThrottlerException: Too Many Requests' }));
    await expectAsync(api.post('/auth/login', {}, { sesion: false })).toBeRejectedWithError(ErrorApi, /Demasiados intentos/);

    fetchSpy.and.resolveTo(json(429, { code: 'cuenta_frenada', message: 'Demasiados intentos con este email. Esperá 15 minutos o recuperá la contraseña.' }));
    await expectAsync(api.post('/auth/login', {}, { sesion: false })).toBeRejectedWithError(ErrorApi, /Esperá 15 minutos/);

    fetchSpy.and.resolveTo(json(500, { message: 'Internal server error' }));
    await expectAsync(api.get('/auth/google/estado', { sesion: false })).toBeRejectedWithError(ErrorApi, /El servidor tuvo un problema/);

    fetchSpy.and.rejectWith(new TypeError('Failed to fetch'));
    await expectAsync(api.get('/auth/google/estado', { sesion: false })).toBeRejectedWithError(ErrorApi, /No pudimos conectar/);
  });

  it('204 devuelve undefined', async () => {
    store.guardar(sesion(1));
    fetchSpy.and.resolveTo(new Response(null, { status: 204 }));
    expect(await api.post('/auth/logout')).toBeUndefined();
  });
});
