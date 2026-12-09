import { TestBed } from '@angular/core/testing';
import { CatalogService } from './catalog.service';
import { Edition, Game, Region } from './models';
import { normKey } from './psn-match';
import { SinTrofeosService } from './sin-trofeos.service';

function juego(t: string, ...eds: [string, Region][]): Game {
  const ediciones: Edition[] = eds.map(([id, r]) => ({ id, r, y: 2008 }));
  return { t, k: normKey(t), eds: ediciones, search: t.toLowerCase(), years: [2008], regions: eds.map((e) => e[1]), minYear: 2008 };
}
const AC = juego("Assassin's Creed", ['BLES00158', 'PAL']);
const CIV = juego("Sid Meier's Civilization Revolution", ['BLUS30130', 'NTSC-U']);
const UC2 = juego('Uncharted 2: Among Thieves', ['BCUS98123', 'NTSC-U']);

describe('SinTrofeosService (juegos de PS3 sin trofeos)', () => {
  let svc: SinTrofeosService;

  beforeEach(async () => {
    vi.spyOn(window, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      titulos: ['Assassin’s Creed', 'Civilization Revolution'], // apóstrofo tipográfico, como en la lista
      alias: ["Sid Meier's Civilization Revolution"],
    })));
    const games = (await import('@angular/core')).signal<Game[]>([AC, CIV, UC2]);
    TestBed.configureTestingModule({ providers: [{ provide: CatalogService, useValue: { games } }] });
    svc = TestBed.inject(SinTrofeosService);
    await svc.cargar();
  });

  it('marca los juegos de la lista, aunque el apóstrofo sea otro', () => {
    expect(svc.sinTrofeos(AC)).toBe(true);
  });

  it('usa el alias cuando el catálogo lo llama distinto', () => {
    expect(svc.sinTrofeos(CIV)).toBe(true);
  });

  it('un juego con trofeos no queda marcado', () => {
    expect(svc.sinTrofeos(UC2)).toBe(false);
  });

  it('pide la lista una sola vez', async () => {
    await svc.cargar();
    expect(window.fetch).toHaveBeenCalledTimes(1);
  });
});
