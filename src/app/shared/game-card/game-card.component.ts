import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { heart, heartOutline } from 'ionicons/icons';
import { CollectionService } from '../../core/collection.service';
import { Game, REGION_SHORT } from '../../core/models';
import { WishlistService } from '../../core/wishlist.service';
import { CoverImgComponent } from '../cover-img/cover-img.component';
import { TPipe } from '../../core/i18n';

@Component({
  selector: 'app-game-card',
  standalone: true,
  imports: [TPipe, CoverImgComponent, IonIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="card" [class.owned]="ownedCount() > 0" (click)="open.emit(game())">
      <div class="cover" [class.bw]="ownedCount() === 0 && !wished()">
        <app-cover-img [edition]="game().eds[0]" [fallbacks]="game().eds" />
        <button type="button" class="wish" [class.on]="wished()" (click)="toggleWish($event)"
                [title]="(wished() ? 'Sacar de la wishlist' : 'Lo quiero') | t"
                [attr.aria-label]="((wished() ? 'Sacar de la wishlist' : 'Lo quiero') | t) + ': ' + game().t">
          <ion-icon [name]="wished() ? 'heart' : 'heart-outline'" aria-hidden="true" />
        </button>
        @if (ownedCount() > 0) {
          <div class="tick">{{ game().eds.length > 1 ? ownedCount() + '/' + game().eds.length : '✔' }}</div>
        }
        @if (game().eds.length > 1) {
          <div class="multi">{{ game().eds.length }} {{ 'ediciones' | t }}</div>
        }
      </div>
      <div class="info">
        <!-- botón para llegar con Tab y abrir con Enter; sin (click) propio: el
             clic sube hasta la tarjeta y, con los dos, abriría dos ventanas -->
        <button type="button" class="title" aria-haspopup="dialog">{{ game().t }}</button>
        <div class="meta">
          @for (r of game().regions; track r) {
            <span class="chip r-{{ short(r) }}">{{ short(r) }}</span>
          }
          <span class="chip">{{ yearText() }}</span>
          @for (b of boxTypes(); track b.label) {
            <span class="chip box" [title]="'Edición {0}' | t: (b.label | t)">{{ b.icon }}</span>
          }
        </div>
        @if (game().eds.length === 1) {
          <!-- label: el texto también marca; el aria-label dice de qué juego es la casilla -->
          <label class="own-row" [class.on]="ownedCount() > 0" (click)="$event.stopPropagation()">
            <input type="checkbox" name="loTengo" [checked]="ownedCount() > 0" (change)="toggleSingle($event)"
                   [attr.aria-label]="('Lo tengo' | t) + ': ' + game().t" />
            <span>{{ 'Lo tengo' | t }}</span>
          </label>
        } @else {
          <div class="own-row" [class.on]="ownedCount() > 0">
            <span>{{ ownedCount() ? ('Tengo {0} de {1}' | t: ownedCount() : game().eds.length) : ('Ver ediciones →' | t) }}</span>
          </div>
        }
      </div>
    </div>
  `,
  styleUrls: ['./game-card.component.scss'],
})
export class GameCardComponent {
  readonly game = input.required<Game>();
  readonly open = output<Game>();

  private readonly collection = inject(CollectionService);
  private readonly wishlist = inject(WishlistService);

  constructor() {
    addIcons({ heart, heartOutline });
  }

  protected readonly ownedCount = computed(() => {
    this.collection.owned(); // dependencia reactiva
    return this.collection.ownedInGroup(this.game());
  });

  protected readonly wished = computed(() => {
    this.wishlist.items(); // dependencia reactiva
    return this.wishlist.has(this.game().k);
  });

  /** íconos por tipo de reedición (#13) — máx. 2 para no saturar la tarjeta */
  private static readonly BOX_ICON: Record<string, string> = {
    'The Best': '🎖️',
    'Greatest Hits': '🏆',
    'Coleccionista': '💎',
    'Edición limitada': '✨',
    'Edición especial': '⭐',
    'Reedición': '♻️',
  };

  protected readonly boxTypes = computed(() => {
    const seen = new Set<string>();
    const out: { icon: string; label: string }[] = [];
    for (const e of this.game().eds) {
      if (e.v && !seen.has(e.v)) {
        seen.add(e.v);
        out.push({ icon: GameCardComponent.BOX_ICON[e.v] ?? '📦', label: e.v });
      }
      if (out.length === 2) break;
    }
    return out;
  });

  protected toggleWish(ev: Event): void {
    ev.stopPropagation();
    this.wishlist.toggle(this.game().k);
  }

  protected short(r: string): string {
    return REGION_SHORT[r as keyof typeof REGION_SHORT] ?? r;
  }

  protected yearText(): string {
    const ys = this.game().years;
    if (!ys.length) return 's/f';
    return ys[0] === ys[ys.length - 1] ? String(ys[0]) : `${ys[0]}–${ys[ys.length - 1]}`;
  }

  protected toggleSingle(ev: Event): void {
    this.collection.toggle(this.game().eds[0].id, (ev.target as HTMLInputElement).checked);
  }
}
