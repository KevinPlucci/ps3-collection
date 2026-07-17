import { ChangeDetectionStrategy, Component, Input, OnInit, computed, inject, signal } from '@angular/core';
import {
  IonButton, IonButtons, IonContent, IonHeader, IonTitle, IonToolbar, ModalController,
} from '@ionic/angular/standalone';
import { BarcodeService } from '../../core/barcode.service';
import { ChecklistItem, ChecklistKind, ChecklistService } from '../../core/checklist.service';
import { GameInfo, GameInfoService } from '../../core/game-info.service';
import { Game, REGION_LABEL } from '../../core/models';
import { CoverImgComponent } from '../cover-img/cover-img.component';
import { EditionsModalComponent } from '../editions-modal/editions-modal.component';

type Tab = 'info' | 'trophy' | 'progress';

const TROPHY_CATS: [string, string][] = [
  ['bronce', '🥉'], ['plata', '🥈'], ['oro', '🥇'], ['platino', '🏆'],
];
const PROGRESS_CATS: [string, string][] = [
  ['principal', '🎯'], ['secundaria', '📌'], ['objeto', '💎'], ['otro', '📝'],
];
const CAT_ICON = new Map([...TROPHY_CATS, ...PROGRESS_CATS]);

/**
 * Detalle de un juego de Míos (#22): 3 cards seleccionables —
 * A Información (#23) · B Trofeos (#24) · C Porcentaje (#25).
 * @Input clásico a propósito: ModalController usa Object.assign.
 */
