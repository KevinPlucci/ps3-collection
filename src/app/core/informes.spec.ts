import { DetalleCopia } from './detalles-copia.service';
import { casiCompletos, celdaCsv, claveSaga, informeGastos, informeParaJugar, masJugados, sagasCasiCompletas } from './informes';
import { Edition, Game, Region } from './models';

function juego(t: string, ...eds: [string, Region][]): Game {
  const lista: Edition[] = eds.map(([id, r]) => ({ id, r, y: 2010 }));
  return { k: t.toLowerCase(), t, eds: lista, regions: [...new Set(lista.map((e) => e.r))], minYear: 2010, search: t.toLowerCase() } as unknown as Game;
}
const A = juego('Alfa', ['BLUS00001', 'NTSC-U'], ['BLES00001', 'PAL']);
const B = juego('Beta', ['BLUS00002', 'NTSC-U'], ['BLES00002', 'PAL'], ['BLES00003', 'PAL']);
const C = juego('Gama', ['BLUS00004', 'NTSC-U']);

describe('Informes (cálculos)', () => {
  describe('para jugar', () => {
    const base = { juegos: [A, B, C], owned: new Set(['BLUS00001', 'BLUS00002', 'BLUS00004']), avance: new Map(), horas: new Map(), sinTrofeos: () => false };

    it('pendiente = lo tenés, sin trofeos en PSN ni horas', () => {
      const r = informeParaJugar({ ...base, avance: new Map([['alfa', { progress: 10 }]]), horas: new Map([['beta', 60]]) });
      expect(r.pendientes.map((g) => g.t)).toEqual(['Gama']);
    });
    it('casi platino va de 80 a 99, ordenado; el 100 va aparte', () => {
      const r = informeParaJugar({ ...base, avance: new Map([['alfa', { progress: 80 }], ['beta', { progress: 99 }], ['gama', { progress: 100 }]]) });
      expect(r.casiPlatino.map((c) => c.progreso)).toEqual([99, 80]);
      expect(r.completos.map((g) => g.t)).toEqual(['Gama']);
      expect(informeParaJugar({ ...base, avance: new Map([['alfa', { progress: 79 }]]) }).casiPlatino).toEqual([]);
    });
    it('un juego sin trofeos no se da por pendiente: se cuenta aparte', () => {
      const r = informeParaJugar({ ...base, sinTrofeos: (g) => g.k === 'gama' });
      expect(r.pendientes.map((g) => g.t)).toEqual(['Alfa', 'Beta']);
      expect(r.sinTrofeos).toBe(1);
    });
  });

  describe('gastos', () => {
    const detalle = (compradaEl: string | null): DetalleCopia => ({ condicion: 'completo', compradaEl, notas: null });

    it('suma sin errores de coma flotante y agrupa por año, mes y región', () => {
      const g = informeGastos([A, B, C],
        new Map([['BLUS00001', 0.1], ['BLUS00002', 0.2], ['BLES00002', 30]]),
        new Map([['BLUS00001', detalle('2025-03-01')], ['BLUS00002', detalle('2026-01-15')]]));
      expect(g.total).toBe(30.3);
      expect(g.promedio).toBe(10.1);
      expect(g.sinFecha).toBe(1);
      expect(g.porAnio.map((p) => p.clave)).toEqual(['2026', '2025']);
      expect(g.porMes.map((p) => p.clave)).toEqual(['2026-01', '2025-03']);
      expect(g.porRegion.map((p) => [p.total, p.n])).toEqual([[30, 1], [0.3, 2]]);
      expect(g.masCaras[0].edition.id).toBe('BLES00002');
    });
    it('sin precios no divide por cero', () => {
      expect(informeGastos([A], new Map(), new Map())).toMatchObject({ total: 0, promedio: 0, compras: [] });
    });
    it('el CSV no deja que una nota se ejecute como fórmula', () => {
      expect(celdaCsv('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"');
      expect(celdaCsv('-5')).toBe('"\'-5"');
      expect(celdaCsv('Sony "Greatest"')).toBe('"Sony ""Greatest"""');
    });
  });

  describe('casi completo', () => {
    it('por ediciones y por regiones; «el juego» no aplica', () => {
      const owned = new Set(['BLUS00001', 'BLUS00002']);
      expect(casiCompletos([A, B, C], owned, 'juego')).toEqual([]);
      expect(casiCompletos([A, B, C], owned, 'ediciones').map((c) => c.game.t)).toEqual(['Alfa']);
      const porRegion = casiCompletos([A, B, C], owned, 'regiones');
      expect(porRegion.map((c) => c.game.t)).toEqual(['Alfa', 'Beta']);
      expect(porRegion[1].falta.map((e) => e.id)).toEqual(['BLES00002', 'BLES00003']);
    });
    it('la saga sale del título', () => {
      expect(claveSaga('Uncharted 2: Among Thieves')).toBe('uncharted');
      expect(claveSaga('God of War III')).toBe('god of war');
      expect(claveSaga('FIFA 13')).toBe('fifa');
    });
    it('sagas de tres o más a las que les falta uno', () => {
      const u = [juego('Uncharted: Drake', ['BCUS00001', 'NTSC-U']), juego('Uncharted 2: Among', ['BCUS00002', 'NTSC-U']), juego('Uncharted 3: Deception', ['BCUS00003', 'NTSC-U'])];
      expect(sagasCasiCompletas(u, new Set(['BCUS00001', 'BCUS00003']))).toMatchObject([{ nombre: 'Uncharted', total: 3, falta: { t: 'Uncharted 2: Among' } }]);
      expect(sagasCasiCompletas(u, new Set(['BCUS00001']))).toEqual([]);
      expect(sagasCasiCompletas(u.slice(0, 2), new Set(['BCUS00001']))).toEqual([]);
    });
  });

  it('los más jugados primero', () => {
    expect(masJugados([A, B, C], new Map([['alfa', 30], ['gama', 90]])).map((r) => r.game.t)).toEqual(['Gama', 'Alfa']);
  });
});
