import { Body, Controller, Get, HttpCode, Inject, Post, Query, Req, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { CONFIG, Config } from '../config';
import { ErrorApi } from '../common/errores';
import { AuthService } from './auth.service';
import { Publico, Sesion, SesionActual } from './decoradores';
import { EmailDto, LoginDto, NuevaPasswordDto, RefreshDto, RegistroDto, TokenDto } from './dto';
import { GoogleService } from './google.service';
import { SesionesService } from './sesiones.service';

const COOKIE_GOOGLE = 'g_nonce';

/** Rutas de entrada: límite más estricto por IP contra fuerza bruta. */
@Throttle({ default: { limit: 10, ttl: 60_000 } })
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly google: GoogleService,
    private readonly sesiones: SesionesService,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  /** { session } si entra directo; { session: null, confirmar: true } si tiene que confirmar el email. */
  @Publico() @Post('registro')
  async registro(@Body() dto: RegistroDto) {
    const session = await this.auth.registrar(dto);
    return { session, confirmar: !session };
  }

  @Publico() @Post('confirmar') @HttpCode(200)
  confirmar(@Body() dto: TokenDto) {
    return this.auth.confirmarEmail(dto.token);
  }

  @Publico() @Post('reenviar-confirmacion') @HttpCode(204)
  async reenviar(@Body() dto: EmailDto) {
    await this.auth.reenviarConfirmacion(dto.email);
  }

  @Publico() @Post('login') @HttpCode(200)
  login(@Body() dto: LoginDto) {
    return this.auth.login(dto.email, dto.password);
  }

  // cada pestaña renueva cada ~15 min: con el límite de login cortaría a quien tenga varias abiertas
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Publico() @Post('renovar') @HttpCode(200)
  renovar(@Body() dto: RefreshDto) {
    return this.sesiones.renovar(dto.refreshToken);
  }

  @Post('logout') @HttpCode(204)
  async logout(@SesionActual() s: Sesion) {
    await this.sesiones.cerrar(s.sid);
  }

  @Publico() @Post('recuperar') @HttpCode(204)
  async recuperar(@Body() dto: EmailDto) {
    await this.auth.pedirRecuperacion(dto.email);
  }

  @Publico() @Post('recuperar/nueva') @HttpCode(200)
  nuevaPassword(@Body() dto: NuevaPasswordDto) {
    return this.auth.recuperar(dto.token, dto.password);
  }

  // ---------- Google ----------

  /** ¿Está configurado? (el front muestra o no el botón) */
  @Publico() @Get('google/estado')
  estadoGoogle() {
    return { habilitado: this.google.habilitado };
  }

  @Publico() @Get('google')
  async iniciarGoogle(@Query('vuelta') vuelta: string | undefined, @Res() res: Response) {
    const { url, nonce } = await this.google.inicio(vuelta);
    res.cookie(COOKIE_GOOGLE, nonce, {
      httpOnly: true,
      secure: this.config.apiUrl.startsWith('https://'),
      sameSite: 'lax',
      path: '/auth/google',
      maxAge: 10 * 60_000,
    });
    res.redirect(302, url);
  }

  /** Google vuelve acá; se redirige al front con un código de un solo uso en el fragmento. */
  @Publico() @Get('google/vuelta')
  async vueltaGoogle(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    res.clearCookie(COOKIE_GOOGLE, { path: '/auth/google' });
    let destino = this.config.frontUrl;
    try {
      destino = await this.google.validarState(state ?? '', leerCookie(req, COOKIE_GOOGLE));
      if (!code) throw new Error('cancelado');
      const usuario = await this.auth.usuarioDeGoogle(await this.google.perfil(code));
      const codigo = await this.auth.codigoOauth(usuario.id);
      res.redirect(302, `${destino}/entrar#google=${encodeURIComponent(codigo)}`);
    } catch (e) {
      const motivo = e instanceof ErrorApi ? (e.getResponse() as { code: string }).code : 'google_cancelado';
      res.redirect(302, `${destino}/entrar#error=${encodeURIComponent(motivo)}`);
    }
  }

  @Publico() @Post('google/canje') @HttpCode(200)
  canjeGoogle(@Body() dto: TokenDto) {
    return this.auth.canjearOauth(dto.token);
  }
}

function leerCookie(req: Request, nombre: string): string | undefined {
  for (const parte of String(req.headers.cookie ?? '').split(';')) {
    const [k, ...v] = parte.trim().split('=');
    if (k === nombre) return decodeURIComponent(v.join('='));
  }
  return undefined;
}
