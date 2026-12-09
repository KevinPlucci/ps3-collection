import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ErrorApi } from '../common/errores';
import { CONFIG, Config } from '../config';

/** Fallos de contraseña permitidos por email en la ventana. */
const MAX_FALLOS = 10;
const VENTANA_MS = 15 * 60_000;

/**
 * Límite de intentos de login por cuenta. El límite por IP no alcanza contra
 * quien prueba contraseñas desde muchas IPs contra un mismo email. Cuenta
 * también los emails que no existen, así la respuesta no dice si hay cuenta.
 * Frena solo el login con contraseña: Google y «olvidé mi contraseña» siguen
 * andando, y recuperar la contraseña lo reinicia. En memoria (una instancia).
 */
@Injectable()
export class IntentosLogin {
  private readonly fallos = new Map<string, { n: number; desde: number }>();

  constructor(@Inject(CONFIG) private readonly config: Config) {}

  /** Error si el email ya gastó sus intentos. */
  revisar(email: string): void {
    if (!this.config.limites) return;
    const f = this.vigente(email);
    if (f && f.n >= MAX_FALLOS) {
      const minutos = Math.ceil((f.desde + VENTANA_MS - Date.now()) / 60_000);
      throw new ErrorApi(HttpStatus.TOO_MANY_REQUESTS, 'cuenta_frenada',
        `Demasiados intentos con este email. Esperá ${minutos} minuto${minutos === 1 ? '' : 's'} o recuperá la contraseña.`);
    }
  }

  fallo(email: string): void {
    if (!this.config.limites) return;
    const f = this.vigente(email);
    this.fallos.set(email, f ? { ...f, n: f.n + 1 } : { n: 1, desde: Date.now() });
    if (this.fallos.size > 10_000) this.limpiar();
  }

  reiniciar(email: string): void {
    this.fallos.delete(email);
  }

  private vigente(email: string) {
    const f = this.fallos.get(email);
    return f && Date.now() - f.desde < VENTANA_MS ? f : undefined;
  }

  private limpiar(): void {
    for (const [email, f] of this.fallos) if (Date.now() - f.desde >= VENTANA_MS) this.fallos.delete(email);
  }
}
