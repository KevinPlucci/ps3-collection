import { Body, Controller, Get, Patch } from '@nestjs/common';
import { Sesion, SesionActual } from '../auth/decoradores';
import { DatosService } from './datos.service';
import { ChecklistPatchDto, CodigosPatchDto, ColeccionPatchDto, PsnProgresoPatchDto, WishlistPatchDto } from './dto';

/**
 * Datos de la cuenta, para la sincronización del front: GET trae todo lo del
 * usuario y PATCH aplica { upsert, remove } en una transacción.
 */
@Controller()
export class DatosController {
  constructor(private readonly datos: DatosService) {}

  /** Seriales de la colección, en el orden en que se agregaron. */
  @Get('coleccion')
  coleccion(@SesionActual() s: Sesion) {
    return this.datos.coleccion(s.uid);
  }

  @Patch('coleccion')
  patchColeccion(@SesionActual() s: Sesion, @Body() dto: ColeccionPatchDto) {
    return this.datos.patchColeccion(s.uid, dto);
  }

  @Get('wishlist')
  wishlist(@SesionActual() s: Sesion) {
    return this.datos.wishlist(s.uid);
  }

  @Patch('wishlist')
  patchWishlist(@SesionActual() s: Sesion, @Body() dto: WishlistPatchDto) {
    return this.datos.patchWishlist(s.uid, dto);
  }

  @Get('codigos')
  codigos(@SesionActual() s: Sesion) {
    return this.datos.codigos(s.uid);
  }

  @Patch('codigos')
  patchCodigos(@SesionActual() s: Sesion, @Body() dto: CodigosPatchDto) {
    return this.datos.patchCodigos(s.uid, dto);
  }

  @Get('checklist')
  checklist(@SesionActual() s: Sesion) {
    return this.datos.checklist(s.uid);
  }

  @Patch('checklist')
  patchChecklist(@SesionActual() s: Sesion, @Body() dto: ChecklistPatchDto) {
    return this.datos.patchChecklist(s.uid, dto);
  }

  @Get('psn/progreso')
  psnProgreso(@SesionActual() s: Sesion) {
    return this.datos.psnProgreso(s.uid);
  }

  @Patch('psn/progreso')
  patchPsnProgreso(@SesionActual() s: Sesion, @Body() dto: PsnProgresoPatchDto) {
    return this.datos.patchPsnProgreso(s.uid, dto);
  }
}
