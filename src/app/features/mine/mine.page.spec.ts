import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ModalController } from '@ionic/angular';
import { BarcodeService } from '../../core/barcode.service';
import { CatalogService } from '../../core/catalog.service';
import { CollectionService } from '../../core/collection.service';
import { Edition, Game } from '../../core/models';
import { PromocionalesService } from '../../core/promocionales.service';
import { PsnProgress, PsnService } from '../../core/psn.service';
import { SinTrofeosService } from '../../core/sin-trofeos.service';
import { MinePage } from './mine.page';

const ED: Edition = { id: 'BLUS30443', r: 'NTSC-U', y: 2009, c: 0 };
const GAME: Game = { t: "Demon's Souls", k: 'demon s souls', eds: [ED], search: '', years: [2009], regions: ['NTSC-U'], minYear: 2009 };
const PROGRESO: PsnProgress = { gameKey: GAME.k, progress: 40, earned: 15, total: 38, psnTitle: GAME.t };

describe('MinePage', () => {
  let f: ComponentFixture<MinePage>;
  const present = vi.fn();
  const create = vi.fn();

  beforeEach(() => {
    localStorage.removeItem('ps3_mios_vista_v1');
    present.mockReset().mockResolvedValue(undefined);
    create.mockReset().mockResolvedValue({ present });
    const progreso = new Map([[GAME.k, PROGRESO]]);
    TestBed.configureTestingModule({
      imports: [MinePage],
      providers: [
        provideRouter([]),
        { provide: ModalController, useValue: { create } },
        { provide: CatalogService, useValue: { games: signal([GAME]), load: async () => undefined } },
        {
          provide: CollectionService,
          useValue: { owned: signal(new Set([ED.id])), ownedCount: () => 1, isOwned: () => true },
        },
        {
          provide: PsnService,
          useValue: {
            progress: signal(progreso), importing: signal(false),
            forGame: (k: string) => progreso.get(k), edicionPuestaPorPsn: () => null,
          },
        },
        { provide: BarcodeService, useValue: { escaneado: () => false, varianteFor: () => undefined } },
        { provide: PromocionalesService, useValue: { es: () => false } },
        { provide: SinTrofeosService, useValue: { cargar: async () => undefined, sinTrofeos: () => false } },
      ],
    });
    f = TestBed.createComponent(MinePage);
    f.detectChanges();
  });
  afterEach(() => localStorage.removeItem('ps3_mios_vista_v1'));

  for (const vista of ['coleccion', 'jugados']) {
    it(`en «${vista}», el título es un botón y abre la ficha una sola vez`, () => {
      (f.nativeElement.querySelector(`#tab-${vista}`) as HTMLButtonElement).click();
      f.detectChanges();
      const titulos = f.nativeElement.querySelectorAll('.item button.i-title') as NodeListOf<HTMLButtonElement>;
      expect([...titulos].map((b) => b.textContent)).toEqual([GAME.t]);
      titulos[0].click();
      expect(create).toHaveBeenCalledTimes(1);
      expect(create.mock.calls[0][0].componentProps).toEqual({ game: GAME });
    });
  }
});
