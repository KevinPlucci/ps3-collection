import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ChecklistService } from '../../../core/checklist.service';
import { Game } from '../../../core/models';
import { PsnError, PsnService } from '../../../core/psn.service';
import { provideSupabaseOffline } from '../../../testing/offline';
import { TrophyCardComponent } from './trophy-card.component';

const GAME: Game = {
  t: 'Gran Turismo 6', k: 'gran turismo 6', eds: [{ id: 'BCUS99247', r: 'NTSC-U', y: 2013 }],
  search: 'gran turismo 6', years: [2013], regions: ['NTSC-U'], minYear: 2013,
};
const LS = ['ps3_checklists_v1', 'ps3_checklists_last_uid', 'ps3_checklists_pendientes_v1'];

describe('TrophyCardComponent (pestaña Trofeos)', () => {
  let f: ComponentFixture<TrophyCardComponent>;
  let psn: { forGame: jasmine.Spy; importTrophies: jasmine.Spy; progress: () => Map<string, unknown> };
  const el = () => f.nativeElement as HTMLElement;
  const filas = () => Array.from(el().querySelectorAll('.tro-row')) as HTMLElement[];
  const texto = (sel: string) => el().querySelector(sel)?.textContent?.trim() ?? '';
  const buscar = (q: string) => {
    const input = el().querySelector('.tro-search input') as HTMLInputElement;
    input.value = q;
    input.dispatchEvent(new Event('input'));
    f.detectChanges();
  };

  beforeEach(() => {
    LS.forEach((k) => localStorage.removeItem(k));
    psn = {
      forGame: jasmine.createSpy('forGame').and.returnValue({ progress: 29, earned: 1, total: 3 }),
      importTrophies: jasmine.createSpy('importTrophies'),
      progress: () => new Map(),
    };
    TestBed.configureTestingModule({ providers: [provideSupabaseOffline(), { provide: PsnService, useValue: psn }] });
    TestBed.inject(ChecklistService).addMany(GAME.k, 'trophy', [
      { title: 'Leyenda de las pistas', opts: { category: 'platino', detail: 'Todos los trofeos', iconUrl: 'https://psn/p.png' } },
      { title: 'Primera carrera', opts: { category: 'bronce', done: true, detail: 'Ganá una carrera' } },
      { title: 'Secreto del circuito', opts: { category: 'oro', hidden: true } },
    ]);
    f = TestBed.createComponent(TrophyCardComponent);
    f.componentRef.setInput('game', GAME);
    f.detectChanges();
  });
  afterEach(() => LS.forEach((k) => localStorage.removeItem(k)));

  it('lista los trofeos con su estado, ícono y el progreso de la cuenta', () => {
    expect(filas().length).toBe(3);
    expect(texto('.bar-line')).toContain('1/3 desbloqueados');
    expect(texto('.import-ok')).toContain('29%');
    const plat = filas()[0];
    expect((plat.querySelector('img.tro-icon') as HTMLImageElement).src).toBe('https://psn/p.png');
    expect(plat.querySelector('.tro-earned')?.textContent).toContain('❌');
    expect(filas()[1].querySelector('.tro-earned')?.textContent).toContain('✅');
  });

  it('un trofeo oculto sin desbloquear no revela su nombre', () => {
    const oculto = filas()[2];
    expect(oculto.textContent).toContain('Trofeo oculto');
    expect(oculto.textContent).not.toContain('Secreto del circuito');
    expect(oculto.querySelector('.qmark')?.textContent?.trim()).toBe('?');
  });

  it('el filtro por tipo muestra cuántos hay de cada uno y filtra', () => {
    const botones = Array.from(el().querySelectorAll('.tro-filter button')) as HTMLButtonElement[];
    expect(botones.map((b) => b.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      'Todos', 'platino (1)', 'oro (1)', 'plata (0)', 'bronce (1)',
    ]);
    botones[2].click();
    f.detectChanges();
    expect(filas().length).toBe(1);
    expect(filas()[0].textContent).toContain('Trofeo oculto');
  });

  it('la búsqueda mira nombre y descripción, pero no el nombre de un oculto', () => {
    buscar('carrera');
    expect(filas().map((r) => r.querySelector('.tro-name')?.childNodes[0].textContent?.trim())).toEqual(['Primera carrera']);
    buscar('todos los');
    expect(filas().length).toBe(1);
    buscar('secreto');
    expect(filas().length).toBe(0);
    expect(texto('.empty-search')).toContain('«secreto»');
    buscar('oculto');
    expect(filas().length).toBe(1);
  });

  it('tocar un trofeo no lo marca: el estado lo define PSN', () => {
    filas()[0].click();
    filas()[1].click();
    f.detectChanges();
    expect(texto('.bar-line')).toContain('1/3 desbloqueados');
    expect(texto('.fijos')).toContain('no se agregan, quitan ni marcan a mano');
    expect(texto('.row .pill')).toContain('Sincronizar con PSN');
  });

  it('el resumen cuenta también lo que se quitó por no estar en PSN', () => {
    expect(TrophyCardComponent.resumen(0, 0, 0)).toBe('Ya estaba todo al día con tu cuenta PSN.');
    expect(TrophyCardComponent.resumen(0, 1, 2)).toBe('✓ 1 trofeo actualizado con tu progreso de PSN. Se quitaron 2 que no están en PSN.');
    expect(TrophyCardComponent.resumen(0, 0, 1)).toBe('✓ Se quitó 1 que no está en PSN.');
  });

  it('«Importar de PSN» llama al servicio y resume lo que pasó', async () => {
    psn.importTrophies.and.resolveTo({ added: 2, updated: 1, total: 3 });
    (el().querySelector('.row .pill') as HTMLButtonElement).click();
    await f.whenStable();
    f.detectChanges();
    expect(psn.importTrophies).toHaveBeenCalledWith(GAME);
    expect(el().textContent).toContain('✓ 2 trofeos nuevos y 1 actualizado con tu progreso de PSN.');
  });

  it('si PSN falla, muestra el mensaje y vuelve a habilitar el botón', async () => {
    psn.importTrophies.and.rejectWith(new PsnError('Tu token de PSN venció'));
    const boton = el().querySelector('.row .pill') as HTMLButtonElement;
    boton.click();
    await f.whenStable();
    f.detectChanges();
    expect(el().textContent).toContain('Tu token de PSN venció');
    expect(boton.disabled).toBeFalse();
  });

  it('el resumen distingue nuevos, actualizados y al día', () => {
    expect(TrophyCardComponent.resumen(51, 0)).toBe('✓ 51 trofeos importados con tu progreso real de PSN.');
    expect(TrophyCardComponent.resumen(1, 0)).toBe('✓ 1 trofeo importado con tu progreso real de PSN.');
    expect(TrophyCardComponent.resumen(0, 3)).toBe('✓ 3 trofeos actualizados con tu progreso de PSN.');
    expect(TrophyCardComponent.resumen(0, 0)).toBe('Ya estaba todo al día con tu cuenta PSN.');
  });
});
