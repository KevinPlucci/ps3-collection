import { Inject, Injectable } from '@nestjs/common';
import { CONFIG, Config } from '../config';

/**
 * Sesiones cerradas cuyo JWT de acceso todavía no venció. Sin esto, después
 * de cerrar sesión (o de cambiar la contraseña) el JWT seguía sirviendo hasta
 * 15 minutos. Vive en memoria: la API corre en una sola instancia y, si se
 * reinicia, lo peor es volver a esa ventana de minutos.
 */
@Injectable()
export class Revocadas {
  private readonly hasta = new Map<string, number>();

  constructor(@Inject(CONFIG) private readonly config: Config) {}

  agregar(sids: string[]): void {
    const vence = Date.now() + this.config.accessTtlMin * 60_000;
    for (const sid of sids) this.hasta.set(sid, vence);
    this.limpiar();
  }

  tiene(sid: string): boolean {
    const vence = this.hasta.get(sid);
    return vence !== undefined && vence > Date.now();
  }

  private limpiar(): void {
    const ahora = Date.now();
    for (const [sid, vence] of this.hasta) if (vence <= ahora) this.hasta.delete(sid);
  }
}
