import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ModalController } from '@ionic/angular/standalone';
import { ChecklistService } from '../../core/checklist.service';
import { GameInfoService } from '../../core/game-info.service';
import { Game } from '../../core/models';
import { PsnService } from '../../core/psn.service';
import { provideSupabaseOffline } from '../../testing/offline';
import { GameDetailModalComponent } from './game-detail-modal.component';

const GAME: Game = {
  t: 'Nier', k: 'nier', eds: [{ id: 'BLES00826', r: 'PAL', y: 2010, c: 'EN' }],
  search: 'nier', years: [2010], regions: ['PAL'], minYear: 2010,
};
const LS = ['ps3_checklists_v1', 'ps3_checklists_last_uid', 'ps3_checklists_pendientes_v1'];

describe('GameDetailModalComponent (las 3 tarjetas)', () => {
  let f: ComponentFixture<GameDetailModalComponent>;
  const el = () => f.nativeElement as HTMLElement;
  const selectores = () => Array.from(el().querySelectorAll('.sel-card')) as HTMLButtonElement[];

  let modal: { create: jasmine.Spy; dismiss: jasmine.Spy };

  beforeEach(() => {
    LS.forEach((k) => localStorage.removeItem(k));
    modal = {
      create: jasmine.createSpy('create').and.resolveTo({ present: () => Promise.resolve() }),
      dismiss: jasmine.createSpy('dismiss').and.resolveTo(true),
    };
    TestBed.configureTestingModule({
      providers: [
        provideSupabaseOffline(),
        { provide: ModalController, useValue: modal },
        { provide: PsnService, useValue: { progress: signal(new Map()), forGame: () => undefined, importAll: () => Promise.resolve() } },
        { provide: GameInfoService, useValue: { lookup: () => Promise.resolve(null) } },
      ],
    });
    const checklist = TestBed.inject(ChecklistService);
    checklist.addMany(GAME.k, 'trophy', [{ title: 'A', opts: { done: true } }, { title: 'B' }, { title: 'C' }]);
    checklist.addMany(GAME.k, 'progress', [{ title: 'Final A', opts: { done: true } }, { title: 'Final B' }]);
    f = TestBed.createComponent(GameDetailModalComponent);
    f.componentRef.setInput('game', GAME);
    f.detectChanges();
  });
  afterEach(() => LS.forEach((k) => localStorage.removeItem(k)));

  it('abre en Información y los selectores muestran los contadores', () => {
    expect(el().querySelector('app-info-card')).not.toBeNull();
    expect(selectores()[0].classList).toContain('on');
    expect(selectores()[1].textContent).toContain('1/3');
    expect(selectores()[2].textContent).toContain('50%');
  });

  it('cambia de tarjeta con los selectores', () => {
    selectores()[1].click();
    f.detectChanges();
    expect(el().querySelector('app-trophy-card')).not.toBeNull();
    expect(el().querySelector('app-info-card')).toBeNull();
    selectores()[2].click();
    f.detectChanges();
    expect(el().querySelector('app-progress-card')).not.toBeNull();
    expect(selectores()[2].classList).toContain('on');
  });

  it('los contadores siguen lo que se tilda en las tarjetas', () => {
    TestBed.inject(ChecklistService).toggle(TestBed.inject(ChecklistService).forGame(GAME.k, 'trophy')[1].id);
    f.detectChanges();
    expect(selectores()[1].textContent).toContain('2/3');
  });

  it('el botón de cerrar tiene nombre accesible y cierra el modal', async () => {
    const cerrar = el().querySelector('ion-header ion-icon[name="close"]')!.closest('ion-button') as HTMLElement;
    await f.whenStable();
    // Ionic pasa el aria-label del host al botón nativo de su shadow DOM
    const etiqueta = cerrar.getAttribute('aria-label') ?? cerrar.shadowRoot?.querySelector('button')?.getAttribute('aria-label');
    expect(etiqueta).toBe('Cerrar');
    cerrar.click();
    expect(modal.dismiss).toHaveBeenCalled();
  });

  it('«Ver ediciones» de la ficha abre el modal de ediciones del mismo juego', async () => {
    (Array.from(el().querySelectorAll('app-info-card .pill')) as HTMLElement[])
      .find((b) => b.textContent?.includes('Ver ediciones'))!.click();
    await f.whenStable();
    expect(modal.create).toHaveBeenCalledWith(jasmine.objectContaining({ componentProps: { game: GAME } }));
  });
});
