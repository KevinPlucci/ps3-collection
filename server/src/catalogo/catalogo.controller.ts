import { Controller, Get, Header } from '@nestjs/common';
import { Publico } from '../auth/decoradores';
import { CatalogoService } from './catalogo.service';

@Controller('catalogo')
export class CatalogoController {
  constructor(private readonly catalogo: CatalogoService) {}

  /** Precios de referencia (PriceCharting): públicos, como en Supabase. */
  @Publico() @Get('precios') @Header('Cache-Control', 'public, max-age=3600')
  precios() {
    return this.catalogo.precios();
  }
}
