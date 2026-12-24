import { TestBed } from '@angular/core/testing';
import { FakeApi, hasta, provideFakeBackend } from '../testing/fake-api';
import { CollectionService } from './collection.service';
import { DetallesCopiaService, detalleValido, fechaDeCompra } from './detalles-copia.service';
import { HorasService, leerHoras, minutosValidos } from './horas.service';

const UID = 'usuario-copias';

describe('datos de la copia y horas', () => {
  let api: FakeApi;
  beforeEach(() => {
    localStorage.clear();
    api = new FakeApi();
    api.datos['/coleccion'] = ['BLUS30404'];
    TestBed.configureTestingModule({ providers: provideFakeBackend(api, UID) });
  });
  afterEach(() => localStorage.clear());

  it('cambia un campo sin perder los otros y lo sube; vacío del todo, borra la fila', async () => {
    const coleccion = TestBed.inject(CollectionService);
    const svc = TestBed.inject(DetallesCopiaService);
    TestBed.tick();
    await hasta(() => svc.synced() && coleccion.synced());
    svc.cambiar('BLUS30404', { condicion: 'sellado' });
    svc.cambiar('BLUS30404', { notas: '  caja rota ' });
    expect(svc.de('BLUS30404')).toEqual({ condicion: 'sellado', compradaEl: null, notas: 'caja rota' });
    await hasta(() => (api.datos['/coleccion/detalles'] as { notas?: string }[] | undefined)?.[0]?.notas === 'caja rota');
    svc.cambiar('BLUS30404', { condicion: 'completo', notas: '' });
    expect(svc.de('BLUS30404')).toBeUndefined();
    await hasta(() => api.datos['/coleccion/detalles'].length === 0);
  });

  it('las horas se anotan por juego, se suman y se suben', async () => {
    const horas = TestBed.inject(HorasService);
    TestBed.tick();
    await hasta(() => horas.synced());
    horas.fijar('far cry 3', 90);
    horas.fijar('mw3', 30);
    expect(horas.total()).toBe(120);
    await hasta(() => api.datos['/horas']?.length === 2);
  });

  it('valida fechas, detalles y horas', () => {
    const hoy = new Date('2026-12-23T12:00:00Z');
    expect(fechaDeCompra('2026-12-23', hoy)).toBe('2026-12-23');
    for (const x of ['2026-02-30', '2005-12-31', '2027-01-10', '23/12/2026', null]) expect(fechaDeCompra(x, hoy)).toBeNull();
    expect(detalleValido({ condicion: 'inventada', notas: ' ' })).toBeUndefined();
    expect(leerHoras('12,5')).toBe(750);
    expect(leerHoras('')).toBe(0);
    expect(leerHoras('-1')).toBeNull();
    expect(leerHoras('mucho')).toBeNull();
    expect(minutosValidos(0)).toBeUndefined();
  });
});
