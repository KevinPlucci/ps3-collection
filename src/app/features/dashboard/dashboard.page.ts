import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { IonContent } from '@ionic/angular/standalone';
import { CatalogService } from '../../core/catalog.service';
import { CollectionService } from '../../core/collection.service';
import { PricesService } from '../../core/prices.service';
import { REGION_LABEL, Region, Edition } from '../../core/models';
import { CoverImgComponent } from '../../shared/cover-img/cover-img.component';
import { Ps3ConsoleComponent } from '../../shared/ps3/ps3-console.component';
import { XmbIconComponent } from '../../shared/ps3/xmb-icon.component';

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
  imports: [IonContent, CoverImgComponent, Ps3ConsoleComponent, XmbIconComponent, DecimalPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dashboard.page.html',
  styleUrls: ['./dashboard.page.scss'],
})
export class DashboardPage implements OnInit {
  protected readonly catalog = inject(CatalogService);
  protected readonly collection = inject(CollectionService);
  protected readonly prices = inject(PricesService);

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
