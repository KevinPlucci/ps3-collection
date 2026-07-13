import { ChangeDetectionStrategy, Component, OnInit, computed, effect, inject, signal } from '@angular/core';
import {
  IonContent, IonHeader, IonInfiniteScroll, IonInfiniteScrollContent, IonSearchbar,
  IonSelect, IonSelectOption, IonToolbar, ModalController, ToastController,
} from '@ionic/angular/standalone';
import { BackupService } from '../../core/backup.service';
import { CatalogService } from '../../core/catalog.service';
import { CollectionService } from '../../core/collection.service';
import { Game, REGION_LABEL, Region, normalize } from '../../core/models';
import { EditionsModalComponent } from '../../shared/editions-modal/editions-modal.component';
import { GameCardComponent } from '../../shared/game-card/game-card.component';

type Status = '' | 'owned' | 'missing';
type Sort = 'title' | 'yearAsc' | 'yearDesc' | 'eds';

const CHUNK = 120;
const LS_FILTERS = 'ps3_filtros_v1';

@Component({
  selector: 'app-catalog',
  standalone: true,
  imports: [
    IonHeader, IonToolbar, IonContent, IonSearchbar, IonSelect, IonSelectOption,
    IonInfiniteScroll, IonInfiniteScrollContent, GameCardComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './catalog.page.html',
  styleUrls: ['./catalog.page.scss'],
})
export class CatalogPage implements OnInit {
  protected readonly catalog = inject(CatalogService);
  protected readonly collection = inject(CollectionService);
  protected readonly backup = inject(BackupService);
  private readonly modalCtrl = inject(ModalController);
  private readonly toastCtrl = inject(ToastController);

  protected readonly REGION_LABEL = REGION_LABEL;
  protected readonly regions: Region[] = ['NTSC-U', 'PAL', 'NTSC-J', 'NTSC-A', 'NTSC-K'];

  protected readonly query = signal('');
  protected readonly region = signal<Region | ''>('');
  protected readonly year = signal<number | ''>('');
  protected readonly status = signal<Status>('');
  protected readonly sortBy = signal<Sort>('title');
  protected readonly visibleCount = signal(CHUNK);

  constructor() {
    // los filtros se recuerdan entre visitas (paridad con la página HTML)
    try {
      const f = JSON.parse(localStorage.getItem(LS_FILTERS) ?? '{}');
      if (typeof f.q === 'string') this.query.set(f.q);
      if (f.region) this.region.set(f.region);
      if (f.year) this.year.set(f.year);
      if (f.status) this.status.set(f.status);
      if (f.sort) this.sortBy.set(f.sort);
    } catch {
      // filtros corruptos: se arranca limpio
    }
    effect(() => {
      localStorage.setItem(LS_FILTERS, JSON.stringify({
        q: this.query(), region: this.region(), year: this.year(),
        status: this.status(), sort: this.sortBy(),
      }));
    });
  }

  protected readonly filtered = computed<Game[]>(() => {
    const q = normalize(this.query().trim());
    const reg = this.region();
    const yr = this.year();
    const st = this.status();
    this.collection.owned(); // reactividad para el filtro de estado

    this.collection.mode(); // el filtro de estado depende del criterio
    const list = this.catalog.games().filter((g) =>
      (!q || g.search.includes(q)) &&
      (!reg || g.regions.includes(reg)) &&
      (!yr || g.years.includes(yr)) &&
      (!st || (st === 'owned') === this.collection.gameComplete(g)),
    );

    const sort = this.sortBy();
    if (sort === 'yearAsc') {
      list.sort((a, b) => (a.minYear || 9999) - (b.minYear || 9999) || a.t.localeCompare(b.t, 'es'));
    } else if (sort === 'yearDesc') {
      list.sort((a, b) => (b.minYear || 0) - (a.minYear || 0) || a.t.localeCompare(b.t, 'es'));
    } else if (sort === 'eds') {
      list.sort((a, b) => b.eds.length - a.eds.length || a.t.localeCompare(b.t, 'es'));
    } else {
      list.sort((a, b) => a.t.localeCompare(b.t, 'es'));
    }
    return list;
  });

  protected readonly visible = computed(() => this.filtered().slice(0, this.visibleCount()));

  protected readonly ownedGames = computed(() => {
    this.collection.owned();
    return this.catalog.games().reduce((n, g) => n + (this.collection.ownedInGroup(g) > 0 ? 1 : 0), 0);
  });

  /** progreso según el criterio elegido en Ajustes */
  protected readonly modeProgress = computed(() =>
    this.collection.progressFor(this.catalog.games()));

  protected readonly progress = computed(() => {
    const { done, total } = this.modeProgress();
    return total ? done / total : 0;
  });

  async ngOnInit(): Promise<void> {
    await this.catalog.load();
    // gancho de testing: ?testModal=1 abre el modal del primer juego con 5+ ediciones
    const search = (window as { __initialSearch?: string }).__initialSearch ?? location.search;
    if (new URLSearchParams(search).has('testModal')) {
      const g = this.catalog.games().find((x) => x.eds.length >= 5);
      if (g) this.openModal(g);
    }
  }

  protected resetAnd<T>(setter: (v: T) => void): (v: T) => void {
    return (v: T) => {
      setter(v);
      this.visibleCount.set(CHUNK);
    };
  }

  protected onSearch(ev: CustomEvent): void {
    this.query.set((ev.detail as { value: string }).value ?? '');
    this.visibleCount.set(CHUNK);
  }

  protected loadMore(ev: Event): void {
    this.visibleCount.update((n) => n + CHUNK);
    (ev as CustomEvent & { target: { complete: () => void } }).target.complete();
  }

  protected async openModal(game: Game): Promise<void> {
    const modal = await this.modalCtrl.create({
      component: EditionsModalComponent,
      componentProps: { game },
    });
    await modal.present();
  }

  protected importFile(ev: Event): void {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    file.text().then(async (text) => {
      try {
        const s = this.backup.import(text);
        await this.toast(`Restaurado: ${s.owned} ediciones marcadas.`);
      } catch {
        await this.toast('El archivo no es un respaldo válido.', true);
      }
      input.value = '';
    });
  }

  protected exportCsv(): void {
    this.collection.exportCsv(this.catalog.games());
  }

  private async toast(message: string, error = false): Promise<void> {
    const t = await this.toastCtrl.create({
      message, duration: 3000, position: 'bottom',
      color: error ? 'danger' : 'success',
    });
    await t.present();
  }
}
