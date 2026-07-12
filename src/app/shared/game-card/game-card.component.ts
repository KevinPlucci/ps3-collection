import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { IonIcon } from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import { heart, heartOutline } from 'ionicons/icons';
import { CollectionService } from '../../core/collection.service';
import { Game, REGION_SHORT } from '../../core/models';
import { WishlistService } from '../../core/wishlist.service';
import { CoverImgComponent } from '../cover-img/cover-img.component';

@Component({
  selector: 'app-game-card',
  standalone: true,
  imports: [CoverImgComponent, IonIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="card" [class.owned]="ownedCount() > 0" (click)="open.emit(game())">
      <div class="cover">
        <app-cover-img [serial]="game().eds[0].id" [fallbackSerials]="allSerials()" />
        <button class="wish" [class.on]="wished()" (click)="toggleWish($event)"
                [title]="wished() ? 'Sacar de la wishlist' : 'Lo quiero'">
          <ion-icon [name]="wished() ? 'heart' : 'heart-outline'" />
        </button>
        @if (ownedCount() > 0) {
          <div class="tick">{{ game().eds.length > 1 ? ownedCount() + '/' + game().eds.length : '✔' }}</div>
        }
        @if (game().eds.length > 1) {
          <div class="multi">{{ game().eds.length }} ediciones</div>
        }
      </div>
      <div class="info">
        <div class="title">{{ game().t }}</div>
        <div class="meta">
          @for (r of game().regions; track r) {
            <span class="chip r-{{ short(r) }}">{{ short(r) }}</span>
          }
          <span class="chip">{{ yearText() }}</span>
        </div>
        <div class="own-row" [class.on]="ownedCount() > 0">
          @if (game().eds.length === 1) {
            <input type="checkbox" [checked]="ownedCount() > 0"
                   (click)="$event.stopPropagation()" (change)="toggleSingle($event)" />
            <span>Lo tengo</span>
          } @else {
            <span>{{ ownedCount() ? 'Tengo ' + ownedCount() + ' de ' + game().eds.length : 'Ver ediciones →' }}</span>
          }
        </div>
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

  protected toggleWish(ev: Event): void {
    ev.stopPropagation();
    this.wishlist.toggle(this.game().k);
  }

  protected readonly allSerials = computed(() => this.game().eds.map((e) => e.id));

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
