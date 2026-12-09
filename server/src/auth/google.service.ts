import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { CONFIG, Config } from '../config';
import { FETCH, Fetch } from '../common/fetch';
import { invalido, prohibido } from '../common/errores';
import type { PerfilExterno } from './auth.service';
import { tokenAleatorio } from './tokens';

const AUTORIZAR = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN = 'https://oauth2.googleapis.com/token';

/**
 * La app de Android: abre Google en el navegador del celular (Google no deja
 * entrar desde un WebView) y vuelve a la app con este link propio.
 */
export const VUELTA_APP = 'ar.ps3coleccion.app://auth';

/**
 * Login con Google (OAuth 2.0, flujo "authorization code") sin librerías:
 *  1. /auth/google redirige a Google con un `state` firmado y una cookie con su nonce
 *  2. Google vuelve a /auth/google/vuelta con ?code&state
 *  3. se cambia el code por el id_token directo con Google (por TLS: no hace
 *     falta verificar la firma del id_token, viene del propio emisor)
 */
@Injectable()
export class GoogleService {
  constructor(
    @Inject(CONFIG) private readonly config: Config,
    private readonly jwt: JwtService,
    @Inject(FETCH) private readonly fetchFn: Fetch,
  ) {}

  get habilitado(): boolean {
    return !!this.config.google;
  }

  private get redirectUri(): string {
    return `${this.config.apiUrl}/auth/google/vuelta`;
  }

  /** URL de Google, el nonce para la cookie y a qué front volver. */
  async inicio(vuelta?: string): Promise<{ url: string; nonce: string }> {
    const g = this.credenciales();
    const destino = vuelta && (vuelta === VUELTA_APP || this.config.corsOrigins.includes(vuelta)) ? vuelta : this.config.frontUrl;
    const nonce = tokenAleatorio();
    const state = await this.jwt.signAsync({ n: nonce, v: destino }, { expiresIn: '10m' });
    const q = new URLSearchParams({
      client_id: g.clientId,
      redirect_uri: this.redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      prompt: 'select_account',
    });
    return { url: `${AUTORIZAR}?${q}`, nonce };
  }

  /** Valida el state contra la cookie y devuelve el front al que volver. */
  async validarState(state: string, nonceCookie: string | undefined): Promise<string> {
    try {
      const p = await this.jwt.verifyAsync<{ n: string; v: string }>(state);
      if (!nonceCookie || p.n !== nonceCookie) throw new Error('nonce');
      return p.v;
    } catch {
      throw invalido('google_state', 'El inicio de sesión con Google venció. Probá de nuevo.');
    }
  }

  async perfil(code: string): Promise<PerfilExterno> {
    const g = this.credenciales();
    const res = await this.fetchFn(TOKEN, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code, client_id: g.clientId, client_secret: g.clientSecret,
        redirect_uri: this.redirectUri, grant_type: 'authorization_code',
      }).toString(),
    });
    const idToken = res.ok ? ((await res.json()) as { id_token?: string }).id_token : undefined;
    if (!idToken) throw invalido('google_code', 'Google no confirmó el inicio de sesión. Probá de nuevo.');
    const p = JSON.parse(Buffer.from(idToken.split('.')[1], 'base64url').toString('utf8')) as {
      sub: string; email?: string; email_verified?: boolean; given_name?: string; family_name?: string; aud?: string;
    };
    if (p.aud !== g.clientId || !p.sub || !p.email) {
      throw invalido('google_code', 'Google no confirmó el inicio de sesión. Probá de nuevo.');
    }
    return { sub: p.sub, email: p.email, emailVerificado: p.email_verified === true, nombre: p.given_name, apellido: p.family_name };
  }

  private credenciales() {
    if (!this.config.google) throw prohibido('google_deshabilitado', 'El inicio de sesión con Google no está habilitado.');
    return this.config.google;
  }
}
