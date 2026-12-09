import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import {
  IonContent, IonIcon, IonInfiniteScroll, IonInfiniteScrollContent, IonSelect, IonSelectOption, ModalController, ToastController,
} from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import { closeOutline, downloadOutline, searchOutline, shareSocialOutline, trashOutline } from 'ionicons/icons';
import { CatalogService } from '../../core/catalog.service';
import { MonedaService } from '../../core/moneda.service';
import { CollectionService } from '../../core/collection.service';
import { Edition, Game, REGION_LABEL, Region, coincideBusqueda, normalize } from '../../core/models';
import { LIMITE, leerPrecio } from '../../core/validacion';
import { Priority, WishItem, WishlistService } from '../../core/wishlist.service';
import { CoverImgComponent } from '../../shared/cover-img/cover-img.component';
import { PrecioPipe } from '../../shared/precio.pipe';
import { EditionsModalComponent } from '../../shared/editions-modal/editions-modal.component';
import { XmbIconComponent } from '../../shared/ps3/xmb-icon.component';
import { TPipe, t } from '../../core/i18n';
import { compartirTexto, downloadFile } from '../../core/download';
import { wishlistCsv, wishlistTexto } from '../../core/wishlist-export';

interface WishRow {
  wish: WishItem;
  game: Game;
  ownedEds: number;
  /** la edición exacta que se busca, si se eligió una */
  edicion: Edition | undefined;
}

