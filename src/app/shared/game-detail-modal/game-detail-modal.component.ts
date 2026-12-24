import { ChangeDetectionStrategy, Component, Input, computed, inject, signal } from '@angular/core';
import {
  IonButton, IonButtons, IonContent, IonHeader, IonTitle, IonToolbar, ModalController,
} from '@ionic/angular';
import { ChecklistService } from '../../core/checklist.service';
import { Game } from '../../core/models';
import { PsnService } from '../../core/psn.service';
import { SinTrofeosService } from '../../core/sin-trofeos.service';
import { EditionsModalComponent } from '../editions-modal/editions-modal.component';
import { ForoJuegoComponent } from '../foro/foro-juego.component';
import { PsBtnComponent } from '../ps3/ps-btn.component';
import { XmbIconComponent } from '../ps3/xmb-icon.component';
import { InfoCardComponent } from './cards/info-card.component';
import { ProgressCardComponent } from './cards/progress-card.component';
import { TrophyCardComponent } from './cards/trophy-card.component';
import { TPipe } from '../../core/i18n';

type Tab = 'info' | 'trophy' | 'progress' | 'foro';

/**
 * Detalle de un juego de Míos: elige cuál de las 4 tarjetas mostrar.
 * Cada tarjeta se encarga de sus propios datos; este componente solo
 * mantiene la pestaña activa y los contadores del selector.
 *
 * @Input clásico a propósito: ModalController inyecta componentProps con
 * Object.assign, que no funciona con signal inputs.
 */
@Component({
  selector: 'app-game-detail-modal',
  standalone: true,
  imports: [TPipe, 
    IonHeader, IonToolbar, IonTitle, IonButtons, IonButton, IonContent,
    InfoCardComponent, TrophyCardComponent, ProgressCardComponent, ForoJuegoComponent, PsBtnComponent, XmbIconComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-title>{{ game.t }}</ion-title>
        <ion-buttons slot="end">
          <!-- como en la PS3: ○ vuelve -->
          <ion-button class="volver" (click)="close()" [attr.aria-label]="'Volver' | t">
            <app-ps-btn tipo="circulo" /><span class="volver-txt">{{ 'Volver' | t }}</span>
          </ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">

      <div class="cards">
        <button class="sel-card" [class.on]="tab() === 'info'" (click)="tab.set('info')">
          <app-xmb-icon class="ico" nombre="info" />
          <span class="lbl">{{ 'Información' | t }}</span>
        </button>
        <button class="sel-card" [class.on]="tab() === 'trophy'" (click)="tab.set('trophy')">
          <app-xmb-icon class="ico" nombre="trofeos" />
          <span class="lbl">{{ 'Trofeos' | t }}</span>
          @if (trophyTotal()) { <span class="mini">{{ trophyDone() }}/{{ trophyTotal() }}</span> }
          @else if (sinTrofeos.sinTrofeos(game) && !psn.forGame(game.k)) { <span class="mini">{{ 'sin trofeos' | t }}</span> }
        </button>
        <button class="sel-card" [class.on]="tab() === 'progress'" (click)="tab.set('progress')">
          <app-xmb-icon class="ico" nombre="progreso" />
          <span class="lbl">{{ 'Porcentaje' | t }}</span>
          @if (progressTotal()) { <span class="mini">{{ progressPct() }}%</span> }
        </button>
        <button class="sel-card" [class.on]="tab() === 'foro'" (click)="tab.set('foro')">
          <app-xmb-icon class="ico" nombre="comunidad" />
          <span class="lbl">{{ 'Reseñas' | t }}</span>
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
        @case ('foro') {
          <app-foro-juego [game]="game" />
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
  protected readonly psn = inject(PsnService);
  protected readonly sinTrofeos = inject(SinTrofeosService);

  constructor() {
    void this.sinTrofeos.cargar();
  }

  protected readonly tab = signal<Tab>('info');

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
