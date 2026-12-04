import { Controller, Get, Header, HttpCode, ParseIntPipe, Post, Query, UseGuards } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { Publico } from '../auth/decoradores';
import { CatalogoService } from './catalogo.service';
import { CronGuard } from './cron.guard';
import { PreciosService } from './precios.service';

@Controller('catalogo')
export class CatalogoController {
  constructor(
    private readonly catalogo: CatalogoService,
    private readonly precios: PreciosService,
  ) {}

  /** Precios de referencia (PriceCharting): públicos. */
  @Publico() @Get('precios') @Header('Cache-Control', 'public, max-age=3600')
  verPrecios() {
    return this.catalogo.precios();
  }

  /** Lo llama el cron (GitHub Actions) con CRON_SECRET: actualiza un lote de precios. */
  @Publico() @UseGuards(CronGuard) @SkipThrottle()
  @Post('precios/actualizar') @HttpCode(200)
  actualizarPrecios(@Query('lote', new ParseIntPipe({ optional: true })) lote = 100) {
    return this.precios.actualizar(Math.min(Math.max(lote, 1), 500));
  }
}