@Component({
  selector: 'app-wishlist',
  standalone: true,
  imports: [TPipe, 
    IonContent, IonSelect, IonSelectOption, IonIcon, IonInfiniteScroll, IonInfiniteScrollContent,
    CoverImgComponent, XmbIconComponent, PrecioPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './wishlist.page.html',
  styleUrls: ['./wishlist.page.scss'],
})
export class WishlistPage implements OnInit {
  protected readonly catalog = inject(CatalogService);
  protected readonly collection = inject(CollectionService);
  protected readonly wishlist = inject(WishlistService);
  protected readonly moneda = inject(MonedaService);
  private readonly modalCtrl = inject(ModalController);
  private readonly toastCtrl = inject(ToastController);

  protected readonly REGION_LABEL = REGION_LABEL;
  protected readonly PRIORITY_LABEL: Record<Priority, string> = { 1: 'Alta', 3: 'Media', 5: 'Baja' };

  private readonly byKey = computed(() => {
    const map = new Map<string, Game>();
    for (const g of this.catalog.games()) map.set(g.k, g);
    return map;
  });

  protected readonly rows = computed<WishRow[]>(() => {
    this.collection.owned(); // reactividad para ownedEds
    const byKey = this.byKey();
    return this.wishlist
      .sorted()
      .map((wish) => {
        const game = byKey.get(wish.k);
        if (!game) return null;
        const edicion = wish.serial ? game.eds.find((e) => e.id === wish.serial) : undefined;
        return { wish, game, ownedEds: this.collection.ownedInGroup(game), edicion };
      })
      .filter((r): r is WishRow => r !== null);
  });

  /** Búsqueda por título o serial dentro de la wishlist. */
  protected readonly query = signal('');

  protected readonly filtradas = computed<WishRow[]>(() => {
    const q = normalize(this.query().trim());
    const rows = this.rows();
    return q ? rows.filter((r) => coincideBusqueda(r.game.search, q)) : rows;
  });

  /**
   * Filas en pantalla: de a tandas, que se suman al bajar. Con cientos de
   * buscados, armar todas juntas (dos selectores de Ionic por fila) trababa
   * la pantalla varios segundos.
   */
  private static readonly TANDA = 30;
  private readonly cuantas = signal(WishlistPage.TANDA);
  protected readonly visibles = computed(() => this.filtradas().slice(0, this.cuantas()));

  protected buscar(valor: string): void {
    this.query.set(valor);
    this.cuantas.set(WishlistPage.TANDA);
  }

  protected mas(ev: Event): void {
    this.cuantas.update((n) => n + WishlistPage.TANDA);
    (ev as CustomEvent & { target: { complete: () => void } }).target.complete();
  }

  /** La lista entera (no solo lo filtrado) en CSV: en la web se descarga, en Android se comparte. */
  protected async exportar(): Promise<void> {
    const formato = (usd: number) => this.moneda.formato(usd);
    const hoy = new Date().toISOString().slice(0, 10);
    try {
      await downloadFile(`wishlist-ps3-${hoy}.csv`, wishlistCsv(this.rows(), formato), 'text/csv;charset=utf-8');
    } catch {
      await this.aviso(t('No se pudo exportar la wishlist.'));
    }
  }

  /** La lista como texto (WhatsApp, mail…); sin menú de compartir, queda copiada. */
  protected async compartir(): Promise<void> {
    const formato = (usd: number) => this.moneda.formato(usd);
    try {
      const r = await compartirTexto(t('Juegos de PS3 que busco'), wishlistTexto(this.rows(), formato));
      if (r === 'copiado') await this.aviso(t('Lista copiada: pegala donde quieras.'));
    } catch {
      await this.aviso(t('No se pudo compartir la lista.'));
    }
  }

  private async aviso(message: string): Promise<void> {
    const toast = await this.toastCtrl.create({ message, duration: 2500, position: 'bottom' });
    await toast.present();
  }

  /** Cuántos buscás por prioridad, para el resumen. */
  protected readonly altas = computed(() => this.rows().filter((r) => r.wish.priority === 1).length);

  constructor() {
    addIcons({ trashOutline, searchOutline, closeOutline, shareSocialOutline, downloadOutline });
  }

  async ngOnInit(): Promise<void> {
    await this.catalog.load();
    // gancho de testing visual: ?testDemo=1 siembra una wishlist de ejemplo (en memoria)
    const search = (window as { __initialSearch?: string }).__initialSearch ?? '';
    if (new URLSearchParams(search).has('testDemo') && this.wishlist.count() === 0) {
      const games = this.catalog.games().filter((g) => g.eds.length >= 3).slice(0, 6);
      const priorities: Priority[] = [1, 1, 3, 3, 5, 5];
      this.wishlist.seedDemo(games.map((g, i) => ({
        k: g.k,
        priority: priorities[i],
        region: i % 2 === 0 ? g.regions[0] : undefined,
        maxPrice: i < 4 ? (i + 1) * 15 : undefined,
        added: '2026-07-1' + i,
      })));
    }
  }

  protected setPriority(k: string, ev: CustomEvent): void {
    this.wishlist.update(k, { priority: Number((ev.detail as { value: string }).value) as Priority });
  }

  /** Qué edición se busca, en un solo selector: '' cualquiera · 'r:PAL' una región · 'e:BLES00158' esa edición. */
  protected edicionElegida(w: WishItem): string {
    return w.serial ? `e:${w.serial}` : w.region ? `r:${w.region}` : '';
  }

  protected setEdicion(r: WishRow, ev: CustomEvent): void {
    const value = String((ev.detail as { value: string }).value ?? '');
    if (value.startsWith('e:')) {
      const ed = r.game.eds.find((e) => e.id === value.slice(2));
      // la edición trae su región: así el precio de mercado y el filtro siguen andando
      if (ed) this.wishlist.update(r.wish.k, { serial: ed.id, region: ed.r });
    } else if (value.startsWith('r:')) {
      this.wishlist.update(r.wish.k, { serial: undefined, region: value.slice(2) as Region });
    } else {
      this.wishlist.update(r.wish.k, { serial: undefined, region: undefined });
    }
  }

  protected readonly LIMITE = LIMITE;
  /** precio rechazado y por qué (en la fila de ese juego) */
  protected readonly priceErr = signal<{ k: string; msg: string } | null>(null);

  /** El precio máximo (guardado en dólares) en la moneda elegida, para el campo. */
  protected enMoneda(usd: number | undefined): string {
    if (usd === undefined) return '';
    const v = this.moneda.desdeUsd(usd);
    return String(this.moneda.activa() === 'ARS' ? Math.round(v) : v);
  }

  protected setMaxPrice(k: string, ev: Event): void {
    const input = ev.target as HTMLInputElement;
    // se escribe en la moneda elegida y se guarda en dólares (lo que va a la nube)
    const escrito = input.value.trim().replace(',', '.');
    const enUsd = escrito && Number.isFinite(Number(escrito)) && Number(escrito) > 0
      ? String(this.moneda.aUsd(Number(escrito)))
      : input.value;
    // badInput: el campo numérico tiene texto que no pudo leer (queda value = '')
    const { valor, error } = leerPrecio(enUsd, input.validity.badInput);
    if (error) {
      // antes un valor inválido borraba el tope sin avisar: ahora vuelve el anterior
      this.priceErr.set({ k, msg: error });
      input.value = this.enMoneda(this.wishlist.items().get(k)?.maxPrice);
      return;
    }
    this.priceErr.set(null);
    input.value = this.enMoneda(valor);
    this.wishlist.update(k, { maxPrice: valor });
  }

  protected async openModal(game: Game): Promise<void> {
    const modal = await this.modalCtrl.create({
      component: EditionsModalComponent,
      componentProps: { game },
    });
    await modal.present();
  }
}
