import { Module } from '@nestjs/common';
import { CatalogoModule } from '../catalogo/catalogo.module';
import { ChecklistService } from './checklist.service';
import { CodigosService } from './codigos.service';
import { ColeccionService } from './coleccion.service';
import { DatosController } from './datos.controller';
import { PsnProgresoService } from './psn-progreso.service';
import { WishlistService } from './wishlist.service';

@Module({
  imports: [CatalogoModule],
  controllers: [DatosController],
  providers: [ColeccionService, WishlistService, CodigosService, ChecklistService, PsnProgresoService],
})
export class DatosModule {}
