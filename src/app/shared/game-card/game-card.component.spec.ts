import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { CollectionService } from '../../core/collection.service';
import { elegirIdioma } from '../../core/i18n';
import { Edition, Game } from '../../core/models';
import { WishlistService } from '../../core/wishlist.service';
import { GameCardComponent } from './game-card.component';

const ED: Edition = { id: 'BLUS30443', r: 'NTSC-U', y: 2009, c: 0 };
const GAME: Game = { t: "Demon's Souls", k: 'demon s souls', eds: [ED], search: '', years: [2009], regions: ['NTSC-U'], minYear: 2009 };

describe('GameCardComponent', () => {
  let f: ComponentFixture<GameCardComponent>;
  let abiertos: Game[];
  const wishlist = { items: signal([]), has: vi.fn(() => false), toggle: vi.fn() };
  const collection = { owned: signal(new Set<string>()), ownedInGroup: () => 0, toggle: vi.fn() };

  beforeEach(() => {
    vi.clearAllMocks();
    wishlist.has.mockReturnValue(false);
    TestBed.configureTestingModule({
      imports: [GameCardComponent],
      providers: [
        { provide: WishlistService, useValue: wishlist },
        { provide: CollectionService, useValue: collection },
      ],
    });
    f = TestBed.createComponent(GameCardComponent);
    f.componentRef.setInput('game', GAME);
    abiertos = [];
    f.componentInstance.open.subscribe((g) => abiertos.push(g));
    f.detectChanges();
  });
  afterEach(() => elegirIdioma('es'));

  const el = <T extends HTMLElement>(s: string) => f.nativeElement.querySelector(s) as T;

  it('el título es un botón y abre el juego una sola vez', () => {
    const titulo = el<HTMLButtonElement>('button.title');
    expect(titulo.textContent).toBe(GAME.t);
    titulo.click();
    expect(abiertos).toEqual([GAME]);
  });

  it('el corazón y la casilla dicen de qué juego son, y no abren la ventana', () => {
    const corazon = el<HTMLButtonElement>('.wish');
    const casilla = el<HTMLInputElement>('input[type=checkbox]');
    expect(corazon.getAttribute('aria-label')).toBe("Lo quiero: Demon's Souls");
    expect(casilla.getAttribute('aria-label')).toBe("Lo tengo: Demon's Souls");
    corazon.click();
    casilla.click();
    expect(wishlist.toggle).toHaveBeenCalledWith(GAME.k);
    expect(collection.toggle).toHaveBeenCalledWith(ED.id, true);
    expect(abiertos).toEqual([]);
  });

  it('en inglés, el corazón también está traducido', () => {
    elegirIdioma('en');
    wishlist.has.mockReturnValue(true);
    f = TestBed.createComponent(GameCardComponent);
    f.componentRef.setInput('game', GAME);
    f.detectChanges();
    expect(el('.wish').title).toBe('Remove from wishlist');
    expect(el('.wish').getAttribute('aria-label')).toBe("Remove from wishlist: Demon's Souls");
  });
});
