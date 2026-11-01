import { signal } from '@angular/core';
import { ComponentFixture, TestBed, fakeAsync, flushMicrotasks, tick } from '@angular/core/testing';
import { GameInfoService } from '../../../core/game-info.service';
import { Game } from '../../../core/models';
import { PsnError, PsnService } from '../../../core/psn.service';
import { provideSupabaseOffline } from '../../../testing/offline';
import { InfoCardComponent } from './info-card.component';

const GAME: Game = {
  t: 'Demon\'s Souls', k: 'demon s souls',
  eds: [{ id: 'BLUS30443', r: 'NTSC-U', y: 2009, c: 'US' }, { id: 'BLJS10050', r: 'NTSC-J', y: 2009, c: 'JA' }],
  search: 'demon s souls', years: [2009], regions: ['NTSC-U', 'NTSC-J'], minYear: 2009,
};

describe('InfoCardComponent (pestaña Información)', () => {
  let f: ComponentFixture<InfoCardComponent>;
  let psn: { progress: ReturnType<typeof signal>; forGame: jasmine.Spy; importAll: jasmine.Spy };
  const el = () => f.nativeElement as HTMLElement;
  const fact = (etiqueta: string) =>
    (Array.from(el().querySelectorAll('.fact')) as HTMLElement[]).find((x) => x.textContent?.includes(etiqueta))?.textContent ?? '';

  beforeEach(async () => {
    psn = {
      progress: signal(new Map()),
      forGame: jasmine.createSpy('forGame').and.returnValue(
        { progress: 29, earned: 13, total: 45, lastPlayed: '2026-08-20T21:15:00Z', psnTitle: 'Demon\'s Souls', gameKey: GAME.k }),
      importAll: jasmine.createSpy('importAll'),
    };
    TestBed.configureTestingModule({
      providers: [
        provideSupabaseOffline(),
        { provide: PsnService, useValue: psn },
        // sin red: Wikipedia contestaría otra cosa cada vez
        { provide: GameInfoService, useValue: { lookup: () => Promise.resolve({ extract: 'Juego de rol de acción.', url: 'https://es.wikipedia.org/wiki/x', lang: 'es' }) } },
      ],
    });
    f = TestBed.createComponent(InfoCardComponent);
    f.componentRef.setInput('game', GAME);
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();
  });

  it('muestra la ficha, el progreso de PSN y la fecha del último trofeo', () => {
    expect(fact('Ediciones')).toContain('2');
    expect(fact('Regiones')).toContain('América, Japón');
    expect(fact('Trofeos PSN')).toContain('29% (13/45)');
    expect(fact('Último trofeo')).toContain('20/8/2026');
    expect(el().querySelector('.desc')?.textContent).toContain('Juego de rol de acción.');
  });

  // fakeAsync: el mensaje se borra solo a los 4 s, y whenStable esperaría ese timer
  it('«Actualizar» refresca el progreso sin volver a agregar juegos a Míos', fakeAsync(() => {
    psn.importAll.and.resolveTo({ matched: 1, added: 0, psnGames: 1, unmatched: [] });
    (el().querySelector('.mini-btn') as HTMLButtonElement).click();
    flushMicrotasks();
    f.detectChanges();
    expect(psn.importAll).toHaveBeenCalledWith(jasmine.any(Array), { agregarAMios: false, trofeos: false });
    expect(el().textContent).toContain('actualizado ✓');
    tick(4000);
    f.detectChanges();
    expect(el().textContent).not.toContain('actualizado ✓');
  }));

  it('si PSN falla, muestra el motivo', fakeAsync(() => {
    psn.importAll.and.rejectWith(new PsnError('Primero vinculá tu cuenta PSN en Ajustes → Cuenta PSN.'));
    (el().querySelector('.mini-btn') as HTMLButtonElement).click();
    flushMicrotasks();
    f.detectChanges();
    expect(el().textContent).toContain('Primero vinculá tu cuenta PSN');
    tick(4000);
  }));
});
