import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Game } from '../../../core/models';
import { provideSupabaseOffline } from '../../../testing/offline';
import { ProgressCardComponent } from './progress-card.component';

const GAME: Game = {
  t: 'Nier', k: 'nier', eds: [{ id: 'BLES00826', r: 'PAL', y: 2010 }],
  search: 'nier', years: [2010], regions: ['PAL'], minYear: 2010,
};
const LS = ['ps3_checklists_v1', 'ps3_checklists_last_uid', 'ps3_checklists_pendientes_v1'];

describe('ProgressCardComponent (pestaña Porcentaje)', () => {
  let f: ComponentFixture<ProgressCardComponent>;
  const el = () => f.nativeElement as HTMLElement;
  const items = () => Array.from(el().querySelectorAll('label.check')) as HTMLElement[];
  function agregar(titulo: string, categoria: string) {
    (el().querySelector('select') as HTMLSelectElement).value = categoria;
    (el().querySelector('input[name="descripcionItem"]') as HTMLInputElement).value = titulo;
    (el().querySelector('form.add') as HTMLFormElement).dispatchEvent(new Event('submit'));
    f.detectChanges();
  }

  beforeEach(() => {
    LS.forEach((k) => localStorage.removeItem(k));
    TestBed.configureTestingModule({ providers: [provideSupabaseOffline()] });
    f = TestBed.createComponent(ProgressCardComponent);
    f.componentRef.setInput('game', GAME);
    f.detectChanges();
  });
  afterEach(() => LS.forEach((k) => localStorage.removeItem(k)));

  it('sin items muestra la explicación', () => {
    expect(el().textContent).toContain('Armá el checklist para el 100%');
  });

  it('agrega items con su tipo y limpia el campo', () => {
    agregar('Final A', 'principal');
    agregar('Todas las armas', 'objeto');
    expect(items().map((i) => i.querySelector('.t')?.textContent)).toEqual(['Final A', 'Todas las armas']);
    expect(items()[1].querySelector('.cat')?.textContent).toBe('💎');
    expect((el().querySelector('input[name="descripcionItem"]') as HTMLInputElement).value).toBe('');
  });

  it('un título vacío no agrega nada', () => {
    agregar('   ', 'principal');
    expect(items().length).toBe(0);
  });

  it('tildar actualiza el porcentaje y borrar quita el item', () => {
    agregar('Final A', 'principal');
    agregar('Final B', 'principal');
    (items()[0].querySelector('input[type="checkbox"]') as HTMLInputElement).dispatchEvent(new Event('change'));
    f.detectChanges();
    expect(el().querySelector('.bar-line')?.textContent).toContain('50%');
    expect(items()[0].classList).toContain('done');
    (items()[1].querySelector('button.del') as HTMLButtonElement).click();
    f.detectChanges();
    expect(items().length).toBe(1);
    expect(el().querySelector('.bar-line')?.textContent).toContain('100%');
  });
});
