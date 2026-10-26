import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { IonContent, IonIcon, IonSelect, IonSelectOption, ModalController } from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import { trashOutline } from 'ionicons/icons';
import { CatalogService } from '../../core/catalog.service';
import { CollectionService } from '../../core/collection.service';
import { PricesService } from '../../core/prices.service';
import { Game, REGION_LABEL } from '../../core/models';
import { LIMITE, leerPrecio } from '../../core/validacion';
import { Priority, WishItem, WishlistService } from '../../core/wishlist.service';
import { CoverImgComponent } from '../../shared/cover-img/cover-img.component';
import { EditionsModalComponent } from '../../shared/editions-modal/editions-modal.component';
import { XmbIconComponent } from '../../shared/ps3/xmb-icon.component';

interface WishRow {
  wish: WishItem;
  game: Game;
  ownedEds: number;
}

@Component({
  selector: 'app-wishlist',
  standalone: true,
  imports: [
    IonContent, IonSelect, IonSelectOption, IonIcon, CoverImgComponent, XmbIconComponent, DecimalPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './wishlist.page.html',
  styleUrls: ['./wishlist.page.scss'],
})
export class WishlistPage implements OnInit {
  protected readonly catalog = inject(CatalogService);
  protected readonly collection = inject(CollectionService);
  protected readonly wishlist = inject(WishlistService);
  protected readonly prices = inject(PricesService);
  private readonly modalCtrl = inject(ModalController);

  /** Precio de mercado más barato entre las ediciones (respetando región preferida). */
  protected market(r: WishRow): number | null {
    this.prices.prices(); // dependencia reactiva
    const eds = r.wish.region
      ? r.game.eds.filter((e) => e.r === r.wish.region)
      : r.game.eds;
    const values = eds
      .map((e) => this.prices.best(e.id))
      .filter((v): v is number => v !== undefined);
    return values.length ? Math.min(...values) : null;
  }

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
        return game ? { wish, game, ownedEds: this.collection.ownedInGroup(game) } : null;
      })
      .filter((r): r is WishRow => r !== null);
  });

  constructor() {
    addIcons({ trashOutline });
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

  protected setRegion(k: string, ev: CustomEvent): void {
    const value = (ev.detail as { value: string }).value;
    this.wishlist.update(k, { region: (value || undefined) as WishItem['region'] });
  }

  protected readonly LIMITE = LIMITE;
  /** precio rechazado y por qué (en la fila de ese juego) */
  protected readonly priceErr = signal<{ k: string; msg: string } | null>(null);

  protected setMaxPrice(k: string, ev: Event): void {
    const input = ev.target as HTMLInputElement;
    // badInput: el campo numérico tiene texto que no pudo leer (queda value = '')
    const { valor, error } = leerPrecio(input.value, input.validity.badInput);
    if (error) {
      // antes un valor inválido borraba el tope sin avisar: ahora vuelve el anterior
      this.priceErr.set({ k, msg: error });
      input.value = String(this.wishlist.items().get(k)?.maxPrice ?? '');
      return;
    }
    this.priceErr.set(null);
    input.value = valor === undefined ? '' : String(valor);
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
