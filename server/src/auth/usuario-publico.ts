import { Inject, Injectable } from '@nestjs/common';
import { CONFIG, Config } from '../config';
import { prohibido } from '../common/errores';
import type { Usuario } from './usuarios.repo';

/** Lo que el front ve de la cuenta (nunca el hash ni el id de Google). */
export interface UsuarioPublico {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  /**
   * Si hay token de PSN guardado. El token en sí no sale nunca de la API: da
   * acceso a la cuenta de Sony, y el front solo necesita saber si existe.
   */
  psnVinculado: boolean;
  /** false en cuentas que solo entran con Google (no pueden cambiar contraseña) */
  tienePassword: boolean;
  esDemo: boolean;
  /** ve el panel de Administración (la API lo vuelve a verificar en cada pedido) */
  esAdmin: boolean;
}

/** Arma la vista pública del usuario y conoce la regla de la cuenta demo. */
@Injectable()
export class VistaUsuario {
  constructor(@Inject(CONFIG) private readonly config: Config) {}

  esDemo(u: Pick<Usuario, 'email'>): boolean {
    return !!this.config.demoEmail && u.email === this.config.demoEmail;
  }

  /** La cuenta demo la comparte todo el que prueba la app: no se cambia ni se borra. */
  noDemo(u: Pick<Usuario, 'email'>, accion = 'modificar'): void {
    if (this.esDemo(u)) throw prohibido('cuenta_demo', `La cuenta demo no se puede ${accion}.`);
  }

  /** Por rol o por ADMIN_EMAILS (con el email confirmado). La demo nunca: su contraseña es pública. */
  esAdmin(u: Pick<Usuario, 'email' | 'role' | 'emailConfirmedAt'>): boolean {
    return !this.esDemo(u) && (u.role === 'admin' || this.adminFijo(u));
  }

  /** Administrador por configuración: el panel no le puede sacar el rol ni suspenderlo. */
  adminFijo(u: Pick<Usuario, 'email' | 'emailConfirmedAt'>): boolean {
    return !!u.emailConfirmedAt && this.config.adminEmails.includes(u.email);
  }

  de(u: Usuario): UsuarioPublico {
    return {
      id: u.id, email: u.email, firstName: u.firstName, lastName: u.lastName,
      psnVinculado: !this.esDemo(u) && !!u.psnNpsso?.trim(), tienePassword: !!u.passwordHash, esDemo: this.esDemo(u),
      esAdmin: this.esAdmin(u),
    };
  }
}
