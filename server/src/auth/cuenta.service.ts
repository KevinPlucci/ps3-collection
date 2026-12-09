import { Injectable } from '@nestjs/common';
import { invalido } from '../common/errores';
import { ActualizarCuentaDto } from './dto';
import { hashPassword, passwordCorrecta } from './passwords';
import { SesionesService } from './sesiones.service';
import { UsuarioPublico, VistaUsuario } from './usuario-publico';
import { UsuariosRepo } from './usuarios.repo';

const PASSWORD_ACTUAL = () => invalido('password_actual', 'La contraseña actual no es correcta.');

/** La cuenta del usuario con sesión (Ajustes → Cuenta). */
@Injectable()
export class CuentaService {
  constructor(
    private readonly usuarios: UsuariosRepo,
    private readonly sesiones: SesionesService,
    private readonly vista: VistaUsuario,
  ) {}

  async ver(userId: string): Promise<UsuarioPublico> {
    return this.vista.de(await this.usuarios.deSesion(userId));
  }

  /** Token de PSN guardado, o null. */
  async npsso(userId: string): Promise<string | null> {
    return (await this.usuarios.deSesion(userId)).psnNpsso?.trim() || null;
  }

  async actualizar(userId: string, dto: ActualizarCuentaDto): Promise<UsuarioPublico> {
    const u = await this.usuarios.deSesion(userId);
    // el token de PSN sí se puede cambiar en la demo: es para probar la importación
    if (dto.firstName !== undefined || dto.lastName !== undefined) this.vista.noDemo(u);
    return this.vista.de(await this.usuarios.actualizar(userId, {
      ...(dto.firstName !== undefined && { firstName: dto.firstName }),
      ...(dto.lastName !== undefined && { lastName: dto.lastName || null }),
      ...(dto.psnNpsso !== undefined && { psnNpsso: dto.psnNpsso || null }),
    }));
  }

  /** Confirma la actual, cambia la contraseña y cierra las demás sesiones. */
  async cambiarPassword(userId: string, sid: string, actual: string, nueva: string): Promise<void> {
    const u = await this.usuarios.deSesion(userId);
    this.vista.noDemo(u);
    if (!(await passwordCorrecta(actual, u.passwordHash))) throw PASSWORD_ACTUAL();
    await this.usuarios.actualizar(userId, { passwordHash: await hashPassword(nueva) });
    await this.sesiones.cerrarTodas(userId, sid);
  }

  /** Borra la cuenta y, en cascada, todos sus datos. Las cuentas solo de Google no tienen contraseña que pedir. */
  async borrar(userId: string, password?: string): Promise<void> {
    const u = await this.usuarios.deSesion(userId);
    this.vista.noDemo(u, 'borrar');
    if (u.passwordHash && !(await passwordCorrecta(password ?? '', u.passwordHash))) throw PASSWORD_ACTUAL();
    // antes de borrar: así los JWT de acceso de todas sus sesiones dejan de servir ya
    await this.sesiones.cerrarTodas(userId);
    await this.usuarios.borrar(userId);
  }
}
