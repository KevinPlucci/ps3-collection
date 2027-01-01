import { ErrorApi } from './api/api.service';
import { debeIgnorarse, limpiarEvento } from './monitoreo';

describe('monitoreo (reporte de errores con Sentry)', () => {
  it('tacha emails, tokens y códigos de los links antes de enviar', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.c2lnbmF0dXJh';
    const evento = limpiarEvento({
      message: `falló el login de pepe.gomez+ps3@gmail.com con ${jwt}`,
      request: {
        url: 'https://ps3-collection.pages.dev/entrar?confirmar=AbC123_xyz-9&otra=1',
        cookies: { ps3_rt: 'secreto' },
        headers: { Authorization: `Bearer ${jwt}` },
      },
      user: { email: 'pepe@gmail.com', ip_address: '1.2.3.4' },
      extra: { vuelta: 'ps3collection://google?code=xyz&state=abc&verificador=123' },
    });
    const texto = JSON.stringify(evento);
    expect(texto).not.toContain('gmail.com');
    expect(texto).not.toContain(jwt);
    expect(texto).not.toContain('AbC123');
    expect(texto).not.toContain('secreto');
    expect(texto).not.toContain('1.2.3.4');
    expect(evento.request.url).toBe('https://ps3-collection.pages.dev/entrar?confirmar=[x]&otra=1');
    expect(evento.extra.vuelta).toBe('ps3collection://google?code=[x]&state=[x]&verificador=[x]');
    expect(evento.message).toBe('falló el login de [email] con [token]');
  });

  it('tacha el token de una colección compartida y el código de Google, también en los frames', () => {
    // un error sin stack: Sentry pone la URL entera de la página como archivo del frame
    const conFrame = (filename: string) => limpiarEvento({ exception: { values: [{ stacktrace: { frames: [{ filename }] } }] } })
      .exception.values[0].stacktrace.frames[0].filename;
    const sitio = 'https://ps3-collection.pages.dev';
    expect(conFrame(`${sitio}/compartida?c=AbC-123_xyz`)).toBe(`${sitio}/compartida?c=[x]`);
    expect(conFrame(`${sitio}/compartida?otra=1&c=AbC-123_xyz#fin`)).toBe(`${sitio}/compartida?otra=1&c=[x]#fin`);
    expect(conFrame(`${sitio}/entrar#google=AbC-123_xyz`)).toBe(`${sitio}/entrar#google=[x]`);
    // solo el parámetro «c», no los que terminan en c ni los archivos de la app
    expect(conFrame(`${sitio}/chunk-ABC.js?abc=1`)).toBe(`${sitio}/chunk-ABC.js?abc=1`);
  });

  it('no reporta lo que la app ya resuelve sola ni los cortes de red', () => {
    expect(debeIgnorarse(new Error('Failed to fetch dynamically imported module: https://x/chunk-ABC.js'))).toBe(true);
    expect(debeIgnorarse(new ErrorApi(0, 'sin_red', 'No pudimos conectar'))).toBe(true);
    expect(debeIgnorarse(new ErrorApi(429, 'limite', 'Demasiados intentos'))).toBe(true);
    expect(debeIgnorarse(new TypeError('Failed to fetch'))).toBe(true);

    expect(debeIgnorarse(new ErrorApi(500, 'interno', 'El servidor tuvo un problema'))).toBe(false);
    expect(debeIgnorarse(new TypeError("Cannot read properties of undefined (reading 'eds')"))).toBe(false);
  });
});
