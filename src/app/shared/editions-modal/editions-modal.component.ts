import { ChangeDetectionStrategy, Component, Input, inject } from '@angular/core';
import {
  IonButton, IonButtons, IonContent, IonHeader, IonTitle, IonToolbar, ModalController,
} from '@ionic/angular/standalone';
import { CollectionService } from '../../core/collection.service';
import { Game, REGION_LABEL, REGION_SHORT } from '../../core/models';
import { CoverImgComponent } from '../cover-img/cover-img.component';

/**
 * Nota: @Input clásico a propósito — ModalController inyecta componentProps
 * con Object.assign, que no es compatible con signal inputs.
 */
@Component({
  selector: 'app-editions-modal',
  standalone: true,
  imports: [IonHeader, IonToolbar, IonTitle, IonButtons, IonButton, IonContent, CoverImgComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-title>{{ game.t }}</ion-title>
        <ion-buttons slot="end">
          <ion-button (click)="close()">Cerrar</ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      <p class="sub">{{ subtitle }}</p>
      <div class="eds">
        @for (e of game.eds; track e.id) {
          <div class="ed" [class.owned]="isOwned(e.id)">
            <div class="cover"><app-cover-img [serial]="e.id" /></div>
            <div class="ed-info">
              <div class="ed-title">{{ e.ft ?? game.t }}</div>
              <span>
                <span class="chip r-{{ short(e.r) }}">{{ label(e.r) }}</span> · {{ e.y || 's/f' }}
              </span>
              <span class="serial">
                {{ e.id }} ·
                <a [href]="'https://www.gametdb.com/PS3/' + e.id" target="_blank"
                   (click)="$event.stopPropagation()">ficha ↗</a>
              </span>
              <label class="ed-own" [class.on]="isOwned(e.id)">
                <input type="checkbox" [checked]="isOwned(e.id)" (change)="toggle(e.id, $event)" />
                La tengo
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
