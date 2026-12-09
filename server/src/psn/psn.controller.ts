import { Body, Controller, HttpCode, Inject, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsOptional, IsString, Length, Matches } from 'class-validator';
import { CuentaService } from '../auth/cuenta.service';
import { Sesion, SesionActual } from '../auth/decoradores';
import { NPSSO_RE } from '../auth/dto';
import { FETCH, Fetch } from '../common/fetch';
import { PsnApiError, accessToken, gameTrophies, listPs3Games } from './psn';

class TrofeosDto {
  // va dentro de la URL de Sony: solo el formato real (NPWR12345_00), nada de "../"
  @IsString() @Matches(/^NPWR\d{5}_\d{2}$/, { message: 'Ese juego no tiene un id de PSN válido.' })
  npCommId: string;

  @IsOptional() @IsString() @Matches(/^[A-Z0-9,]{0,40}$/)
  platform?: string;
}

/**
 * Lo que hacía la Edge Function psn-trophies. Mismo contrato de respuesta:
 * los errores de PSN vuelven con status 200 y { error, message } para que la
 * app muestre el mensaje tal cual.
 */
@Throttle({ default: { limit: 30, ttl: 60_000 } })
@Controller('psn')
export class PsnController {
  constructor(
    private readonly cuenta: CuentaService,
    @Inject(FETCH) private readonly fetchFn: Fetch,
  ) {}

  /** Juegos de PS3 de la cuenta PSN con su % de trofeos. */
  @Post('juegos') @HttpCode(200)
  juegos(@SesionActual() s: Sesion) {
    return this.conPsn(s.uid, (access) => listPs3Games(this.fetchFn, access));
  }

  /** Trofeos de un juego con lo ganado. */
  @Post('trofeos') @HttpCode(200)
  trofeos(@SesionActual() s: Sesion, @Body() dto: TrofeosDto) {
    const platform = dto.platform ?? '';
    return this.conPsn(s.uid, async (access) => {
      const trophies = await gameTrophies(this.fetchFn, access, dto.npCommId, platform);
      if (!trophies.length) return { error: 'sin_trofeos', message: 'PSN no tiene trofeos cargados para ese juego.' };
      return { npCommId: dto.npCommId, platform, trophies };
    });
  }

  private async conPsn<T>(uid: string, pedir: (access: string) => Promise<T>) {
    const npsso = await this.cuenta.npsso(uid);
    if (!npsso) return { error: 'sin_token', message: 'No hay token PSN configurado (Ajustes → Cuenta PSN).' };
    if (!NPSSO_RE.test(npsso)) {
      return {
        error: 'token_invalido',
        message: 'El token PSN guardado no tiene el formato de un npsso (64 letras y números). Volvé a pegarlo en Ajustes → Cuenta PSN.',
      };
    }
    try {
      return await pedir(await accessToken(this.fetchFn, npsso));
    } catch (e) {
      const message = e instanceof PsnApiError
        ? e.message
        : `No se pudo hablar con PSN: ${e instanceof Error ? e.message : String(e)}`;
      return { error: 'psn', message };
    }
  }
}
