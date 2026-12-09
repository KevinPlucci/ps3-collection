import { Body, Controller, Get, HttpCode, Inject, Post, Query, Req, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { CONFIG, Config } from '../config';
import { ErrorApi, noAutorizado } from '../common/errores';
import { AuthService } from './auth.service';
import { Publico, Sesion, SesionActual } from './decoradores';
import { CanjeDto, EmailDto, LoginDto, NuevaPasswordDto, RefreshDto, RegistroDto, TokenDto } from './dto';
import { GoogleService } from './google.service';
import { SesionesService, SesionNueva } from './sesiones.service';

const COOKIE_GOOGLE = 'g_nonce';
/** Refresh token de la web: httpOnly, así ningún script del navegador lo puede leer. */
export const COOKIE_SESION = 'ps3_rt';
/** Ruta del proxy de la web (functions/api): la cookie viaja solo a /api/auth/… */
const RUTA_COOKIE = '/api/auth';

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
  async registro(@Body() dto: RegistroDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const session = await this.auth.registrar(dto);
    return { session: session && this.entregar(req, res, session), confirmar: !session };
  }

  @Publico() @Post('confirmar') @HttpCode(200)
  async confirmar(@Body() dto: TokenDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.entregar(req, res, await this.auth.confirmarEmail(dto.token));
  }

  @Publico() @Post('reenviar-confirmacion') @HttpCode(204)
  async reenviar(@Body() dto: EmailDto) {
    await this.auth.reenviarConfirmacion(dto.email);
  }

  @Publico() @Post('login') @HttpCode(200)
  async login(@Body() dto: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.entregar(req, res, await this.auth.login(dto.email, dto.password));
  }

  // cada pestaña renueva cada ~15 min: con el límite de login cortaría a quien tenga varias abiertas
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Publico() @Post('renovar') @HttpCode(200)
  async renovar(@Body() dto: RefreshDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    // el del cuerpo primero: así las sesiones viejas de la web pasan solas a la cookie
    const token = dto.refreshToken ?? (req.viaProxy ? leerCookie(req, COOKIE_SESION) : undefined);
    if (!token) throw noAutorizado('sesion_vencida', 'La sesión venció: volvé a iniciar sesión.');
    try {
      return this.entregar(req, res, await this.sesiones.renovar(token));
    } catch (e) {
      if (req.viaProxy) this.borrarCookie(res);
      throw e;
    }
  }

  @Post('logout') @HttpCode(204)
  async logout(@SesionActual() s: Sesion, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.sesiones.cerrar(s.sid);
    if (req.viaProxy) this.borrarCookie(res);
  }

  @Publico() @Post('recuperar') @HttpCode(204)
  async recuperar(@Body() dto: EmailDto) {
    await this.auth.pedirRecuperacion(dto.email);
  }

  @Publico() @Post('recuperar/nueva') @HttpCode(200)
  async nuevaPassword(@Body() dto: NuevaPasswordDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.entregar(req, res, await this.auth.recuperar(dto.token, dto.password));
  }

  // ---------- Google ----------

  /** ¿Está configurado? (el front muestra o no el botón) */
  // se pide en cada carga de la web: con el límite del login, recargar 10 veces escondía el botón
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @Publico() @Get('google/estado')
  estadoGoogle() {
    return { habilitado: this.google.habilitado };
  }

  @Publico() @Get('google')
  async iniciarGoogle(@Query('vuelta') vuelta: string | undefined, @Query('reto') reto: string | undefined, @Res() res: Response) {
    const { url, nonce } = await this.google.inicio(vuelta, reto);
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
      const { destino: d, reto } = await this.google.validarState(state ?? '', leerCookie(req, COOKIE_GOOGLE));
      destino = d;
      if (!code) throw new Error('cancelado');
      const usuario = await this.auth.usuarioDeGoogle(await this.google.perfil(code));
      const codigo = await this.auth.codigoOauth(usuario.id, reto);
      res.redirect(302, `${destino}/entrar#google=${encodeURIComponent(codigo)}`);
    } catch (e) {
      const motivo = e instanceof ErrorApi ? (e.getResponse() as { code: string }).code : 'google_cancelado';
      res.redirect(302, `${destino}/entrar#error=${encodeURIComponent(motivo)}`);
    }
  }

  @Publico() @Post('google/canje') @HttpCode(200)
  async canjeGoogle(@Body() dto: CanjeDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.entregar(req, res, await this.auth.canjearOauth(dto.token, dto.verificador));
  }

  // ---------- entrega de la sesión ----------

  /**
   * La web (llega por el proxy, mismo sitio que el front) recibe el refresh
   * token en una cookie httpOnly y no en el cuerpo. La app de Android, que no
   * comparte sitio con la API, lo sigue recibiendo en el cuerpo.
   */
  private entregar(req: Request, res: Response, s: SesionNueva): SesionNueva | Omit<SesionNueva, 'refreshToken'> {
    if (!req.viaProxy) return s;
    res.cookie(COOKIE_SESION, s.refreshToken, {
      httpOnly: true,
      secure: true,
      sameSite: 'strict',
      path: RUTA_COOKIE,
      maxAge: this.config.refreshTtlDias * 24 * 3_600_000,
    });
    const { refreshToken: _, ...resto } = s;
    return resto;
  }

  private borrarCookie(res: Response): void {
    res.clearCookie(COOKIE_SESION, { httpOnly: true, secure: true, sameSite: 'strict', path: RUTA_COOKIE });
  }
}

function leerCookie(req: Request, nombre: string): string | undefined {
  for (const parte of String(req.headers.cookie ?? '').split(';')) {
    const [k, ...v] = parte.trim().split('=');
    if (k === nombre) return decodeURIComponent(v.join('='));
  }
  return undefined;
}
