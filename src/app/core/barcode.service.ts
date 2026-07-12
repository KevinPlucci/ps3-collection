import { Injectable, computed, signal } from '@angular/core';

const LS_KEY = 'ps3_barcodes_v1';

/**
 * Mapeo código de barras (EAN/UPC) → serial de edición.
 * No existe una base pública buena de códigos de PS3 por región, así que el
 * mapeo se construye escaneando: cada vínculo que hacés queda guardado.
 * (A futuro se sube a editions.barcode_ean para compartirlo entre usuarios.)
 */
@Injectable({ providedIn: 'root' })
export class BarcodeService {
  private readonly _map = signal<ReadonlyMap<string, string>>(this.restore());

  readonly map = this._map.asReadonly();
  readonly count = computed(() => this._map().size);

  lookup(ean: string): string | undefined {
    return this._map().get(ean);
  }

  link(ean: string, serial: string): void {
    const next = new Map(this._map());
    next.set(ean, serial);
    this.persist(next);
  }

  unlink(ean: string): void {
    const next = new Map(this._map());
    next.delete(ean);
    this.persist(next);
  }

  /** Une vínculos importados de un respaldo (los entrantes pisan). */
  mergeIn(entries: Record<string, string>): number {
    const next = new Map(this._map());
    for (const [ean, serial] of Object.entries(entries)) {
      if (typeof serial === 'string') next.set(ean, serial);
    }
    this.persist(next);
    return next.size;
  }

  private persist(next: Map<string, string>): void {
    this._map.set(next);
    localStorage.setItem(LS_KEY, JSON.stringify(Object.fromEntries(next)));
  }

  private restore(): Map<string, string> {
    try {
      const raw = JSON.parse(localStorage.getItem(LS_KEY) ?? '{}');
      return new Map(Object.entries(raw).filter(([, v]) => typeof v === 'string') as [string, string][]);
    } catch {
      return new Map();
    }
  }
}
