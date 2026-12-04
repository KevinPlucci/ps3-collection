import bcrypt from 'bcryptjs';

/** Mismo costo que Supabase: las contraseñas migradas y las nuevas se verifican igual. */
const COSTO = 10;
/** Se compara contra esto cuando no hay hash, para tardar lo mismo exista o no la cuenta. */
const HASH_FALSO = bcrypt.hashSync('sin cuenta', COSTO);

export const hashPassword = (password: string) => bcrypt.hash(password, COSTO);

/** false también si no hay hash (cuenta solo de Google o inexistente), en tiempo parejo. */
export const passwordCorrecta = (password: string, hash: string | null | undefined) =>
  bcrypt.compare(password, hash ?? HASH_FALSO).then((ok) => ok && !!hash);
