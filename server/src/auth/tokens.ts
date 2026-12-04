import { createHash, randomBytes } from 'node:crypto';

/** Token opaco de 256 bits para links y sesiones. */
export const tokenAleatorio = () => randomBytes(32).toString('base64url');

/** En la base se guarda solo el hash: quien lea la tabla no puede usar los tokens. */
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export const enMinutos = (min: number) => new Date(Date.now() + min * 60_000);
export const enDias = (dias: number) => new Date(Date.now() + dias * 86_400_000);
