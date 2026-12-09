import { TestBed } from '@angular/core/testing';
import { FakeApi, hasta, provideFakeBackend } from '../testing/fake-api';
import { CollectionService } from './collection.service';
import { PreciosPagadosService, precioValido } from './precios-pagados.service';

const UID = 'usuario-1';
const LS = [
  'ps3_coleccion_v1', 'ps3_coleccion_last_uid', 'ps3_coleccion_pendientes_v1',
  'ps3_precios_pagados_v1', 'ps3_precios_pagados_last_uid', 'ps3_precios_pagados_pendientes_v1',
];

describe('PreciosPagadosService (valor de la colección)', () => {
  let api: FakeApi;
  let coleccion: CollectionService;

  async function abrirApp(opts: { tengo: string[]; precios?: Record<string, number>; nube?: { serial: string; precio: number }[] }) {
    localStorage.setItem('ps3_coleccion_v1', JSON.stringify(opts.tengo));
    localStorage.setItem('ps3_coleccion_last_uid', UID);
    localStorage.setItem('ps3_coleccion_pendientes_v1', '[]');
    localStorage.setItem('ps3_precios_pagados_v1', JSON.stringify(opts.precios ?? {}));
    localStorage.setItem('ps3_precios_pagados_last_uid', UID);
    localStorage.setItem('ps3_precios_pagados_pendientes_v1', '[]');
    api = new FakeApi();
    api.datos['/coleccion'] = [...opts.tengo];
    api.datos['/coleccion/precios'] = [...(opts.nube ?? [])];
    TestBed.configureTestingModule({ providers: provideFakeBackend(api, UID) });
    coleccion = TestBed.inject(CollectionService);
    const svc = TestBed.inject(PreciosPagadosService);
    TestBed.tick();
    await hasta(() => svc.synced() && coleccion.synced());
    await hasta(() => true);
    return svc;
  }
  const enNube = () => api.datos['/coleccion/precios'];

  beforeEach(() => LS.forEach((k) => localStorage.removeItem(k)));
  afterEach(() => LS.forEach((k) => localStorage.removeItem(k)));

  it('suma lo pagado por las ediciones que se tienen y lo sube a la nube', async () => {
    const svc = await abrirApp({ tengo: ['BLUS30404', 'BLUS30127'], nube: [{ serial: 'BLUS30404', precio: 20 }] });
    expect(svc.valor()).toEqual({ total: 20, conPrecio: 1 });
    svc.fijar('BLUS30127', 12.5);
    expect(svc.valor()).toEqual({ total: 32.5, conPrecio: 2 });
    await hasta(() => enNube().length === 2);
    svc.fijar('BLUS30404', undefined);
    await hasta(() => enNube().length === 1);
    expect(enNube()).toEqual([{ serial: 'BLUS30127', precio: 12.5 }]);
  });

  it('no pone precio a lo que no se tiene, y el precio se va con la edición', async () => {
    const svc = await abrirApp({ tengo: ['BLUS30404'], precios: { BLUS30404: 30 } });
    svc.fijar('BLUS30805', 10);
    expect(svc.de('BLUS30805')).toBeUndefined();
    coleccion.toggle('BLUS30404', false);
    TestBed.tick();
    expect(svc.de('BLUS30404')).toBeUndefined();
    expect(svc.valor()).toEqual({ total: 0, conPrecio: 0 });
  });

  it('en un dispositivo nuevo no borra precios de ediciones que todavía no bajaron', async () => {
    localStorage.setItem('ps3_coleccion_last_uid', UID);
    localStorage.setItem('ps3_precios_pagados_last_uid', UID);
    api = new FakeApi();
    api.datos['/coleccion'] = ['BLUS30404'];
    api.datos['/coleccion/precios'] = [{ serial: 'BLUS30404', precio: 20 }];
    // la colección tarda más en bajar que los precios
    let soltar!: () => void;
    const demora = new Promise<void>((r) => (soltar = r));
    const get = api.get.bind(api);
    api.get = async <T>(ruta: string): Promise<T> => {
      if (ruta === '/coleccion') await demora;
      return get<T>(ruta);
    };
    TestBed.configureTestingModule({ providers: provideFakeBackend(api, UID) });
    coleccion = TestBed.inject(CollectionService);
    const svc = TestBed.inject(PreciosPagadosService);
    TestBed.tick();
    await hasta(() => svc.synced());
    // mientras tanto se marca otra edición: cambia la colección local
    coleccion.toggle('BLUS30127', true);
    TestBed.tick();
    expect(svc.de('BLUS30404')).toBe(20);
    soltar();
    await hasta(() => coleccion.synced());
    TestBed.tick();
    expect(svc.valor()).toEqual({ total: 20, conPrecio: 1 });
  });

  it('el alta llega antes que su precio: la edición recién marcada se puede valuar enseguida', async () => {
    const svc = await abrirApp({ tengo: [] });
    coleccion.toggle('BLUS30610', true);
    svc.fijar('BLUS30610', 45);
    await hasta(() => enNube().length === 1);
    expect(enNube()).toEqual([{ serial: 'BLUS30610', precio: 45 }]);
    expect(localStorage.getItem('ps3_precios_pagados_pendientes_v1')).toBe('[]');
  });

  it('si la API lo ignora (el alta no llegó), queda pendiente para la próxima', async () => {
    const svc = await abrirApp({ tengo: ['BLUS30404'] });
    // la nube perdió la edición (por ejemplo, se sacó en otro dispositivo y todavía no se bajó)
    api.datos['/coleccion'] = [];
    svc.fijar('BLUS30404', 9.99);
    await hasta(() => api.escrituras.some((w) => w.ruta === '/coleccion/precios'));
    await hasta(() => true);
    expect(enNube()).toEqual([]);
    expect(JSON.parse(localStorage.getItem('ps3_precios_pagados_pendientes_v1')!)).toEqual([['BLUS30404', 'put']]);
  });

  it('solo acepta precios en rango, con centavos', () => {
    expect(precioValido(10.456)).toBe(10.46);
    expect(precioValido(99999)).toBe(99999);
    for (const x of [0, -1, 100000, NaN, '10', null, undefined]) expect(precioValido(x)).toBeUndefined();
  });
});
