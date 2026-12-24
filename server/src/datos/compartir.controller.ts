import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Publico, Sesion, SesionActual } from '../auth/decoradores';
import { CompartirService } from './compartir.service';
import { CompartirDto } from './dto';

@Controller()
export class CompartirController {
  constructor(private readonly compartir: CompartirService) {}

  @Get('compartir')
  estado(@SesionActual() s: Sesion) {
    return this.compartir.estado(s.uid);
  }

  @Post('compartir') @HttpCode(200)
  cambiar(@SesionActual() s: Sesion, @Body() dto: CompartirDto) {
    return this.compartir.cambiar(s.uid, dto);
  }

  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Publico() @Get('publico/coleccion/:token')
  publica(@Param('token') token: string) {
    return this.compartir.publica(token);
  }
}
