import { ChangeDetectionStrategy, Component, Input, inject } from '@angular/core';
import { IonButton, IonButtons, IonContent, IonHeader, IonTitle, IonToolbar, ModalController } from '@ionic/angular';
import { TPipe } from '../../core/i18n';
import { Game } from '../../core/models';
import { PsBtnComponent } from '../ps3/ps-btn.component';
import { ForoJuegoComponent } from './foro-juego.component';

/** Las reseñas de un juego en su propio diálogo, para abrirlas desde el Catálogo. */
@Component({
  selector: 'app-foro-modal',
  standalone: true,
  imports: [TPipe, IonHeader, IonToolbar, IonTitle, IonButtons, IonButton, IonContent, PsBtnComponent, ForoJuegoComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-title>{{ game.t }}</ion-title>
        <ion-buttons slot="end">
          <ion-button class="volver" (click)="cerrar()" [attr.aria-label]="'Volver' | t"><app-ps-btn tipo="circulo" /> {{ 'Volver' | t }}</ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding"><app-foro-juego [game]="game" /></ion-content>
  `,
})
export class ForoModalComponent {
  /** @Input clásico: ModalController inyecta con Object.assign */
  @Input({ required: true }) game!: Game;
  private readonly modalCtrl = inject(ModalController);

  protected cerrar(): void {
    void this.modalCtrl.dismiss();
  }
}
