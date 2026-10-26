import { XMB_AZUL, atenuar, colorXmb, leerFondo, luzDelDia, mezclar, tonosFondo } from './xmb-palette';

describe('xmb-palette', () => {
  const octubre = new Date(2026, 9, 25, 13, 0);

  it('según el mes toma el color de ese mes, como la PS3', () => {
    expect(colorXmb('mes', octubre).nombre).toBe('Ámbar');
    expect(colorXmb('mes', new Date(2026, 11, 3)).nombre).toBe('Rojo');
    expect(colorXmb('mes', new Date(2027, 0, 1)).nombre).toBe('Plata');
  });

  it('un mes fijo o el azul no dependen de la fecha', () => {
    expect(colorXmb(7, octubre).nombre).toBe('Celeste');
    expect(colorXmb('azul', octubre)).toBe(XMB_AZUL);
  });

  it('la luz es plena a las 13 h y baja de madrugada', () => {
    expect(luzDelDia(octubre)).toBeCloseTo(1, 5);
    expect(luzDelDia(new Date(2026, 9, 25, 1, 0))).toBeCloseTo(0.6, 5);
    const tarde = luzDelDia(new Date(2026, 9, 25, 19, 0));
    expect(tarde).toBeGreaterThan(0.6);
    expect(tarde).toBeLessThan(1);
  });

  it('atenúa y mezcla colores', () => {
    expect(atenuar('#ffffff', 0.5)).toBe('#808080');
    expect(atenuar('#102030', 1)).toBe('#102030');
    expect(mezclar('#000000', '#ffffff', 0.5)).toBe('#808080');
  });

  it('de noche el fondo es más oscuro que al mediodía', () => {
    const dia = tonosFondo('mes', octubre);
    const noche = tonosFondo('mes', new Date(2026, 9, 25, 1, 0));
    const luma = (hex: string) => parseInt(hex.slice(1, 3), 16) + parseInt(hex.slice(3, 5), 16) + parseInt(hex.slice(5, 7), 16);
    expect(luma(noche.claro)).toBeLessThan(luma(dia.claro));
    expect(luma(noche.oscuro)).toBeLessThan(luma(dia.oscuro));
  });

  it('una preferencia guardada inválida vuelve a «según el mes»', () => {
    expect(leerFondo(null)).toBe('mes');
    expect(leerFondo('"azul"')).toBe('azul');
    expect(leerFondo('4')).toBe(4);
    expect(leerFondo('12')).toBe('mes');
    expect(leerFondo('1.5')).toBe('mes');
    expect(leerFondo('{roto')).toBe('mes');
  });
});
