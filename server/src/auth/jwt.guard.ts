import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { noAutorizado } from '../common/errores';
import { ES_PUBLICO, Sesion } from './decoradores';
import { Revocadas } from './revocadas';

export const TIPO_ACCESO = 'acceso';

/**
 * Guard global: toda ruta pide un JWT de acceso válido en
 * Authorization: Bearer …, salvo las marcadas con @Publico().
 * Reemplaza a la RLS de Supabase: los services filtran por sesion.uid.
 */
@Injectable()
export class JwtGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly revocadas: Revocadas,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const publico = this.reflector.getAllAndOverride<boolean>(ES_PUBLICO, [ctx.getHandler(), ctx.getClass()]);
    if (publico) return true;

    const req = ctx.switchToHttp().getRequest();
    const [tipo, token] = String(req.headers.authorization ?? '').split(' ');
    if (tipo !== 'Bearer' || !token) throw noAutorizado('sin_sesion', 'Iniciá sesión primero.');
    try {
      const p = await this.jwt.verifyAsync<{ typ?: string; sub: string; email: string; sid: string }>(token);
      // otros JWT firmados con la misma clave (el state de Google) no son sesiones
      if (p.typ !== TIPO_ACCESO || !p.sub || !p.sid) throw new Error('no es un token de acceso');
      // la sesión se cerró (logout, cambio de contraseña, borrar la cuenta)
      if (this.revocadas.tiene(p.sid)) throw new Error('sesión cerrada');
      req.sesion = { uid: p.sub, email: p.email, sid: p.sid } satisfies Sesion;
      return true;
    } catch {
      throw noAutorizado('token_vencido', 'La sesión venció: volvé a iniciar sesión.');
    }
  }
}
