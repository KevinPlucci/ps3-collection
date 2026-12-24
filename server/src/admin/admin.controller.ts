import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { SoloAdmin } from '../auth/admin.guard';
import { Sesion, SesionActual } from '../auth/decoradores';
import { DB, Db } from '../db/db.module';
import { AdminCatalogoService } from './admin-catalogo.service';
import { AdminForoService } from './admin-foro.service';
import { AdminUsuariosService } from './admin-usuarios.service';
import { BajaDto, BuscarDto, CambiarUsuarioDto, EdicionDto, EdicionNuevaDto, FiltroForoDto, IdDto, JuegoDto, ModerarDto } from './dto';
import { RegistroAdmin } from './registro.service';

@SoloAdmin()
@Controller('admin')
export class AdminController {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly usuarios: AdminUsuariosService,
    private readonly foro: AdminForoService,
    private readonly catalogo: AdminCatalogoService,
    private readonly registro: RegistroAdmin,
  ) {}

  @Get('resumen')
  async resumen() {
    const { rows } = await this.db.execute(sql`select
      (select count(*) from users)::int as usuarios,
      (select count(*) from users where suspended_at is not null)::int as suspendidos,
      (select count(*) from forum_posts where parent_id is null)::int as resenas,
      (select count(distinct r.post_id) from forum_reports r join forum_posts p on p.id = r.post_id where p.hidden_at is null)::int as denunciadas,
      (select count(*) from games)::int as juegos,
      (select count(*) from editions where removed_at is null)::int as ediciones`);
    return rows[0];
  }

  @Get('registro')
  verRegistro() {
    return this.registro.ultimas();
  }

  // ---------- usuarios ----------

  @Get('usuarios')
  verUsuarios(@Query() q: BuscarDto) {
    return this.usuarios.listar(q);
  }

  @Patch('usuarios/:id') @HttpCode(204)
  async cambiarUsuario(@SesionActual() s: Sesion, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CambiarUsuarioDto) {
    await this.usuarios.cambiar(s.uid, id, dto);
  }

  // ---------- foro ----------

  @Get('publicaciones')
  verPublicaciones(@Query() q: FiltroForoDto) {
    return this.foro.listar(q);
  }

  @Patch('publicaciones/:id') @HttpCode(204)
  async moderar(@SesionActual() s: Sesion, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ModerarDto) {
    await this.foro.moderar(s.uid, id, dto.oculta);
  }

  // ---------- catálogo ----------

  @Get('juegos')
  verJuegos(@Query() q: BuscarDto) {
    return this.catalogo.listar(q);
  }

  @Post('juegos')
  crearJuego(@SesionActual() s: Sesion, @Body() dto: JuegoDto) {
    return this.catalogo.crearJuego(s.uid, dto.titulo);
  }

  @Patch('juegos/:id') @HttpCode(204)
  async editarJuego(@SesionActual() s: Sesion, @Param() { id }: IdDto, @Body() dto: JuegoDto) {
    await this.catalogo.editarJuego(s.uid, id, dto.titulo);
  }

  @Post('juegos/:id/ediciones')
  crearEdicion(@SesionActual() s: Sesion, @Param() { id }: IdDto, @Body() dto: EdicionNuevaDto) {
    return this.catalogo.crearEdicion(s.uid, id, dto);
  }

  @Patch('ediciones/:id') @HttpCode(204)
  async editarEdicion(@SesionActual() s: Sesion, @Param() { id }: IdDto, @Body() dto: EdicionDto) {
    await this.catalogo.editarEdicion(s.uid, id, dto);
  }

  @Patch('ediciones/:id/baja') @HttpCode(204)
  async bajaEdicion(@SesionActual() s: Sesion, @Param() { id }: IdDto, @Body() dto: BajaDto) {
    await this.catalogo.bajaEdicion(s.uid, id, dto.baja);
  }
}
