import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Sesion, SesionActual } from '../auth/decoradores';
import { EditarDto, ForoJuegoDto, PaginaDto, ReporteDto, ResenaDto, TextoDto } from './dto';
import { ForoService } from './foro.service';

/** contra el spam: escribir tiene un límite mucho más bajo que leer */
const Escritura = () => Throttle({ default: { limit: 10, ttl: 60_000 } });

@Controller('foro')
export class ForoController {
  constructor(private readonly foro: ForoService) {}

  @Get()
  delJuego(@SesionActual() s: Sesion, @Query() q: ForoJuegoDto) {
    return this.foro.delJuego(s.uid, q.juego, q.pagina);
  }

  @Get('recientes')
  recientes(@SesionActual() s: Sesion, @Query() q: PaginaDto) {
    return this.foro.recientes(s.uid, q.pagina);
  }

  @Escritura() @Post('resenas')
  resenar(@SesionActual() s: Sesion, @Body() dto: ResenaDto) {
    return this.foro.resenar(s.uid, dto);
  }

  @Escritura() @Post('resenas/:id/respuestas')
  responder(@SesionActual() s: Sesion, @Param('id', ParseUUIDPipe) id: string, @Body() dto: TextoDto) {
    return this.foro.responder(s.uid, id, dto.texto);
  }

  @Escritura() @Patch('publicaciones/:id') @HttpCode(204)
  async editar(@SesionActual() s: Sesion, @Param('id', ParseUUIDPipe) id: string, @Body() dto: EditarDto) {
    await this.foro.editar(s.uid, id, dto);
  }

  @Post('publicaciones/:id/borrar') @HttpCode(204)
  async borrar(@SesionActual() s: Sesion, @Param('id', ParseUUIDPipe) id: string) {
    await this.foro.borrar(s.uid, id);
  }

  @Escritura() @Post('publicaciones/:id/reportar') @HttpCode(204)
  async reportar(@SesionActual() s: Sesion, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReporteDto) {
    await this.foro.reportar(s.uid, id, dto.motivo);
  }
}
