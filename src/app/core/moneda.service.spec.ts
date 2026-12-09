import { TestBed } from '@angular/core/testing';
import { MonedaService, aDolares } from './moneda.service';

const RESPUESTA = [
  { moneda: 'USD', casa: 'oficial', venta: 1650, fechaActualizacion: '2026-12-09T13:05:00.000Z' },
  { moneda: 'USD', casa: 'blue', venta: 1675, fechaActualizacion: '2026-12-09T16:06:00.000Z' },
  { moneda: 'USD', casa: 'tarjeta', venta: 2145, fechaActualizacion: '2026-12-09T13:05:00.000Z' },
  { moneda: 'USD', casa: 'mayorista', venta: 1624, fechaActualizacion: '2026-12-09T11:20:00.000Z' },
];
const ok = (json: unknown) => Promise.resolve(new Response(JSON.stringify(json), { status: 200 }));

describe('MonedaService (dólar automático)', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(window, 'fetch').mockImplementation(() => ok(RESPUESTA));
  });

  it('lee la respuesta de DolarApi: venta por casa y la fecha más nueva', () => {
    const d = aDolares(RESPUESTA)!;
    expect(d.venta).toEqual({ oficial: 1650, blue: 1675, tarjeta: 2145 });
    expect(d.fecha).toBe('2026-12-09T16:06:00.000Z');
    expect(aDolares({ error: 'x' })).toBeNull();
    expect(aDolares([{ casa: 'blue', venta: 'nada' }])).toBeNull();
  });

  it('en pesos usa el dólar elegido (blue por defecto) y convierte', async () => {
    const m = TestBed.inject(MonedaService);
    await m.actualizar();
    m.elegir('ARS');
    expect(m.tipo()).toBe('blue');
    expect(m.cotizacion()).toBe(1675);
    expect(m.formato(10)).toBe('$ 16.750');
    m.elegirTipo('tarjeta');
    expect(m.formato(10)).toBe('$ 21.450');
    expect(m.aUsd(21450)).toBe(10);
  });

  it('a mano usa la que escribió el usuario', async () => {
    const m = TestBed.inject(MonedaService);
    await m.actualizar();
    m.elegir('ARS');
    m.elegirTipo('manual');
    expect(m.activa()).toBe('USD'); // sin escribirla, sigue en dólares
    expect(m.fijarCotizacion('1500')).toBeNull();
    expect(m.formato(2)).toBe('$ 3.000');
    expect(m.fijarCotizacion('0')).toContain('entre 1 y');
  });

  it('sin red queda la última guardada y avisa', async () => {
    const m = TestBed.inject(MonedaService);
    await m.actualizar();
    await m.actualizar(() => Promise.reject(new Error('sin red')));
    expect(m.sinActualizar()).toBe(true);
    m.elegir('ARS');
    expect(m.cotizacion()).toBe(1675);
  });
});
