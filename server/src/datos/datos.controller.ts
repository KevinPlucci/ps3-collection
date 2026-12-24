import { Body, Controller, Get, Param, Patch } from '@nestjs/common';
import { Sesion, SesionActual } from '../auth/decoradores';
import { ChecklistService } from './checklist.service';
import { CodigosService } from './codigos.service';
import { ColeccionService } from './coleccion.service';
import { ChecklistPatchDto, CodigosPatchDto, ColeccionPatchDto, DetallesPatchDto, EanDto, HorasPatchDto, PreciosPatchDto, PsnProgresoPatchDto, WishlistPatchDto } from './dto';
import { DetallesCopiaService } from './detalles-copia.service';
import { HorasService } from './horas.service';
import { PsnProgresoService } from './psn-progreso.service';
import { WishlistService } from './wishlist.service';

/**
 * Datos de la cuenta, para la sincronización del front: GET trae todo lo del
 * usuario y PATCH aplica { upsert, remove } en una transacción.
 */
@Controller()
export class DatosController {
  constructor(
    private readonly coleccion: ColeccionService,
    private readonly wishlist: WishlistService,
    private readonly codigos: CodigosService,
    private readonly checklist: ChecklistService,
    private readonly psnProgreso: PsnProgresoService,
    private readonly detalles: DetallesCopiaService,
    private readonly horas: HorasService,
  ) {}

  @Get('coleccion')
  verColeccion(@SesionActual() s: Sesion) {
    return this.coleccion.listar(s.uid);
  }

  @Patch('coleccion')
  cambiarColeccion(@SesionActual() s: Sesion, @Body() dto: ColeccionPatchDto) {
    return this.coleccion.aplicar(s.uid, dto);
  }

  /** lo que se pagó por cada edición, en dólares (solo las que tienen precio) */
  @Get('coleccion/precios')
  verPrecios(@SesionActual() s: Sesion) {
    return this.coleccion.listarPrecios(s.uid);
  }

  @Patch('coleccion/precios')
  cambiarPrecios(@SesionActual() s: Sesion, @Body() dto: PreciosPatchDto) {
    return this.coleccion.aplicarPrecios(s.uid, dto);
  }

  /** estado, fecha de compra y notas (solo de las copias que tienen algo cargado) */
  @Get('coleccion/detalles')
  verDetalles(@SesionActual() s: Sesion) {
    return this.detalles.listar(s.uid);
  }

  @Patch('coleccion/detalles')
  cambiarDetalles(@SesionActual() s: Sesion, @Body() dto: DetallesPatchDto) {
    return this.detalles.aplicar(s.uid, dto);
  }

  @Get('horas')
  verHoras(@SesionActual() s: Sesion) {
    return this.horas.listar(s.uid);
  }

  @Patch('horas')
  cambiarHoras(@SesionActual() s: Sesion, @Body() dto: HorasPatchDto) {
    return this.horas.aplicar(s.uid, dto);
  }

  @Get('wishlist')
  verWishlist(@SesionActual() s: Sesion) {
    return this.wishlist.listar(s.uid);
  }

  @Patch('wishlist')
  cambiarWishlist(@SesionActual() s: Sesion, @Body() dto: WishlistPatchDto) {
    return this.wishlist.aplicar(s.uid, dto);
  }

  @Get('codigos')
  verCodigos(@SesionActual() s: Sesion) {
    return this.codigos.listar(s.uid);
  }

  @Patch('codigos')
  cambiarCodigos(@SesionActual() s: Sesion, @Body() dto: CodigosPatchDto) {
    return this.codigos.aplicar(s.uid, dto);
  }

  /** qué edición vinculó el resto de la comunidad a ese código (null = nadie) */
  @Get('codigos/comunidad/:ean')
  codigoComunidad(@Param() { ean }: EanDto) {
    return this.codigos.comunidad(ean);
  }

  @Get('checklist')
  verChecklist(@SesionActual() s: Sesion) {
    return this.checklist.listar(s.uid);
  }

  @Patch('checklist')
  cambiarChecklist(@SesionActual() s: Sesion, @Body() dto: ChecklistPatchDto) {
    return this.checklist.aplicar(s.uid, dto);
  }

  @Get('psn/progreso')
  verPsnProgreso(@SesionActual() s: Sesion) {
    return this.psnProgreso.listar(s.uid);
  }

  @Patch('psn/progreso')
  cambiarPsnProgreso(@SesionActual() s: Sesion, @Body() dto: PsnProgresoPatchDto) {
    return this.psnProgreso.aplicar(s.uid, dto);
  }
}
