import { Injectable, computed, effect, signal } from '@angular/core';
import { FondoXmb, leerFondo } from './xmb-palette';

const CLAVE = 'ps3_fondo_v1';
const CLAVE_ONDA = 'ps3_onda_v1';
const CLAVE_MODO = 'ps3_modo_v1';

/** Oscuro (la PS3 de siempre), claro, o el que use el sistema. */
export type ModoTema = 'oscuro' | 'claro' | 'sistema';

/**
 * Tema del XMB elegido en Ajustes: color del fondo y si la onda se mueve.
 * Se guarda por dispositivo, igual que el tema de cada consola: no viaja con
 * la cuenta.
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  readonly fondo = signal<FondoXmb>(leerFondo(ThemeService.leer(CLAVE)));
  /** false: la onda queda quieta (ahorra batería en el celular) */
  readonly animada = signal(ThemeService.leer(CLAVE_ONDA) !== 'false');

  readonly modo = signal<ModoTema>(ThemeService.leerModo());
  /** lo que pide el sistema (se actualiza si cambia, por ejemplo al anochecer) */
  private readonly sistemaClaro = signal(ThemeService.consulta()?.matches ?? false);
  /** el modo que se ve de verdad */
  readonly claro = computed(() => (this.modo() === 'sistema' ? this.sistemaClaro() : this.modo() === 'claro'));

  constructor() {
    ThemeService.consulta()?.addEventListener('change', (e) => this.sistemaClaro.set(e.matches));
    // data-modo en <html>: global.scss cambia las variables de color con eso
    effect(() => {
      document.documentElement.dataset['modo'] = this.claro() ? 'claro' : 'oscuro';
      document.documentElement.style.colorScheme = this.claro() ? 'light' : 'dark';
    });
  }

  elegirModo(m: ModoTema): void {
    this.modo.set(m);
    ThemeService.guardar(CLAVE_MODO, m);
  }

  private static consulta(): MediaQueryList | null {
    return typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: light)') : null;
  }

  private static leerModo(): ModoTema {
    const v = ThemeService.leer(CLAVE_MODO);
    return v === 'claro' || v === 'sistema' ? v : 'oscuro';
  }

  elegir(fondo: FondoXmb): void {
    this.fondo.set(fondo);
    ThemeService.guardar(CLAVE, JSON.stringify(fondo));
  }

  animar(si: boolean): void {
    this.animada.set(si);
    ThemeService.guardar(CLAVE_ONDA, String(si));
  }

  private static leer(clave: string): string | null {
    try {
      return localStorage.getItem(clave);
    } catch {
      return null;
    }
  }

  private static guardar(clave: string, valor: string): void {
    try {
      localStorage.setItem(clave, valor);
    } catch {
      // sin almacenamiento (modo privado): vale para esta sesión
    }
  }
}
