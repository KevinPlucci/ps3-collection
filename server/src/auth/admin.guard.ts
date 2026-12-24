import { applyDecorators, CanActivate, ExecutionContext, Injectable, UseGuards } from '@nestjs/common';
import { prohibido } from '../common/errores';
import type { Sesion } from './decoradores';
import { VistaUsuario } from './usuario-publico';
import { UsuariosRepo } from './usuarios.repo';

/**
 * Corre después de JwtGuard (que es global). Mira la base en cada pedido y no
 * el JWT: sacarle el rol a alguien vale al instante, no cuando venza su token.
 */
@Injectable()
export class AdminGuard implements CanActivate {
  constructor(private readonly usuarios: UsuariosRepo, private readonly vista: VistaUsuario) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const { uid } = ctx.switchToHttp().getRequest().sesion as Sesion;
    if (!this.vista.esAdmin(await this.usuarios.deSesion(uid))) {
      throw prohibido('solo_admin', 'Esta sección es solo para administradores.');
    }
    return true;
  }
}

/** Todo el controller (o la ruta) es solo para administradores. */
export const SoloAdmin = () => applyDecorators(UseGuards(AdminGuard));
