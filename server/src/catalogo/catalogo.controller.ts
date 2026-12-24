import { Controller, Get } from '@nestjs/common';
import { Publico } from '../auth/decoradores';
import { CatalogoService } from './catalogo.service';

@Controller('catalogo')
export class CatalogoController {
  constructor(private readonly catalogo: CatalogoService) {}

  /** Correcciones hechas desde el ABM; el front las aplica sobre su catalog.json. */
  @Publico() @Get('cambios')
  cambios() {
    return this.catalogo.cambios();
  }
}
