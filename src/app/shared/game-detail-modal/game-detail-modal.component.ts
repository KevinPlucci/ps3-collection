import { ChangeDetectionStrategy, Component, Input, computed, inject, signal } from '@angular/core';
import {
  IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonTitle, IonToolbar, ModalController,
} from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import { close } from 'ionicons/icons';
import { ChecklistService } from '../../core/checklist.service';
import { Game } from '../../core/models';
import { EditionsModalComponent } from '../editions-modal/editions-modal.component';
import { InfoCardComponent } from './cards/info-card.component';
import { ProgressCardComponent } from './cards/progress-card.component';
import { TrophyCardComponent } from './cards/trophy-card.component';

type Tab = 'info' | 'trophy' | 'progress';

/**
 * Detalle de un juego de Míos: elige cuál de las 3 tarjetas mostrar.
 * Cada tarjeta se encarga de sus propios datos; este componente solo
 * mantiene la pestaña activa y los contadores del selector.
 *
 * @Input clásico a propósito: ModalController inyecta componentProps con
 * Object.assign, que no funciona con signal inputs.
 */
@Component({
  selector: 'app-game-detail-modal',
  standalone: true,
  imports: [
    IonHeader, IonToolbar, IonTitle, IonButtons, IonButton, IonIcon, IonContent,
    InfoCardComponent, TrophyCardComponent, ProgressCardComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-title>{{ game.t }}</ion-title>
        <ion-buttons slot="end">
          <ion-button (click)="close()" aria-label="Cerrar">
            <ion-icon slot="icon-only" name="close" />
          </ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">

      <div class="cards">
        <button class="sel-card" [class.on]="tab() === 'info'" (click)="tab.set('info')">
          <span class="ico">📖</span>
          <span class="lbl">Información</span>
        </button>
        <button class="sel-card" [class.on]="tab() === 'trophy'" (click)="tab.set('trophy')">
          <span class="ico">🏆</span>
          <span class="lbl">Trofeos</span>
          @if (trophyTotal()) { <span class="mini">{{ trophyDone() }}/{{ trophyTotal() }}</span> }
        </button>
        <button class="sel-card" [class.on]="tab() === 'progress'" (click)="tab.set('progress')">
          <span class="ico">💯</span>
          <span class="lbl">Porcentaje</span>
          @if (progressTotal()) { <span class="mini">{{ progressPct() }}%</span> }
        </button>
      </div>

      @switch (tab()) {
        @case ('info') {
          <app-info-card [game]="game" (editions)="openEditions()" />
        }
        @case ('trophy') {
          <app-trophy-card [game]="game" />
        }
        @case ('progress') {
          <app-progress-card [game]="game" />
        }
      }

    </ion-content>
  `,
  styleUrls: ['./game-detail-modal.component.scss'],
})
export class GameDetailModalComponent {
  @Input({ required: true }) game!: Game;

  private readonly checklist = inject(ChecklistService);
  private readonly modalCtrl = inject(ModalController);

  protected readonly tab = signal<Tab>('info');

  constructor() {
    addIcons({ close });
  }

  private readonly trophies = computed(() => {
    this.checklist.items();
    return this.checklist.forGame(this.game.k, 'trophy');
  });
  protected readonly trophyTotal = computed(() => this.trophies().length);
  protected readonly trophyDone = computed(() => this.trophies().filter((t) => t.done).length);

  private readonly progressItems = computed(() => {
    this.checklist.items();
    return this.checklist.forGame(this.game.k, 'progress');
  });
  protected readonly progressTotal = computed(() => this.progressItems().length);
  protected readonly progressPct = computed(() => {
    const list = this.progressItems();
    if (!list.length) return 0;
    return Math.round((list.filter((i) => i.done).length / list.length) * 100);
  });

  protected async openEditions(): Promise<void> {
    const modal = await this.modalCtrl.create({
      component: EditionsModalComponent,
      componentProps: { game: this.game },
    });
    await modal.present();
  }

  protected close(): void {
    void this.modalCtrl.dismiss();
  }
}
