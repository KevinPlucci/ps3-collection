import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CatalogoModule } from '../catalogo/catalogo.module';
import { ChecklistService } from './checklist.service';
import { CodigosService } from './codigos.service';
import { ColeccionService } from './coleccion.service';
import { DatosController } from './datos.controller';
import { CompartirController } from './compartir.controller';
import { CompartirService } from './compartir.service';
import { DetallesCopiaService } from './detalles-copia.service';
import { HorasService } from './horas.service';
import { PsnProgresoService } from './psn-progreso.service';
import { WishlistService } from './wishlist.service';

@Module({
  imports: [AuthModule, CatalogoModule],
  controllers: [DatosController, CompartirController],
  providers: [ColeccionService, WishlistService, CodigosService, ChecklistService, PsnProgresoService, DetallesCopiaService, HorasService, CompartirService],
})
export class DatosModule {}
