import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthService } from './auth.service';
import { HistorialEscaneosService, MAX_HISTORIAL } from './historial-escaneos.service';
import { ResultadoUpc, UpcService } from './upc.service';

const LS = ['ps3_historial_escaneos_v1', 'ps3_historial_escaneos_last_uid'];
// códigos con dígito verificador válido
const GT5 = '0711719176527';
const GOW = '0711719102380';
const UNC = '0711719140306';

describe('HistorialEscaneosService (historial y cola sin red del escáner)', () => {
  let respuestas: Record<string, ResultadoUpc>;
  let consultas: string[];

  function crear(): HistorialEscaneosService {
    localStorage.setItem('ps3_historial_escaneos_last_uid', 'u1');
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { ready: signal(true), user: signal({ id: 'u1' }) } },
        {
          provide: UpcService,
          useValue: {
            consultar: async (c: string) => {
              consultas.push(c);
              return respuestas[c] ?? { tipo: 'error' };
            },
          },
        },
      ],
    });
    const h = TestBed.inject(HistorialEscaneosService);
    TestBed.tick();
    return h;
  }
  const producto = (titulo: string): ResultadoUpc =>
    ({ tipo: 'producto', producto: { titulo, marca: null, imagen: null, ofertas: [] } } as unknown as ResultadoUpc);

  beforeEach(() => {
    LS.forEach((k) => localStorage.removeItem(k));
    respuestas = {};
    consultas = [];
  });
  afterEach(() => LS.forEach((k) => localStorage.removeItem(k)));

  it('lo último arriba, sin repetir, y con tope', () => {
    const h = crear();
    h.registrar(GT5);
    h.registrar(GOW);
    h.registrar(GT5);
    expect(h.items().map((e) => e.code)).toEqual([GT5, GOW]);
    for (let i = 0; i < MAX_HISTORIAL + 5; i++) h.registrar(String(10000000 + i));
    expect(h.items()).toHaveLength(MAX_HISTORIAL);
  });

  it('sin red: queda pendiente y, al volver, se consulta del más viejo al más nuevo', async () => {
    const h = crear();
    h.registrar(GT5);
    h.marcar(GT5, { estado: 'pendiente' });
    h.registrar(GOW);
    h.marcar(GOW, { estado: 'pendiente' });
    expect(h.pendientes()).toBe(2);

    respuestas[GT5] = producto('Gran Turismo 5 PS3');
    respuestas[GOW] = producto('God of War III');
    expect(await h.reintentar()).toBe(2);
    expect(consultas).toEqual([GT5, GOW]);
    expect(h.pendientes()).toBe(0);
    expect(h.items().find((e) => e.code === GT5)?.sugerencia).toBe('Gran Turismo 5 PS3');
  });

  it('corta en el primer error o con el cupo agotado: lo demás sigue pendiente', async () => {
    const h = crear();
    for (const c of [GT5, GOW, UNC]) {
      h.registrar(c);
      h.marcar(c, { estado: 'pendiente' });
    }
    respuestas[GT5] = producto('Gran Turismo 5');
    respuestas[GOW] = { tipo: 'limite', libre: null };
    expect(await h.reintentar()).toBe(1);
    expect(consultas).toEqual([GT5, GOW]);
    expect(h.pendientes()).toBe(2);
  });

  it('se guarda en el dispositivo y descarta lo que no es un código', () => {
    localStorage.setItem('ps3_historial_escaneos_v1', JSON.stringify([
      { code: GT5, at: '2026-12-09T10:00:00Z', estado: 'pendiente' },
      { code: 'abc', at: '2026-12-09T10:00:00Z', estado: 'consultado' },
      { code: GOW, at: 'ayer', estado: 'consultado' },
      { code: UNC, at: '2026-12-09T11:00:00Z', estado: 'raro', sugerencia: 42 },
    ]));
    const h = crear();
    expect(h.items()).toEqual([
      { code: GT5, at: '2026-12-09T10:00:00Z', estado: 'pendiente' },
      { code: UNC, at: '2026-12-09T11:00:00Z', estado: 'consultado' },
    ]);
  });

  it('otra cuenta en el dispositivo no ve el historial', () => {
    localStorage.setItem('ps3_historial_escaneos_v1', JSON.stringify([{ code: GT5, at: '2026-12-09T10:00:00Z', estado: 'consultado' }]));
    localStorage.setItem('ps3_historial_escaneos_last_uid', 'otra');
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { ready: signal(true), user: signal({ id: 'u1' }) } },
        { provide: UpcService, useValue: { consultar: async () => ({ tipo: 'error' }) } },
      ],
    });
    const h = TestBed.inject(HistorialEscaneosService);
    TestBed.tick();
    expect(h.items()).toEqual([]);
  });
});
