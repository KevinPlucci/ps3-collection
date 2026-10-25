import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Edition } from '../../core/models';
import { CoverImgComponent, CoverQueue, CoverTicket } from './cover-img.component';

describe('CoverQueue', () => {
  const tickets: CoverTicket[] = [];
  const pedir = (darTurno: () => void = () => undefined): CoverTicket => {
    const t = CoverQueue.pedir(darTurno);
    tickets.push(t);
    return t;
  };
  afterEach(() => tickets.splice(0).forEach((t) => t.liberar()));

  it('da hasta MAX turnos de entrada y encola el resto', () => {
    let dados = 0;
    for (let i = 0; i < CoverQueue.MAX + 2; i++) pedir(() => dados++);
    expect(dados).toBe(CoverQueue.MAX);
    expect(CoverQueue.estado()).toEqual({ activos: CoverQueue.MAX, esperando: 2 });
  });

  it('al devolver un turno se lo da al primero de la fila', () => {
    const activos = Array.from({ length: CoverQueue.MAX }, () => pedir());
    let tocó = false;
    pedir(() => (tocó = true));
    activos[0].liberar();
    expect(tocó).toBeTrue();
  });

  it('quien deja la fila antes de su turno no ocupa lugar', () => {
    const activos = Array.from({ length: CoverQueue.MAX }, () => pedir());
    let tocó = false;
    pedir(() => (tocó = true)).liberar();
    expect(CoverQueue.estado().esperando).toBe(0);
    activos[0].liberar();
    expect(tocó).toBeFalse();
  });

  it('un turno que nunca termina se devuelve solo y no traba la cola', () => {
    jasmine.clock().install();
    try {
      // imágenes que jamás disparan load ni error (lo que antes trababa todo)
      for (let i = 0; i < CoverQueue.MAX; i++) pedir();
      let tocó = false;
      pedir(() => (tocó = true));
      jasmine.clock().tick(CoverQueue.TIMEOUT_MS - 1);
      expect(tocó).toBeFalse();
      jasmine.clock().tick(1);
      expect(tocó).toBeTrue();
    } finally {
      jasmine.clock().uninstall();
    }
  });

  it('devolver dos veces el mismo turno no libera lugares de más', () => {
    const t = pedir();
    t.liberar();
    t.liberar();
    expect(CoverQueue.estado().activos).toBe(0);
  });
});

/** IntersectionObserver de mentira: el test decide qué está a la vista. */
class FakeIO {
  static ultimo: FakeIO | null = null;
  private objetivo: Element | null = null;
  constructor(private readonly cb: IntersectionObserverCallback) {
    FakeIO.ultimo = this;
  }
  observe(el: Element): void { this.objetivo = el; }
  disconnect(): void { this.objetivo = null; }
  unobserve(): void { /* sin uso */ }
  takeRecords(): IntersectionObserverEntry[] { return []; }
  mostrar(visible: boolean): void {
    const entry = { isIntersecting: visible, target: this.objetivo } as IntersectionObserverEntry;
    this.cb([entry], this as unknown as IntersectionObserver);
  }
}

describe('CoverImgComponent', () => {
  const original = window.IntersectionObserver;
  const ed = (id: string, c?: string | 0): Edition => ({ id, r: 'NTSC-U', y: 2010, ...(c === undefined ? {} : { c }) });

  beforeEach(() => {
    (window as { IntersectionObserver: unknown }).IntersectionObserver = FakeIO;
    localStorage.removeItem('ps3_covers_v3');
  });
  afterEach(() => {
    window.IntersectionObserver = original;
    localStorage.removeItem('ps3_covers_v3');
  });

  function crear(edition: Edition, fallbacks: Edition[] = []): ComponentFixture<CoverImgComponent> {
    const f = TestBed.createComponent(CoverImgComponent);
    f.componentRef.setInput('edition', edition);
    f.componentRef.setInput('fallbacks', fallbacks);
    f.detectChanges();
    return f;
  }
  function verse(f: ComponentFixture<CoverImgComponent>, visible: boolean): void {
    FakeIO.ultimo!.mostrar(visible);
    f.detectChanges(); // corre el efecto de la vista y re-renderiza
  }
  const src = (f: ComponentFixture<CoverImgComponent>) =>
    (f.nativeElement as HTMLElement).querySelector('img')?.getAttribute('src') ?? null;

  it('no pide la carátula hasta que está a la vista', () => {
    const f = crear(ed('BLUS30610', 'US'));
    expect(src(f)).toBeNull();
    verse(f, true);
    expect(src(f)).toBe('/cover/US/BLUS30610.jpg');
    f.destroy();
  });

  it('sin arte propio hereda la de una edición hermana (Gran Turismo 6)', () => {
    const gt6 = ed('BCUS99247', 0);
    const f = crear(gt6, [gt6, ed('BCUS98296', 'US')]);
    verse(f, true);
    expect(src(f)).toBe('/cover/US/BCUS98296.jpg');
    f.destroy();
  });

  it('sin arte en ningún lado muestra la caja genérica sin pedir nada', () => {
    const f = crear(ed('BLJS93008', 0));
    verse(f, true);
    expect(src(f)).toBeNull();
    expect((f.nativeElement as HTMLElement).querySelector('.noimg')).not.toBeNull();
    f.destroy();
  });

  it('si se oculta antes de su turno deja la fila (regresión: Míos trabado detrás del catálogo)', () => {
    const ocupados = Array.from({ length: CoverQueue.MAX }, () => CoverQueue.pedir(() => undefined));
    try {
      const f = crear(ed('BLUS30610', 'US'));
      verse(f, true);
      expect(CoverQueue.estado().esperando).toBe(1);
      verse(f, false); // la pestaña pasó a display:none
      expect(CoverQueue.estado().esperando).toBe(0);
      expect(src(f)).toBeNull();
      f.destroy();
    } finally {
      ocupados.forEach((t) => t.liberar());
    }
  });

  it('al destruirse devuelve su turno', () => {
    const f = crear(ed('BLUS30610', 'US'));
    verse(f, true);
    expect(CoverQueue.estado().activos).toBe(1);
    f.destroy();
    expect(CoverQueue.estado().activos).toBe(0);
  });
});
