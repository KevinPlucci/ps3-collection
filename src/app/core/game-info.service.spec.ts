import { GameInfoService } from './game-info.service';

/** Respuesta de la API de Wikipedia (action=query, formatversion=2). */
const respuesta = (query: unknown) => new Response(JSON.stringify({ query }), { status: 200 });

describe('GameInfoService (descripción de Wikipedia)', () => {
  beforeEach(() => localStorage.removeItem('ps3_wiki_cache_v1'));
  afterEach(() => vi.restoreAllMocks());

  it('saltea la desambiguación y toma el artículo del videojuego, en un solo pedido', async () => {
    const fetchSpy = vi.spyOn(window, 'fetch').mockResolvedValue(respuesta({
      pages: [
        { title: 'Nier', extract: 'Nier puede hacer referencia a:', pageprops: { disambiguation: '' } },
        { title: 'Nier (videojuego)', extract: 'Nier es un videojuego de rol.', fullurl: 'https://es.wikipedia.org/wiki/Nier_(videojuego)' },
      ],
    }));
    const info = await new GameInfoService().lookup('Nier');
    expect(info).toEqual({ extract: 'Nier es un videojuego de rol.', url: 'https://es.wikipedia.org/wiki/Nier_(videojuego)', lang: 'es' });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('sin artículo en español prueba en inglés, y sin ninguno devuelve null (sin 404 de por medio)', async () => {
    const fetchSpy = vi.spyOn(window, 'fetch').mockResolvedValue(respuesta({
      pages: [{ title: 'Juego Raro', missing: true }, { title: 'Juego Raro (videojuego)', missing: true }],
    }));
    expect(await new GameInfoService().lookup('Juego Raro')).toBeNull();
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(String(fetchSpy.mock.calls[1][0])).toContain('en.wikipedia.org/w/api.php');
  });

  it('sigue las redirecciones de Wikipedia', async () => {
    vi.spyOn(window, 'fetch').mockResolvedValue(respuesta({
      redirects: [{ from: 'GTA IV', to: 'Grand Theft Auto IV' }],
      pages: [{ title: 'Grand Theft Auto IV', extract: 'Grand Theft Auto IV es un videojuego.' }],
    }));
    expect((await new GameInfoService().lookup('GTA IV'))?.extract).toBe('Grand Theft Auto IV es un videojuego.');
  });
});
