import { ChangeDetectionStrategy, Component, Input, inject } from '@angular/core';
import {
  IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonTitle, IonToolbar, ModalController,
} from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import { heart, heartOutline } from 'ionicons/icons';
import { BarcodeService } from '../../core/barcode.service';
import { CollectionService } from '../../core/collection.service';
import { Edition, Game, REGION_LABEL, REGION_SHORT } from '../../core/models';
import { PricesService } from '../../core/prices.service';
import { MonedaService } from '../../core/moneda.service';
import { WishlistService } from '../../core/wishlist.service';
import { CoverImgComponent } from '../cover-img/cover-img.component';
import { PsBtnComponent } from '../ps3/ps-btn.component';
import { TPipe, t } from '../../core/i18n';

/**
 * Nota: @Input clásico a propósito — ModalController inyecta componentProps
 * con Object.assign, que no es compatible con signal inputs.
 */
@Component({
  selector: 'app-editions-modal',
  standalone: true,
  imports: [TPipe, 
    IonHeader, IonToolbar, IonTitle, IonButtons, IonButton, IonContent, IonIcon, CoverImgComponent, PsBtnComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-title>{{ game.t }}</ion-title>
        <ion-buttons slot="end">
          <ion-button (click)="toggleWish()" [color]="wished ? 'danger' : 'medium'"
                      [attr.aria-label]="wished ? 'Sacar de la wishlist' : 'Agregar a la wishlist'">
            <ion-icon slot="start" [name]="wished ? 'heart' : 'heart-outline'" />
            <span class="wish-label">{{ (wished ? 'En wishlist' : 'Lo quiero') | t }}</span>
          </ion-button>
          <ion-button class="volver" (click)="close()" [attr.aria-label]="'Volver' | t">
            <app-ps-btn tipo="circulo" /><span class="volver-txt">{{ 'Volver' | t }}</span>
          </ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      <p class="sub">{{ subtitle }}</p>
      <div class="eds">
        @for (e of game.eds; track e.id) {
          <div class="ed" [class.owned]="isOwned(e.id)">
            <div class="cover">
              <app-cover-img [edition]="e" [fallbacks]="game.eds" [overrideUrl]="barcodes.coverFor(e.id)" />
            </div>
            <div class="ed-info">
              <div class="ed-title">{{ e.ft ?? game.t }}</div>
              <span class="chips-row">
                <span class="chip r-{{ short(e.r) }}">{{ label(e.r) }}</span>
                <span class="chip box" [class.reissue]="!!e.v">{{ (e.v ?? 'Black Label') | t }}</span>
                <span>{{ e.y || ('s/f' | t) }}</span>
              </span>
              <span class="serial-code">{{ e.id }}</span>
              <span class="links">
                <a class="pill" [href]="'https://www.gametdb.com/PS3/' + e.id" target="_blank"
                   (click)="$event.stopPropagation()">{{ 'Ficha' | t }}</a>
                <a class="pill" [href]="priceUrl(e)" target="_blank"
                   (click)="$event.stopPropagation()" [title]="'Precio de mercado en PriceCharting' | t">{{ 'Precio' | t }}</a>
              </span>
              @if (priceLine(e.id); as pl) {
                <span class="price">{{ pl }}</span>
              }
              <label class="ed-own" [class.on]="isOwned(e.id)">
                <input type="checkbox" name="tengoEdicion" [checked]="isOwned(e.id)" (change)="toggle(e.id, $event)" />
                {{ 'La tengo' | t }}
              </label>
            </div>
          </div>
        }
      </div>
    </ion-content>
  `,
  styleUrls: ['./editions-modal.component.scss'],
})
export class EditionsModalComponent {
  @Input({ required: true }) game!: Game;

  private readonly modalCtrl = inject(ModalController);
  private readonly collection = inject(CollectionService);
  private readonly wishlist = inject(WishlistService);
  private readonly prices = inject(PricesService);
  private readonly moneda = inject(MonedaService);
  protected readonly barcodes = inject(BarcodeService);

  /** Búsqueda en PriceCharting con el catálogo regional correcto (consulta gratuita). */
  protected priceUrl(e: Edition): string {
    const consoleName =
      e.r === 'PAL' ? 'pal playstation 3'
      : e.r === 'NTSC-U' ? 'playstation 3'
      : 'jp playstation 3'; // JP/Asia/Corea: catálogo japonés, el más cercano
    const q = encodeURIComponent(`${this.game.t} ${consoleName}`);
    return `https://www.pricecharting.com/search-products?type=prices&q=${q}`;
  }

  /** "US$ 12 suelto · US$ 19 completo · US$ 45 nuevo" (o en pesos) o null si no hay datos. */
  protected priceLine(serial: string): string | null {
    this.prices.prices(); // dependencia reactiva
    this.moneda.activa();
    const p = this.prices.get(serial);
    if (!p) return null;
    const parts: string[] = [];
    if (p.loose !== undefined) parts.push(t('{0} suelto', this.moneda.formato(p.loose)));
    if (p.cib !== undefined) parts.push(t('{0} completo', this.moneda.formato(p.cib)));
    if (p.nuevo !== undefined) parts.push(t('{0} nuevo', this.moneda.formato(p.nuevo)));
    return parts.length ? parts.join(' · ') : null;
  }

  constructor() {
    addIcons({ heart, heartOutline });
  }

  protected get wished(): boolean {
    this.wishlist.items(); // dependencia reactiva
    return this.wishlist.has(this.game.k);
  }

  protected toggleWish(): void {
    this.wishlist.toggle(this.game.k);
  }

  protected get subtitle(): string {
    const g = this.game;
    const regs = g.regions.map((r) => REGION_LABEL[r]).join(', ');
    const n = g.eds.length;
    const ys = g.years;
    const yearTxt = ys.length
      ? ' · ' + (ys[0] === ys[ys.length - 1] ? ys[0] : `${ys[0]}–${ys[ys.length - 1]}`)
      : '';
    return `${n} ${n === 1 ? 'edición' : 'ediciones'} · ${regs}${yearTxt}`;
  }

  protected isOwned(id: string): boolean {
    return this.collection.isOwned(id);
  }

  protected toggle(id: string, ev: Event): void {
    this.collection.toggle(id, (ev.target as HTMLInputElement).checked);
  }

  protected short(r: string): string {
    return REGION_SHORT[r as keyof typeof REGION_SHORT] ?? r;
  }

  protected label(r: string): string {
    return REGION_LABEL[r as keyof typeof REGION_LABEL] ?? r;
  }

  protected close(): void {
    this.modalCtrl.dismiss();
  }
}
