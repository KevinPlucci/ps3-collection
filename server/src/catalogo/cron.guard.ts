import { CanActivate, ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { timingSafeEqual } from 'node:crypto';
import { CONFIG, Config } from '../config';
import { noAutorizado } from '../common/errores';

/** Solo el cron (con Authorization: Bearer CRON_SECRET). Sin CRON_SECRET configurado, nadie. */
@Injectable()
export class CronGuard implements CanActivate {
  constructor(@Inject(CONFIG) private readonly config: Config) {}

  canActivate(ctx: ExecutionContext): boolean {
    const esperado = this.config.cronSecret;
    const recibido = String(ctx.switchToHttp().getRequest().headers.authorization ?? '').replace(/^Bearer /, '');
    const a = Buffer.from(recibido);
    const b = Buffer.from(esperado ?? '');
    if (!esperado || a.length !== b.length || !timingSafeEqual(a, b)) {
      throw noAutorizado('cron', 'No autorizado.');
    }
    return true;
  }
}
