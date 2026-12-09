import { Inject, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { invalido } from '../common/errores';
import { FETCH, Fetch } from '../common/fetch';

const RANGO = 'https://api.pwnedpasswords.com/range/';
const ESPERA_MS = 3_000;

/**
 * Contraseñas que aparecen en filtraciones conocidas (Have I Been Pwned, gratis).
 * Por k-anonimato: sale de la API solo el comienzo del SHA-1 (5 caracteres),
 * nunca la contraseña ni su hash entero. Si el servicio no responde, se deja
 * pasar: no puede frenar un registro.
 */
@Injectable()
export class PasswordsFiltradas {
  constructor(@Inject(FETCH) private readonly fetchFn: Fetch) {}

  async revisar(password: string): Promise<void> {
    if (await this.filtrada(password)) {
      throw invalido('password_filtrada',
        'Esa contraseña apareció en filtraciones de datos de otros sitios: elegí otra (no hace falta que sea complicada, solo que no sea conocida).');
    }
  }

  async filtrada(password: string): Promise<boolean> {
    const sha1 = createHash('sha1').update(password).digest('hex').toUpperCase();
    try {
      const res = await this.fetchFn(RANGO + sha1.slice(0, 5), {
        headers: { 'Add-Padding': 'true', 'User-Agent': 'ps3-collection-api' },
        signal: AbortSignal.timeout(ESPERA_MS),
      });
      if (!res.ok) return false;
      const resto = sha1.slice(5);
      return (await res.text()).split('\n').some((l) => {
        const [sufijo, veces] = l.trim().split(':');
        return sufijo === resto && Number(veces) > 0;
      });
    } catch {
      return false;
    }
  }
}
