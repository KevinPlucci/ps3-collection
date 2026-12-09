import { Game } from '../../core/models';
import { porTitulo } from './catalog.page';

const juego = (t: string, conCaratula: boolean): Game => ({
  t, k: t, eds: [{ id: 'BLUS00000', r: 'NTSC-U', y: 0, c: conCaratula ? 'US' : 0 }],
  search: t, years: [], regions: ['NTSC-U'], minYear: 0,
});

describe('orden del Catálogo por título', () => {
  it('primero los que tienen carátula; los signos del principio no cuentan', () => {
    const lista = [juego('.hack//Versus', false), juego('Zone of the Enders', true), juego('&: Sora no Mukou', true), juego('Batman', true), juego('Angel Love Online', false)];
    expect(lista.sort(porTitulo).map((g) => g.t)).toEqual(['Batman', '&: Sora no Mukou', 'Zone of the Enders', 'Angel Love Online', '.hack//Versus']);
  });
});
