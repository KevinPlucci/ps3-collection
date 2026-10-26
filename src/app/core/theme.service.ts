import { Injectable, signal } from '@angular/core';
import { FondoXmb, leerFondo } from './xmb-palette';

const CLAVE = 'ps3_fondo_v1';
const CLAVE_ONDA = 'ps3_onda_v1';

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
