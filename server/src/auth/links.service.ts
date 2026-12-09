import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { invalido } from '../common/errores';
import { DB, Db } from '../db/db.module';
import { authTokens } from '../db/schema';
import { enMinutos, hashToken, tokenAleatorio } from './tokens';

/** Minutos de vida de cada tipo de link. */
const TTL_MIN = { confirmar: 24 * 60, recuperar: 60, oauth: 2 } as const;
export type TipoLink = keyof typeof TTL_MIN;

/**
 * Tokens de un solo uso: confirmar el email, recuperar la contraseña y el
 * canje del login con Google. En la base queda solo el hash.
 */
@Injectable()
export class LinksService {
  constructor(@Inject(DB) private readonly db: Db) {}

  /** ligadoA: el token solo se canjea presentando lo mismo (el reto PKCE de la app). */
  async emitir(userId: string, kind: TipoLink, ligadoA?: string): Promise<string> {
    const token = tokenAleatorio();
    await this.db.insert(authTokens).values({
      userId, kind, tokenHash: hashLigado(token, ligadoA), expiresAt: enMinutos(TTL_MIN[kind]),
    });
    return token;
  }

  /** Lo marca como usado y devuelve de quién es; si venció o ya se usó, error. */
  async canjear(token: string, kind: TipoLink, ligadoA?: string): Promise<string> {
    const [t] = await this.db.update(authTokens).set({ usedAt: new Date() }).where(and(
      eq(authTokens.tokenHash, hashLigado(token, ligadoA)), eq(authTokens.kind, kind),
      isNull(authTokens.usedAt), gt(authTokens.expiresAt, new Date()),
    )).returning({ userId: authTokens.userId });
    if (!t) throw invalido('link_invalido', 'El link venció o ya se usó. Pedí uno nuevo.');
    return t.userId;
  }
}

const hashLigado = (token: string, ligadoA?: string) => hashToken(ligadoA ? `${token}:${ligadoA}` : token);
