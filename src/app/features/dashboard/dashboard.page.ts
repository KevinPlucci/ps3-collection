import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { IonContent } from '@ionic/angular/standalone';
import { BarcodeService } from '../../core/barcode.service';
import { CatalogService } from '../../core/catalog.service';
import { CollectionService } from '../../core/collection.service';
import { PricesService } from '../../core/prices.service';
import { PsnService } from '../../core/psn.service';
import { REGION_LABEL, Region, Edition } from '../../core/models';
import { CoverImgComponent } from '../../shared/cover-img/cover-img.component';
import { PrecioPipe } from '../../shared/precio.pipe';
import { Ps3ConsoleComponent } from '../../shared/ps3/ps3-console.component';
import { XmbIconComponent } from '../../shared/ps3/xmb-icon.component';
import { TPipe } from '../../core/i18n';

interface YearBar {
  year: number;
  total: number;
  owned: number;
  /** alturas en px ya calculadas para el stack */
  ownedPx: number;
  restPx: number;
}

interface RegionMeter {
  region: Region;
  label: string;
  total: number;
  owned: number;
  pct: number;
}

/**
 * Ancho mínimo del relleno de una barra de progreso, en px: con 3 de 1.821
 * mediría 0,2 % (menos de un píxel) y parecería vacía. Con nada sigue en 0.
 */
export const minFillPx = (owned: number) => (owned > 0 ? 4 : 0);

/** Cuántas de tus ediciones son de cada tipo de caja (original, Platinum…). */
interface TipoCaja {
  tipo: string;
  n: number;
  pct: number;
}

interface RecentItem {
  edition: Edition;
  title: string;
  /** ediciones del mismo juego, para heredar carátula si esta no tiene */
  siblings: Edition[];
}

const CHART_H = 150; // altura máx. de columna en px

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [TPipe, IonContent, CoverImgComponent, Ps3ConsoleComponent, XmbIconComponent, DecimalPipe, PrecioPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dashboard.page.html',
  styleUrls: ['./dashboard.page.scss'],
})
export class DashboardPage implements OnInit {
  protected readonly catalog = inject(CatalogService);
  protected readonly collection = inject(CollectionService);
  protected readonly prices = inject(PricesService);
  private readonly barcodes = inject(BarcodeService);
  protected readonly psn = inject(PsnService);

  protected readonly showTable = signal(false);

  /** Valor estimado de la colección: mejor precio conocido de cada edición que tengo. */
  protected readonly collectionValue = computed(() => {
    this.prices.prices();
    let sum = 0;
    let priced = 0;
    for (const serial of this.collection.owned()) {
      const v = this.prices.best(serial);
      if (v !== undefined) {
        sum += v;
        priced++;
      }
    }
    return { sum, priced };
  });

  /** ediciones por año: total y cuántas tengo (excluye sin fecha) */
  protected readonly yearBars = computed<YearBar[]>(() => {
    const owned = this.collection.owned();
    const map = new Map<number, { total: number; owned: number }>();
    for (const g of this.catalog.games()) {
      for (const e of g.eds) {
        if (!e.y) continue;
        const slot = map.get(e.y) ?? { total: 0, owned: 0 };
        slot.total++;
        if (owned.has(e.id)) slot.owned++;
        map.set(e.y, slot);
      }
    }
    const years = [...map.keys()].sort();
    const max = Math.max(1, ...[...map.values()].map((v) => v.total));
    return years.map((year) => {
      const { total, owned: got } = map.get(year)!;
      return {
        year, total, owned: got,
        ownedPx: Math.round((got / max) * CHART_H),
        restPx: Math.round(((total - got) / max) * CHART_H),
      };
    });
  });

  /** el año con más lanzamientos (etiqueta directa selectiva) */
  protected readonly peakYear = computed(() =>
    this.yearBars().reduce((a, b) => (b.total > a.total ? b : a), this.yearBars()[0] ?? { year: 0, total: 0 }),
  );

