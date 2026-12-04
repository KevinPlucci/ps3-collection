import { Body, Controller, Get, HttpCode, Patch, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { CuentaService } from './cuenta.service';
import { Sesion, SesionActual } from './decoradores';
import { ActualizarCuentaDto, BorrarCuentaDto, CambioPasswordDto } from './dto';

/** La cuenta del usuario de la sesión (Ajustes → Cuenta). */
@Controller('cuenta')
export class CuentaController {
  constructor(private readonly cuenta: CuentaService) {}

  @Get()
  ver(@SesionActual() s: Sesion) {
    return this.cuenta.ver(s.uid);
  }

  /** Nombre, apellido y token de PSN. */
  @Patch()
  actualizar(@SesionActual() s: Sesion, @Body() dto: ActualizarCuentaDto) {
    return this.cuenta.actualizar(s.uid, dto);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('password') @HttpCode(204)
  async cambiarPassword(@SesionActual() s: Sesion, @Body() dto: CambioPasswordDto) {
    await this.cuenta.cambiarPassword(s.uid, s.sid, dto.actual, dto.nueva);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('borrar') @HttpCode(204)
  async borrar(@SesionActual() s: Sesion, @Body() dto: BorrarCuentaDto) {
    await this.cuenta.borrar(s.uid, dto.password);
  }
}