@Component({
  selector: 'app-game-detail-modal',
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

      <!-- las 3 cards para seleccionar -->
      <div class="cards">
        <button class="sel-card" [class.on]="tab() === 'info'" (click)="tab.set('info')">
          <span class="ico">📖</span>
          <span class="lbl">Información</span>
        </button>
        <button class="sel-card" [class.on]="tab() === 'trophy'" (click)="tab.set('trophy')">
          <span class="ico">🏆</span>
          <span class="lbl">Trofeos</span>
          @if (trophies().length) {
            <span class="mini">{{ doneCount(trophies()) }}/{{ trophies().length }}</span>
          }
        </button>
        <button class="sel-card" [class.on]="tab() === 'progress'" (click)="tab.set('progress')">
          <span class="ico">💯</span>
          <span class="lbl">Porcentaje</span>
          @if (progress().length) { <span class="mini">{{ progressPct() }}%</span> }
        </button>
      </div>

      <!-- ================= A · Información ================= -->
      @if (tab() === 'info') {
        <section class="pane">
          <div class="info-top">
            <div class="cover"><app-cover-img [serial]="game.eds[0].id"
                 [fallbackSerials]="allSerials" [overrideUrl]="barcodes.coverFor(game.eds[0].id)" /></div>
            <div class="facts">
              <div class="fact"><span>🕹 Consola</span><b>PlayStation 3</b></div>
              <div class="fact"><span>🗓 Lanzamiento</span><b>{{ launch }}</b></div>
              <div class="fact"><span>🌍 Regiones</span><b>{{ regions }}</b></div>
              <div class="fact"><span>💿 Ediciones</span><b>{{ game.eds.length }}</b></div>
            </div>
          </div>

          @if (infoLoading()) {
            <p class="desc muted">Buscando descripción…</p>
          } @else if (info(); as i) {
            <p class="desc">{{ i.extract }}</p>
            <a class="pill" [href]="i.url" target="_blank">
              📚 Leer más en Wikipedia ({{ i.lang }})</a>
          } @else {
            <p class="desc muted">Sin descripción disponible en Wikipedia para este título.</p>
          }

          <div class="row">
            <a class="pill" [href]="yt('trailer oficial')" target="_blank">🎬 Tráiler</a>
            <a class="pill" [href]="yt('gameplay')" target="_blank">▶️ Gameplay</a>
            <button class="pill" (click)="openEditions()">💿 Ver ediciones</button>
          </div>
        </section>
      }

      <!-- ================= B · Trofeos ================= -->
      @if (tab() === 'trophy') {
        <section class="pane">
          @if (trophies().length) {
            <div class="bar-line">
              <div class="bar"><i [style.width.%]="pct(trophies())"></i></div>
              <span>{{ doneCount(trophies()) }}/{{ trophies().length }} desbloqueados</span>
            </div>
          } @else {
            <p class="muted">
              Cargá los trofeos del juego y marcá los que ya desbloqueaste.
              La importación automática desde PSN está pendiente (necesita
              vincular tu cuenta — ver ticket #24).
            </p>
          }
          @for (i of trophies(); track i.id) {
            <label class="check" [class.done]="i.done">
              <input type="checkbox" [checked]="i.done" (change)="checklist.toggle(i.id)" />
              <span class="cat">{{ icon(i.category) }}</span>
              <span class="t">{{ i.title }}</span>
              <button class="del" (click)="$event.preventDefault(); checklist.remove(i.id)"
                      title="Borrar">✕</button>
            </label>
          }
          <form class="add" (submit)="$event.preventDefault(); add('trophy', title, cat.value); title.value = ''">
            <select #cat>
              @for (c of trophyCats; track c[0]) { <option [value]="c[0]">{{ c[1] }} {{ c[0] }}</option> }
            </select>
            <input #title type="text" maxlength="300" placeholder="Nombre del trofeo…" />
            <button type="submit" class="pill">＋ Agregar</button>
          </form>
        </section>
      }

      <!-- ================= C · Porcentaje ================= -->
      @if (tab() === 'progress') {
        <section class="pane">
          @if (progress().length) {
            <div class="bar-line">
              <div class="bar gold"><i [style.width.%]="progressPct()"></i></div>
              <span><b>{{ progressPct() }}%</b> · {{ doneCount(progress()) }}/{{ progress().length }}</span>
            </div>
          } @else {
            <p class="muted">
              Armá el checklist para el 100%: misiones principales, secundarias,
              objetos, etc. No existe una base pública con esta información
              (ver ticket #25), así que cada juego se arma a medida — una sola
              vez, y queda sincronizado en tu cuenta.
            </p>
          }
          @for (i of progress(); track i.id) {
            <label class="check" [class.done]="i.done">
              <input type="checkbox" [checked]="i.done" (change)="checklist.toggle(i.id)" />
              <span class="cat">{{ icon(i.category) }}</span>
              <span class="t">{{ i.title }}</span>
              <button class="del" (click)="$event.preventDefault(); checklist.remove(i.id)"
                      title="Borrar">✕</button>
            </label>
          }
          <form class="add" (submit)="$event.preventDefault(); add('progress', title2, cat2.value); title2.value = ''">
            <select #cat2>
              @for (c of progressCats; track c[0]) { <option [value]="c[0]">{{ c[1] }} {{ c[0] }}</option> }
            </select>
            <input #title2 type="text" maxlength="300" placeholder="Misión, objeto, tarea…" />
            <button type="submit" class="pill">＋ Agregar</button>
          </form>
        </section>
      }

    </ion-content>
  `,
  styleUrls: ['./game-detail-modal.component.scss'],
})
export class GameDetailModalComponent implements OnInit {
  @Input({ required: true }) game!: Game;

  protected readonly checklist = inject(ChecklistService);
  protected readonly barcodes = inject(BarcodeService);
  private readonly gameInfo = inject(GameInfoService);
  private readonly modalCtrl = inject(ModalController);

  protected readonly tab = signal<Tab>('info');
  protected readonly info = signal<GameInfo | null>(null);
  protected readonly infoLoading = signal(true);

  protected readonly trophyCats = TROPHY_CATS;
  protected readonly progressCats = PROGRESS_CATS;

  protected readonly trophies = computed(() => {
    this.checklist.items();
    return this.checklist.forGame(this.game.k, 'trophy');
  });

  protected readonly progress = computed(() => {
    this.checklist.items();
    return this.checklist.forGame(this.game.k, 'progress');
  });

  protected readonly progressPct = computed(() => {
    const list = this.progress();
    return list.length ? Math.round((this.doneCount(list) / list.length) * 100) : 0;
  });

  protected get allSerials(): string[] {
    return this.game.eds.map((e) => e.id);
  }

  protected get launch(): string {
    const ys = this.game.years;
    if (!ys.length) return 'sin fecha';
    return ys[0] === ys[ys.length - 1] ? String(ys[0]) : `${ys[0]}–${ys[ys.length - 1]}`;
  }

  protected get regions(): string {
    return this.game.regions.map((r) => REGION_LABEL[r]).join(', ');
  }

  async ngOnInit(): Promise<void> {
    this.info.set(await this.gameInfo.lookup(this.game.t));
    this.infoLoading.set(false);
  }

  protected yt(what: string): string {
    return 'https://www.youtube.com/results?search_query=' +
      encodeURIComponent(`${this.game.t} PS3 ${what}`);
  }

  protected icon(category?: string): string {
    return CAT_ICON.get(category ?? '') ?? '•';
  }

  protected doneCount(list: ChecklistItem[]): number {
    return list.filter((i) => i.done).length;
  }

  protected pct(list: ChecklistItem[]): number {
    return list.length ? (this.doneCount(list) / list.length) * 100 : 0;
  }

  protected add(kind: ChecklistKind, input: HTMLInputElement, category: string): void {
    this.checklist.add(this.game.k, kind, input.value, category);
  }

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
