import { JuegoCrudo, aplicarCambios, cambiosValidos } from './catalogo-cambios';

const BASE: JuegoCrudo[] = [
  { k: 'alfa', t: 'Alfa', eds: [{ id: 'BLUS00001', r: 'NTSC-U', y: 2008, ft: 'Alfa GH' }, { id: 'BLES00001', r: 'PAL', y: 2008 }] },
  { k: 'gama', t: 'Gama', eds: [{ id: 'BLUS00004', r: 'NTSC-U', y: 2010 }] },
];
const NADA = { juegos: [], ediciones: [], bajas: [] };

describe('correcciones del catálogo (ABM)', () => {
  it('sin cambios devuelve lo mismo', () => {
    expect(aplicarCambios(BASE, NADA)).toEqual(BASE);
  });
  it('corrige una edición sin tocar el resto ni el original', () => {
    const copia = structuredClone(BASE);
    const r = aplicarCambios(BASE, { ...NADA, ediciones: [{ k: 'alfa', id: 'BLUS00001', r: 'NTSC-U', y: 2009, ft: null }] });
    expect(r[0].eds[0]).toEqual({ id: 'BLUS00001', r: 'NTSC-U', y: 2009 });
    expect(r[1]).toBe(BASE[1]);
    expect(BASE).toEqual(copia);
  });
  it('un juego nuevo aparece en orden, y solo si tiene ediciones', () => {
    const r = aplicarCambios(BASE, { ...NADA, juegos: [{ k: 'beta', t: 'Beta' }, { k: 'vacio', t: 'Vacío' }], ediciones: [{ k: 'beta', id: 'BLUS00002', r: 'NTSC-U', y: 2011, ft: null }] });
    expect(r.map((g) => g.t)).toEqual(['Alfa', 'Beta', 'Gama']);
  });
  it('una baja saca la edición, y el juego si era la última', () => {
    const r = aplicarCambios(BASE, { ...NADA, bajas: ['BLES00001', 'BLUS00004'] });
    expect(r.map((g) => [g.t, g.eds.length])).toEqual([['Alfa', 1]]);
  });
  it('descarta una respuesta con otra forma', () => {
    expect(cambiosValidos(NADA)).toBe(true);
    for (const x of [null, [], {}, { juegos: [] }]) expect(cambiosValidos(x)).toBe(false);
  });
});
