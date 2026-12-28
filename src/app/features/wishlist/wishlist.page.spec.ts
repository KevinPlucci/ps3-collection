import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ModalController, ToastController } from '@ionic/angular';
import { CatalogService } from '../../core/catalog.service';
import { CollectionService } from '../../core/collection.service';
import { elegirIdioma } from '../../core/i18n';
import { Edition, Game } from '../../core/models';
import { MonedaService } from '../../core/moneda.service';
import { WishItem, WishlistService } from '../../core/wishlist.service';
import { WishlistPage } from './wishlist.page';

// sin año a propósito: muestra «s/f»
const ED: Edition = { id: 'BLUS30443', r: 'NTSC-U', y: 0, c: 0 };
const GAME: Game = { t: "Demon's Souls", k: 'demon s souls', eds: [ED], search: '', years: [], regions: ['NTSC-U'], minYear: 0 };
const WISH: WishItem = { k: GAME.k, priority: 1, added: '2026-07-01' };

describe('WishlistPage', () => {
  let f: ComponentFixture<WishlistPage>;
  const create = vi.fn();
  const remove = vi.fn();
  const activa = signal<'USD' | 'ARS'>('USD');

  beforeEach(() => {
    remove.mockReset();
    create.mockReset().mockResolvedValue({ present: async () => undefined });
    activa.set('USD');
    TestBed.configureTestingModule({
      imports: [WishlistPage],
      providers: [
        { provide: ModalController, useValue: { create } },
        { provide: ToastController, useValue: {} },
        { provide: CatalogService, useValue: { games: signal([GAME]), load: async () => undefined } },
        { provide: CollectionService, useValue: { owned: signal(new Set()), ownedInGroup: () => 0, isOwned: () => false } },
        { provide: MonedaService, useValue: { activa, simbolo: () => '$', desdeUsd: (v: number) => v } },
        {
          provide: WishlistService,
          useValue: { items: signal(new Map([[WISH.k, WISH]])), sorted: () => [WISH], count: () => 1, budget: () => 0, remove },
        },
      ],
    });
    f = TestBed.createComponent(WishlistPage);
  });
  afterEach(() => elegirIdioma('es'));

  const el = <T extends HTMLElement>(s: string) => f.nativeElement.querySelector(s) as T;
  const nombre = (s: string) => el(s).getAttribute('aria-label');

  it('el título es un botón y abre la ficha una sola vez', () => {
    f.detectChanges();
    const titulo = el<HTMLButtonElement>('h3.title button');
    expect(titulo.textContent).toBe(GAME.t);
    titulo.click();
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][0].componentProps).toEqual({ game: GAME });
  });

  it('la carátula también abre la ficha', () => {
    f.detectChanges();
    el('.cover').click();
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('los controles de la fila dicen de qué juego son', () => {
    f.detectChanges();
    expect(nombre('.del')).toBe("Sacar de la wishlist: Demon's Souls");
    expect(nombre('.campo ion-select')).toBe("Prioridad: Demon's Souls");
    expect(nombre('.campo.edicion ion-select')).toBe("Edición que buscás: Demon's Souls");
    expect(nombre('input[name=topePrecio]')).toBe("Precio máximo en dólares: Demon's Souls");
    el('.del').click();
    expect(remove).toHaveBeenCalledWith(GAME.k);
    expect(create).not.toHaveBeenCalled();
  });

  it('en inglés, el precio máximo y «s/f» también están traducidos', () => {
    elegirIdioma('en');
    activa.set('ARS');
    f.detectChanges();
    expect(nombre('input[name=topePrecio]')).toBe("Maximum price in pesos: Demon's Souls");
    expect(el('.meta').textContent).toContain('n/d');
  });
});
