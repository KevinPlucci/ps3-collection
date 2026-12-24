import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { ModalController } from '@ionic/angular';
import { Edition, Game } from '../../core/models';
import { CoverImgComponent } from '../cover-img/cover-img.component';

/**
 * Un juego en una lista: carátula, título, una línea de detalle y (como
 * contenido) lo que va a la derecha. Al tocarlo se abre su detalle.
 */
@Component({
  selector: 'app-juego-fila',
  standalone: true,
  imports: [CoverImgComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" class="fila" (click)="abrir()">
      <span class="tapa"><app-cover-img [edition]="muestra()" [fallbacks]="game().eds" /></span>
      <span class="txt"><b>{{ titulo() || game().t }}</b>@if (detalle()) { <small>{{ detalle() }}</small> }</span>
      <span class="valor"><ng-content /></span>
    </button>
  `,
  styles: [`
    .fila {
      display: grid; grid-template-columns: 38px minmax(0, 1fr) auto; align-items: center; gap: 12px;
      width: 100%; padding: 7px 8px; text-align: left; background: none; border: 0; border-radius: 8px;
      border-bottom: 1px solid var(--app-border); color: var(--ion-text-color); font: inherit; cursor: pointer;
    }
    .fila:hover { background: rgba(var(--tinta-rgb), 0.07); }
    .tapa { width: 38px; aspect-ratio: 3 / 3.45; border-radius: 3px; overflow: hidden; }
    .txt { min-width: 0; }
    b { display: block; font-size: 0.88rem; font-weight: 500; line-height: 1.3; overflow-wrap: anywhere; }
    small { color: var(--ps3-texto-suave); font-size: 0.74rem; }
    .valor { font-size: 0.88rem; font-variant-numeric: tabular-nums; white-space: nowrap; }
  `],
})
export class JuegoFilaComponent {
  readonly game = input.required<Game>();
  readonly edition = input<Edition>();
  readonly titulo = input('');
  readonly detalle = input('');
  protected readonly muestra = computed(() => this.edition() ?? this.game().eds[0]);
  private readonly modalCtrl = inject(ModalController);

  protected async abrir(): Promise<void> {
    // con import(): el detalle es pesado y las listas no lo necesitan para mostrarse
    const { GameDetailModalComponent } = await import('../game-detail-modal/game-detail-modal.component');
    const modal = await this.modalCtrl.create({ component: GameDetailModalComponent, componentProps: { game: this.game() } });
    await modal.present();
  }
}
