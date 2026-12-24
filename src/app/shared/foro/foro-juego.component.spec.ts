import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { ToastController } from '@ionic/angular';
import { ApiService, ErrorApi } from '../../core/api/api.service';
import { AuthService } from '../../core/auth.service';
import { ForoJuego, ForoService } from '../../core/foro.service';
import { Game } from '../../core/models';
import { hasta } from '../../testing/fake-api';
import { ForoJuegoComponent } from './foro-juego.component';

const GAME = { k: 'far cry 3', t: 'Far Cry 3', eds: [] } as unknown as Game;
const VACIO: ForoJuego = { cantidad: 0, promedio: null, porPagina: 20, mia: null, resenas: [] };
const AJENA: ForoJuego = {
  ...VACIO, cantidad: 1, promedio: 9,
  resenas: [{ id: 'r1', juego: GAME.k, autor: 'Ana P.', mia: false, puntaje: 9, texto: '<b>Buenísimo</b>', creada: '2026-12-01T00:00:00Z', editada: null, respuestas: [] }],
};

describe('ForoJuegoComponent', () => {
  let f: ComponentFixture<ForoJuegoComponent>;
  let foro: { delJuego: ReturnType<typeof vi.fn>; resenar: ReturnType<typeof vi.fn>; editar: ReturnType<typeof vi.fn> };
  const avisos: string[] = [];

  async function abrir(datos: ForoJuego, demo = false) {
    avisos.length = 0;
    foro = { delJuego: vi.fn(async () => datos), resenar: vi.fn(async () => ({ id: 'n' })), editar: vi.fn(async () => undefined) };
    TestBed.configureTestingModule({
      imports: [ForoJuegoComponent],
      providers: [
        { provide: ApiService, useValue: { configurada: true } },
        { provide: AuthService, useValue: { esDemo: signal(demo) } },
        { provide: ForoService, useValue: foro },
        { provide: ToastController, useValue: { create: async (o: { message: string }) => { avisos.push(o.message); return { present: async () => undefined }; } } },
      ],
    });
    f = TestBed.createComponent(ForoJuegoComponent);
    f.componentRef.setInput('game', GAME);
    f.detectChanges();
    await hasta(() => { f.detectChanges(); return !!el('.resumen'); });
  }
  const el = <T extends HTMLElement>(s: string) => f.nativeElement.querySelector(s) as T | null;
  const boton = (texto: string) => ([...f.nativeElement.querySelectorAll('button')] as HTMLButtonElement[]).find((b) => b.textContent!.includes(texto));
  const enviar = () => { el('form')!.dispatchEvent(new Event('submit', { cancelable: true })); };

  it('muestra las reseñas como texto (sin interpretar HTML) y el promedio', async () => {
    await abrir(AJENA);
    expect(el('.nota')!.textContent).toContain('9');
    expect(el('.resena .texto')!.textContent).toBe('<b>Buenísimo</b>');
    expect(el('.resena .texto b')).toBeNull();
  });

  it('pide puntaje y texto antes de publicar', async () => {
    await abrir(VACIO);
    boton('Escribir una reseña')!.click();
    f.detectChanges();
    enviar();
    await hasta(() => avisos.length === 1);
    expect(avisos[0]).toContain('puntaje');
    expect(foro.resenar).not.toHaveBeenCalled();
    (el('.puntajes label:nth-child(8) input') as HTMLInputElement).dispatchEvent(new Event('change'));
    const area = el<HTMLTextAreaElement>('#textoResena')!;
    area.value = ' Muy bueno ';
    area.dispatchEvent(new Event('input'));
    enviar();
    await hasta(() => foro.resenar.mock.calls.length === 1);
    expect(foro.resenar).toHaveBeenCalledWith('far cry 3', 8, 'Muy bueno');
  });

  it('si ya escribiste, edita la tuya; si falla, lo escrito no se pierde', async () => {
    await abrir({ ...VACIO, cantidad: 1, promedio: 7, mia: { id: 'm1', puntaje: 7, texto: 'Bien', oculta: false } });
    boton('Editar mi reseña')!.click();
    f.detectChanges();
    foro.editar.mockRejectedValueOnce(new ErrorApi(0, 'sin_red', 'Sin conexión'));
    enviar();
    await hasta(() => avisos.length === 1);
    f.detectChanges();
    expect(foro.editar).toHaveBeenCalledWith('m1', 'Bien', 7);
    expect(el<HTMLTextAreaElement>('#textoResena')!.value).toBe('Bien');
  });

  it('la cuenta demo lee pero no escribe', async () => {
    await abrir(AJENA, true);
    expect(boton('Escribir una reseña')).toBeUndefined();
    expect(boton('Responder')).toBeUndefined();
    expect(boton('Reportar')).toBeUndefined();
  });
});
