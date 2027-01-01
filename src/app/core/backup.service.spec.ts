import { TestBed } from '@angular/core/testing';
import { FakeApi, hasta, provideFakeBackend } from '../testing/fake-api';
import { BackupService } from './backup.service';
import { BarcodeService } from './barcode.service';
import { CollectionService } from './collection.service';
import { DetallesCopiaService } from './detalles-copia.service';
import { HorasService } from './horas.service';
import { PreciosPagadosService } from './precios-pagados.service';
import { WishlistService } from './wishlist.service';

const EAN = '4006381333931';

describe('BackupService', () => {
  let archivo: Blob | null;

  beforeEach(() => {
    localStorage.clear();
    archivo = null;
    // la descarga termina en un <a> con un blob: se guarda el blob en vez de bajarlo
    vi.useFakeTimers({ toFake: ['setTimeout'], shouldAdvanceTime: true });
    vi.stubGlobal('URL', Object.assign(class extends URL {}, {
      createObjectURL: (b: Blob) => { archivo = b; return 'blob:respaldo'; },
      revokeObjectURL: () => undefined,
    }));
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  /** Abre la app con la cuenta `uid` en un dispositivo limpio y espera a que sincronice todo. */
  async function entrar(uid: string, api: FakeApi) {
    TestBed.resetTestingModule();
    localStorage.clear();
    TestBed.configureTestingModule({ providers: provideFakeBackend(api, uid) });
    const s = {
      backup: TestBed.inject(BackupService),
      coleccion: TestBed.inject(CollectionService),
      wishlist: TestBed.inject(WishlistService),
      codigos: TestBed.inject(BarcodeService),
      precios: TestBed.inject(PreciosPagadosService),
      detalles: TestBed.inject(DetallesCopiaService),
      horas: TestBed.inject(HorasService),
    };
    TestBed.tick();
    await hasta(() => [s.coleccion, s.wishlist, s.codigos, s.precios, s.detalles, s.horas].every((x) => x.synced()));
    return s;
  }

  async function exportar(backup: BackupService): Promise<string> {
    await backup.export();
    return archivo!.text();
  }

  it('lo exportado en una cuenta se suma entero a otra, sin borrar lo suyo, y llega a la nube', async () => {
    const a = await entrar('cuenta-a', new FakeApi());
    a.coleccion.toggle('BLUS30404');
    a.precios.fijar('BLUS30404', 19.99);
    a.detalles.cambiar('BLUS30404', { condicion: 'sellado', notas: 'con póster' });
    a.wishlist.toggle('gt6');
    a.wishlist.update('gt6', { priority: 1, region: 'PAL', serial: 'BCES01893', maxPrice: 30 });
    a.codigos.link(EAN, 'BLUS30404');
    a.horas.fijar('far cry 3', 90);
    const buscado = a.wishlist.items().get('gt6');
    const texto = await exportar(a.backup);

    const nube = new FakeApi();
    nube.datos['/coleccion'] = ['BLES00001'];
    nube.datos['/horas'] = [{ gameKey: 'mw3', minutos: 30 }];
    const b = await entrar('cuenta-b', nube);
    expect(b.backup.import(texto)).toEqual({ owned: 2, wishlist: 1, barcodes: 1, precios: 1, horas: 1 });

    expect([...b.coleccion.owned()].sort()).toEqual(['BLES00001', 'BLUS30404']);
    expect(b.wishlist.items().get('gt6')).toEqual(buscado);
    expect(b.codigos.lookup(EAN)).toBe('BLUS30404');
    expect(b.horas.exportar()).toEqual({ 'far cry 3': 90, mw3: 30 });

    await hasta(() => ['/coleccion/precios', '/coleccion/detalles', '/wishlist', '/codigos'].every((r) => nube.datos[r]?.length === 1)
      && nube.datos['/horas'].length === 2);
    expect(nube.datos['/coleccion']).toEqual(['BLES00001', 'BLUS30404']);
    expect(nube.datos['/coleccion/precios']).toEqual([{ serial: 'BLUS30404', precio: 19.99 }]);
    expect(nube.datos['/coleccion/detalles'])
      .toEqual([{ serial: 'BLUS30404', condicion: 'sellado', compradaEl: null, notas: 'con póster' }]);
  });

  it('un respaldo que solo tiene horas jugadas es válido', async () => {
    const a = await entrar('cuenta-a', new FakeApi());
    a.horas.fijar('far cry 3', 90);
    const texto = await exportar(a.backup);

    const b = await entrar('cuenta-b', new FakeApi());
    expect(b.backup.import(texto)).toEqual({ owned: 0, wishlist: 0, barcodes: 0, precios: 0, horas: 1 });
    expect(b.horas.de('far cry 3')).toBe(90);
  });

  it('acepta los formatos viejos: la lista de seriales sola o en { owned }', async () => {
    const { backup, coleccion } = await entrar('cuenta-a', new FakeApi());
    expect(backup.import('["BLUS30404"]').owned).toBe(1);
    expect(backup.import('{"owned":["BLES00001","no es un serial"]}').owned).toBe(2);
    expect([...coleccion.owned()]).toEqual(['BLUS30404', 'BLES00001']);
  });

  it('rechaza un archivo que no es un respaldo y deja la cuenta como estaba', async () => {
    const api = new FakeApi();
    api.datos['/coleccion'] = ['BLUS30404'];
    api.datos['/horas'] = [{ gameKey: 'mw3', minutos: 30 }];
    const { backup, coleccion, horas } = await entrar('cuenta-a', api);
    for (const texto of ['', 'hola', 'null', '{}', '{"horas":{"mw3":"muchas"}}', '{"horas":[90]}']) {
      expect(() => backup.import(texto), texto).toThrow();
    }
    expect([...coleccion.owned()]).toEqual(['BLUS30404']);
    expect(horas.exportar()).toEqual({ mw3: 30 });
    expect(api.escrituras).toEqual([]);
  });
});
