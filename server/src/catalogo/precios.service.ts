import { Inject, Injectable, Logger } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { CONFIG, Config } from '../config';
import { prohibido } from '../common/errores';
import { DB, Db } from '../db/db.module';
import { editionPrices } from '../db/schema';
import { FETCH, Fetch } from '../common/fetch';

// consola de PriceCharting según la región del serial
const CONSOLA_POR_REGION: Record<string, string> = {
  'NTSC-U': 'playstation-3',
  PAL: 'pal-playstation-3',
  'NTSC-J': 'jp-playstation-3',
  // Asia y Corea no tienen catálogo propio en PriceCharting: se aproxima con JP
  'NTSC-A': 'jp-playstation-3',
  'NTSC-K': 'jp-playstation-3',
};

interface ProductoPc {
  'product-name': string;
  'console-name': string;
  /** en centavos */
  'loose-price'?: number;
  'cib-price'?: number;
  'new-price'?: number;
}

export interface ResultadoPrecios {
  procesadas: number;
  actualizadas: number;
  sinDatos: number;
}

const centavos = (v: number | undefined) => (v == null ? null : Math.round(v) / 100);
const consolaNormalizada = (p: ProductoPc) => p['console-name']?.toLowerCase().replace(/\s+/g, '-');

/**
 * Precios de referencia de PriceCharting (era la Edge Function refresh-prices).
 * Cada corrida toma las ediciones con el precio más viejo (o sin precio).
 */
@Injectable()
export class PreciosService {
  private readonly log = new Logger(PreciosService.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CONFIG) private readonly config: Config,
    @Inject(FETCH) private readonly fetchFn: Fetch,
  ) {}

  async actualizar(lote: number, pausaMs = 150): Promise<ResultadoPrecios> {
    const token = this.config.pricechartingToken;
    if (!token) throw prohibido('sin_pricecharting', 'Falta PRICECHARTING_TOKEN: los precios no se actualizan.');

    const { rows } = await this.db.execute<{ id: number; region: string; title: string; full_title: string | null }>(sql`
      select e.id, e.region::text as region, g.title, e.full_title
      from editions e
      join games g on g.id = e.game_id
      left join lateral (select max(fetched_at) as ultima from edition_prices p where p.edition_id = e.id) lp on true
      order by lp.ultima asc nulls first, e.id
      limit ${lote}`);

    const r: ResultadoPrecios = { procesadas: rows.length, actualizadas: 0, sinDatos: 0 };
    for (const ed of rows) {
      const producto = await this.buscar(token, ed.full_title ?? ed.title, CONSOLA_POR_REGION[ed.region] ?? 'playstation-3');
      if (producto) {
        await this.db.insert(editionPrices).values({
          editionId: Number(ed.id),
          loosePrice: centavos(producto['loose-price']),
          cibPrice: centavos(producto['cib-price']),
          newPrice: centavos(producto['new-price']),
        });
        r.actualizadas++;
      } else {
        r.sinDatos++;
      }
      // cortesía con la API
      if (pausaMs) await new Promise((ok) => setTimeout(ok, pausaMs));
    }
    this.log.log(`precios: ${JSON.stringify(r)}`);
    return r;
  }

  /** El producto de esa consola; si no hay, el primero que devuelva la búsqueda. */
  private async buscar(token: string, titulo: string, consola: string): Promise<ProductoPc | undefined> {
    try {
      const res = await this.fetchFn(`https://www.pricecharting.com/api/products?t=${token}&q=${encodeURIComponent(titulo)}`);
      if (!res.ok) return undefined;
      const { products = [] } = (await res.json()) as { products?: ProductoPc[] };
      return products.find((p) => consolaNormalizada(p) === consola) ?? products[0];
    } catch {
      return undefined;
    }
  }
}