  protected readonly regionMeters = computed<RegionMeter[]>(() => {
    const owned = this.collection.owned();
    const map = new Map<Region, { total: number; owned: number }>();
    for (const g of this.catalog.games()) {
      for (const e of g.eds) {
        const slot = map.get(e.r) ?? { total: 0, owned: 0 };
        slot.total++;
        if (owned.has(e.id)) slot.owned++;
        map.set(e.r, slot);
      }
    }
    return [...map.entries()]
      .map(([region, v]) => ({
        region,
        label: REGION_LABEL[region],
        ...v,
        pct: v.total ? (v.owned / v.total) * 100 : 0,
      }))
      .sort((a, b) => b.total - a.total);
  });

  protected readonly topRegion = computed<RegionMeter | null>(() => {
    const meters = this.regionMeters();
    if (!meters.length) return null;
    return [...meters].sort((a, b) => b.pct - a.pct)[0];
  });

  protected readonly ownedGames = computed(() => {
    this.collection.owned();
    return this.catalog.games().reduce((n, g) => n + (this.collection.ownedInGroup(g) > 0 ? 1 : 0), 0);
  });

  /** progreso según el criterio de colección elegido en Ajustes */
  protected readonly modeProgress = computed(() =>
    this.collection.progressFor(this.catalog.games()));

  protected readonly gamesPct = computed(() => {
    const { done, total } = this.modeProgress();
    return total ? (done / total) * 100 : 0;
  });

  protected readonly minFillPx = minFillPx;

  /** primer y último año graficados (el catálogo ya no trae fechas de alta masiva) */
  protected readonly rangoAnios = computed(() => {
    const bars = this.yearBars();
    return bars.length ? `${bars[0].year}–${bars[bars.length - 1].year}` : '';
  });

  /** Ediciones tuyas con la caja escaneada. */
  protected readonly escaneadas = computed(() =>
    [...this.collection.owned()].filter((s) => this.barcodes.escaneado(s)).length);

  /** Trofeos de la cuenta PSN en los juegos de PS3. */
  protected readonly trofeosPsn = computed(() => {
    let ganados = 0;
    let total = 0;
    for (const p of this.psn.progress().values()) {
      ganados += p.earned;
      total += p.total;
    }
    return { juegos: this.psn.count(), ganados, total };
  });

  /**
   * Tus ediciones por tipo de caja: la reedición del catálogo (The Best,
   * Greatest Hits, edición limitada…) o la que anotó el escáner en la caja
   * (Platinum europea, que el catálogo no separa); el resto, original.
   */
  protected readonly tiposCaja = computed<TipoCaja[]>(() => {
    const owned = this.collection.owned();
    if (!owned.size) return [];
    const porSerial = new Map<string, Edition>();
    for (const g of this.catalog.games()) for (const e of g.eds) porSerial.set(e.id, e);
    const cuenta = new Map<string, number>();
    for (const s of owned) {
      const tipo = this.barcodes.varianteFor(s) ?? porSerial.get(s)?.v ?? 'Original';
      cuenta.set(tipo, (cuenta.get(tipo) ?? 0) + 1);
    }
    return [...cuenta]
      .map(([tipo, n]) => ({ tipo, n, pct: (n / owned.size) * 100 }))
      // la original primero; después de más a menos
      .sort((a, b) => Number(b.tipo === 'Original') - Number(a.tipo === 'Original') || b.n - a.n);
  });

  protected readonly recent = computed<RecentItem[]>(() => {
    const bySerial = new Map<string, RecentItem>();
    for (const g of this.catalog.games()) {
      for (const e of g.eds) bySerial.set(e.id, { edition: e, title: e.ft ?? g.t, siblings: g.eds });
    }
    return this.collection
      .lastAdded(8)
      .map((serial) => bySerial.get(serial))
      .filter((r): r is RecentItem => r !== undefined);
  });

  async ngOnInit(): Promise<void> {
    await this.catalog.load();
    // gancho de testing visual: ?testDemo=1 marca ~1 de cada 7 ediciones (solo en memoria)
    const search = (window as { __initialSearch?: string }).__initialSearch ?? '';
    if (new URLSearchParams(search).has('testDemo') && this.collection.ownedCount() === 0) {
      const demo: string[] = [];
      let i = 0;
      for (const g of this.catalog.games()) {
        for (const e of g.eds) if (i++ % 7 === 0) demo.push(e.id);
      }
      this.collection.seedDemo(demo);
    }
  }
}
