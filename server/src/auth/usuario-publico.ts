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
  psnNpsso: string | null;
  /** false en cuentas que solo entran con Google (no pueden cambiar contraseña) */
  tienePassword: boolean;
  esDemo: boolean;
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

  de(u: Usuario): UsuarioPublico {
    return {
      id: u.id, email: u.email, firstName: u.firstName, lastName: u.lastName,
      psnNpsso: u.psnNpsso, tienePassword: !!u.passwordHash, esDemo: this.esDemo(u),
    };
  }
}
