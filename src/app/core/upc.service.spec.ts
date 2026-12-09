import { TestBed } from '@angular/core/testing';
import { UpcService } from './upc.service';
import { libreDesde, productoDeUpcitemdb } from './upc-datos';

const BATMAN = {
  code: 'OK',
  items: [{
    title: 'Batman: Arkham City -', brand: 'Warner Bros.', images: ['http://img.test/b.jpg'],
    offers: [{ title: 'Batman: Arkham City Game of the Year Edition' }, { title: 'Batman: Arkham City -' }, { title: 'Batman: Arkham City -' }],
  }],
};
const respuesta = (status: number, cuerpo: unknown) => Promise.resolve(new Response(JSON.stringify(cuerpo), { status }));

describe('UpcService (base de códigos)', () => {
  let upc: UpcService;
  let pedidosServer: string[];
  beforeEach(() => {
    upc = TestBed.inject(UpcService);
    pedidosServer = [];
  });

  it('lee la respuesta de UPCitemdb: título, foto en https y ofertas sin repetir', () => {
    expect(productoDeUpcitemdb(BATMAN)).toEqual({
      titulo: 'Batman: Arkham City -', marca: 'Warner Bros.', imagen: 'https://img.test/b.jpg',
      ofertas: ['Batman: Arkham City Game of the Year Edition', 'Batman: Arkham City -'],
    });
    expect(productoDeUpcitemdb({ items: [] }).titulo).toBeNull();
    expect(productoDeUpcitemdb(null).ofertas).toEqual([]);
  });

  it('el reset del límite: solo si es una fecha próxima', () => {
    const ahora = Date.UTC(2026, 11, 9, 12);
    expect(libreDesde(String(ahora / 1000 + 3600), ahora)?.getTime()).toBe(ahora + 3_600_000);
    expect(libreDesde('0', ahora)).toBeNull();
    expect(libreDesde(String(ahora / 1000 - 60), ahora)).toBeNull();
    expect(libreDesde(null, ahora)).toBeNull();
  });

  it('en la web pregunta a la Pages Function', async () => {
    upc.nativo = false;
    upc.fetchFn = (u) => { pedidosServer.push(String(u)); return respuesta(200, productoDeUpcitemdb(BATMAN)); };
    const r = await upc.consultar('883929240814');
    expect(pedidosServer[0]).toMatch(/\/upc\/883929240814$/);
    expect(r).toEqual(jasmine.objectContaining({ tipo: 'producto' }));
  });

  it('en Android pregunta primero desde el celular, sin pasar por el servidor', async () => {
    upc.nativo = true;
    upc.httpNativo = () => Promise.resolve({ status: 200, data: BATMAN, headers: {} });
    upc.fetchFn = (u) => { pedidosServer.push(String(u)); return respuesta(500, {}); };
    const r = await upc.consultar('883929240814');
    expect(pedidosServer).toEqual([]);
    expect(r.tipo === 'producto' && r.producto.ofertas.length).toBe(2);
  });

  it('si el cupo del celular se agotó usa el del servidor, y si los dos, avisa cuándo se libera el primero', async () => {
    const pronto = Math.floor(Date.now() / 1000) + 3600;
    const tarde = new Date(Date.now() + 7_200_000).toISOString();
    upc.nativo = true;
    upc.httpNativo = () => Promise.resolve({ status: 429, data: {}, headers: { 'X-RateLimit-Reset': String(pronto) } });
    upc.fetchFn = () => respuesta(200, productoDeUpcitemdb(BATMAN));
    expect((await upc.consultar('883929240814')).tipo).toBe('producto');

    upc.fetchFn = () => respuesta(503, { error: 'límite', libre: tarde });
    const r = await upc.consultar('883929240814');
    expect(r.tipo).toBe('limite');
    expect(r.tipo === 'limite' && r.libre?.getTime()).toBe(pronto * 1000);
  });

  it('sin red es un error (y el escáner sigue a mano)', async () => {
    upc.nativo = false;
    upc.fetchFn = () => Promise.reject(new TypeError('sin red'));
    expect((await upc.consultar('883929240814')).tipo).toBe('error');
  });
});
