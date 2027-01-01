import { Injectable, inject } from '@angular/core';
import { BarcodeService } from './barcode.service';
import { CollectionService } from './collection.service';
import { DetallesCopiaService } from './detalles-copia.service';
import { downloadFile } from './download';
import { HorasService } from './horas.service';
import { PreciosPagadosService } from './precios-pagados.service';
import { WishlistService } from './wishlist.service';

export interface ImportSummary {
  owned: number;
  wishlist: number;
  barcodes: number;
  precios: number;
  /** juegos del respaldo que traían horas jugadas */
  horas: number;
}

/**
 * Respaldo integral. Formato v2: { exported, owned, wishlist, barcodes, precios?, detalles?, horas? }.
 * La importación acepta también los formatos viejos (array pelado de serials
 * o { owned: [...] } de la página HTML original) — todo suma, nada borra.
 */
@Injectable({ providedIn: 'root' })
export class BackupService {
  private readonly collection = inject(CollectionService);
  private readonly wishlist = inject(WishlistService);
  private readonly barcodes = inject(BarcodeService);
  private readonly precios = inject(PreciosPagadosService);
  private readonly detalles = inject(DetallesCopiaService);
  private readonly horas = inject(HorasService);

  export(): Promise<void> {
    const d = new Date().toISOString().slice(0, 10);
    return downloadFile(
      `coleccion-ps3-${d}.json`,
      JSON.stringify(
        {
          exported: d,
          owned: [...this.collection.owned()],
          wishlist: [...this.wishlist.items().values()],
          barcodes: Object.fromEntries(this.barcodes.map()),
          precios: this.precios.exportar(),
          detalles: this.detalles.exportar(),
          horas: this.horas.exportar(),
        },
        null,
        2,
      ),
      'application/json',
    );
  }

  import(text: string): ImportSummary {
    const data = JSON.parse(text);
    const summary: ImportSummary = { owned: 0, wishlist: 0, barcodes: 0, precios: 0, horas: 0 };

    const ownedList: unknown = Array.isArray(data) ? data : data?.owned;
    if (Array.isArray(ownedList) && ownedList.every((x) => typeof x === 'string')) {
      summary.owned = this.collection.mergeSerials(ownedList as string[]);
    }

    if (Array.isArray(data?.wishlist)) {
      summary.wishlist = this.wishlist.mergeIn(data.wishlist as unknown[]);
    }

    if (data?.barcodes && typeof data.barcodes === 'object') {
      summary.barcodes = this.barcodes.mergeIn(data.barcodes as Record<string, string>);
    }

    // después de las ediciones: solo se aceptan precios y detalles de las que se tienen
    summary.precios = this.precios.mergeIn(objeto(data?.precios));
    this.detalles.mergeIn(objeto(data?.detalles));
    summary.horas = this.horas.mergeIn(objeto(data?.horas));

    // las horas cuentan: se anotan en cualquier juego, aunque no se tenga ninguna edición
    if (!summary.owned && !summary.wishlist && !summary.barcodes && !summary.horas) {
      throw new Error('formato inválido');
    }
    return summary;
  }
}

const objeto = (x: unknown): Record<string, unknown> =>
  x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : {};
