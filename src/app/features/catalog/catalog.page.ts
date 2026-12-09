import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, effect, inject, signal } from '@angular/core';
import {
  IonContent, IonHeader, IonIcon, IonInfiniteScroll, IonInfiniteScrollContent, IonSearchbar,
  IonSelect, IonSelectOption, IonToolbar, ModalController,
} from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import {
  calendarOutline, checkmarkDoneOutline, earthOutline, micOutline, optionsOutline, swapVerticalOutline,
} from 'ionicons/icons';
import { CatalogService } from '../../core/catalog.service';
import { CollectionService } from '../../core/collection.service';
import { Game, REGION_LABEL, Region, coincideBusqueda, normalize } from '../../core/models';
import { EditionsModalComponent } from '../../shared/editions-modal/editions-modal.component';
import { GameCardComponent } from '../../shared/game-card/game-card.component';
import { PsBtnComponent } from '../../shared/ps3/ps-btn.component';
import { TPipe } from '../../core/i18n';

type Status = '' | 'owned' | 'missing';
type Sort = 'title' | 'yearAsc' | 'yearDesc' | 'eds';

const LS_FILTERS = 'ps3_filtros_v1';

/** API de reconocimiento de voz del navegador (Chrome/Edge/WebView Android). */
interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start(): void;
  stop(): void;
}

@Component({
  selector: 'app-catalog',
  standalone: true,
  imports: [TPipe, 
    IonHeader, IonToolbar, IonContent, IonSearchbar, IonSelect, IonSelectOption,
    IonInfiniteScroll, IonInfiniteScrollContent, IonIcon, GameCardComponent, PsBtnComponent, DecimalPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './catalog.page.html',
  styleUrls: ['./catalog.page.scss'],
})
export class CatalogPage implements OnInit {
  protected readonly catalog = inject(CatalogService);
  protected readonly collection = inject(CollectionService);
  private readonly modalCtrl = inject(ModalController);

  protected readonly REGION_LABEL = REGION_LABEL;
  protected readonly regions: Region[] = ['NTSC-U', 'PAL', 'NTSC-J', 'NTSC-A', 'NTSC-K'];

  /** lote inicial más chico en móvil: menos imágenes simultáneas (#12) */
  protected readonly chunk = typeof window !== 'undefined' && window.innerWidth < 640 ? 48 : 120;

  protected readonly query = signal('');
  protected readonly region = signal<Region | ''>('');
  protected readonly year = signal<number | ''>('');
  protected readonly status = signal<Status>('');
  protected readonly sortBy = signal<Sort>('title');
  protected readonly visibleCount = signal(this.chunk);

  /** panel de filtros desplegable (#11) */
  protected readonly filtersOpen = signal(false);

  /** buscador por voz (#10) */
  protected readonly listening = signal(false);
  protected readonly voiceSupported =
    typeof window !== 'undefined' &&
    !!((window as unknown as Record<string, unknown>)['SpeechRecognition'] ||
       (window as unknown as Record<string, unknown>)['webkitSpeechRecognition']);
  private recognition: SpeechRecognitionLike | null = null;

  constructor() {
    addIcons({ calendarOutline, checkmarkDoneOutline, earthOutline, micOutline, optionsOutline, swapVerticalOutline });
    // los filtros se recuerdan entre visitas (paridad con la página HTML)
    try {
      const f = JSON.parse(localStorage.getItem(LS_FILTERS) ?? '{}');
      if (typeof f.q === 'string') this.query.set(f.q.slice(0, 100));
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
    this.collection.mode(); // el filtro de estado depende del criterio
    this.collection.owned();
    const list = this.catalog.games().filter((g) =>
      (!q || coincideBusqueda(g.search, q)) &&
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
      list.sort(porTitulo);
    }
    return list;
  });

  protected readonly visible = computed(() => this.filtered().slice(0, this.visibleCount()));

  /** cuántos filtros activos muestra el badge del botón Filtros */
  protected readonly activeFilters = computed(() => {
    let n = 0;
    if (this.region()) n++;
    if (this.year()) n++;
    if (this.status()) n++;
    if (this.sortBy() !== 'title') n++;
    return n;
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
    const search = (window as { __initialSearch?: string }).__initialSearch ?? '';
    const params = new URLSearchParams(search);
    if (params.has('testModal')) {
      const g = this.catalog.games().find((x) => x.eds.length >= 5);
      if (g) void this.openModal(g);
    }
    if (params.has('testFilters')) this.filtersOpen.set(true);
  }

  // ---------- filtros ----------

  protected onSearch(ev: CustomEvent): void {
    this.query.set((ev.detail as { value: string }).value ?? '');
    this.visibleCount.set(this.chunk);
  }

  protected setRegion(ev: CustomEvent): void {
    this.region.set((ev.detail as { value: Region | '' }).value);
    this.visibleCount.set(this.chunk);
  }

  protected setYear(ev: CustomEvent): void {
    this.year.set((ev.detail as { value: number | '' }).value);
    this.visibleCount.set(this.chunk);
  }

  protected setStatus(ev: CustomEvent): void {
    this.status.set((ev.detail as { value: Status }).value);
    this.visibleCount.set(this.chunk);
  }

  protected setSort(ev: CustomEvent): void {
    this.sortBy.set((ev.detail as { value: Sort }).value);
    this.visibleCount.set(this.chunk);
  }

  protected clearFilters(): void {
    this.region.set('');
    this.year.set('');
    this.status.set('');
    this.sortBy.set('title');
    this.visibleCount.set(this.chunk);
  }

  // ---------- voz (#10) ----------

  protected toggleVoice(): void {
    if (this.listening()) {
      this.recognition?.stop();
      return;
    }
    const win = window as unknown as Record<string, unknown>;
    const SR = (win['SpeechRecognition'] ?? win['webkitSpeechRecognition']) as
      (new () => SpeechRecognitionLike) | undefined;
    if (!SR) return;
    const rec = new SR();
    rec.lang = 'es-AR';
    rec.interimResults = true;
    rec.continuous = false;
    rec.onresult = (ev) => {
      const text = Array.from(ev.results, (r) => r[0]?.transcript ?? '').join(' ').trim();
      if (text) {
        this.query.set(text);
        this.visibleCount.set(this.chunk);
      }
    };
    rec.onend = () => this.listening.set(false);
    rec.onerror = () => this.listening.set(false);
    this.recognition = rec;
    this.listening.set(true);
    rec.start();
  }

  // ---------- lista ----------

  protected loadMore(ev: Event): void {
    this.visibleCount.update((n) => n + this.chunk);
    (ev as CustomEvent & { target: { complete: () => void } }).target.complete();
  }

  protected async openModal(game: Game): Promise<void> {
    const modal = await this.modalCtrl.create({
      component: EditionsModalComponent,
      componentProps: { game },
    });
    await modal.present();
  }
}

/** Título para ordenar: sin los signos del principio («.hack» va con la H, «&: Sora…» con la S). */
function claveTitulo(t: string): string {
  return t.replace(/^[^\p{L}\p{N}]+/u, '');
}

/**
 * Orden por título: primero los juegos con carátula (el 17 % no tiene ninguna,
 * casi todos japoneses, y como empiezan con signos llenaban el comienzo de la
 * lista de cajas vacías); después alfabético.
 */
export function porTitulo(a: Game, b: Game): number {
  const ca = a.eds.some((e) => !!e.c);
  const cb = b.eds.some((e) => !!e.c);
  if (ca !== cb) return ca ? -1 : 1;
  return claveTitulo(a.t).localeCompare(claveTitulo(b.t), 'es');
}
