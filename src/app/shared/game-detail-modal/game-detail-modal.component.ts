import { ChangeDetectionStrategy, Component, Input, OnInit, computed, inject, signal } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import {
  IonButton, IonButtons, IonContent, IonHeader, IonSpinner, IonTitle, IonToolbar, ModalController,
} from '@ionic/angular/standalone';
import { AuthService } from '../../core/auth.service';
import { BarcodeService } from '../../core/barcode.service';
import { ChecklistItem, ChecklistKind, ChecklistService } from '../../core/checklist.service';
import { GameInfo, GameInfoService } from '../../core/game-info.service';
import { Game, REGION_LABEL, normalize } from '../../core/models';
import { PsnService } from '../../core/psn.service';
import { SupabaseService } from '../../core/supabase.service';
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
  imports: [IonHeader, IonToolbar, IonTitle, IonButtons, IonButton, IonContent, IonSpinner, CoverImgComponent],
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
            <button class="pill" [class.on]="videoKind() === 'trailer'" (click)="play('trailer')">
              @if (videoLoading() === 'trailer') { <ion-spinner name="dots" /> } @else { 🎬 }
              Tráiler
            </button>
            <button class="pill" [class.on]="videoKind() === 'gameplay'" (click)="play('gameplay')">
              @if (videoLoading() === 'gameplay') { <ion-spinner name="dots" /> } @else { ▶️ }
              Gameplay
            </button>
            <button class="pill" (click)="openEditions()">💿 Ver ediciones</button>
          </div>

          <!-- reproductor embebido en el mismo modal (2-A) -->
          @if (videoUrl(); as url) {
            <div class="player">
              <iframe [src]="url" title="Video" frameborder="0"
                      allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                      allowfullscreen></iframe>
              <button class="player-close" (click)="closeVideo()" title="Cerrar video">✕</button>
            </div>
          } @else if (videoError()) {
            <p class="muted">{{ videoError() }}</p>
          }
        </section>
      }

      <!-- ================= B · Trofeos ================= -->
      @if (tab() === 'trophy') {
        <section class="pane">
          @if (psn.forGame(game.k); as p) {
            <p class="import-ok">🏆 En tu cuenta PSN: {{ p.progress }}% ({{ p.earned }}/{{ p.total }} trofeos)</p>
          }
          @if (trophies().length) {
            <div class="bar-line">
              <div class="bar"><i [style.width.%]="pct(trophies())"></i></div>
              <span>{{ doneCount(trophies()) }}/{{ trophies().length }} desbloqueados</span>
            </div>
          } @else {
            <p class="muted">
              Cargá los trofeos del juego y marcá los que ya desbloqueaste — o
              importalos directo de tu cuenta PSN con el botón de abajo.
            </p>
          }
          <div class="row">
            <button class="pill" [disabled]="importing()" (click)="importPsn()">
              @if (importing()) { <ion-spinner name="dots" /> Importando… }
              @else { 🎮 Importar de PSN }
            </button>
          </div>
          @if (importMsg()) { <p class="import-ok">{{ importMsg() }}</p> }
          @if (importErr()) { <p class="muted">{{ importErr() }}</p> }

          <!-- filtro por tipo de trofeo -->
          @if (trophies().length) {
            <div class="tro-filter">
              <button [class.on]="troFilter() === ''" (click)="troFilter.set('')">Todos</button>
              @for (c of filterCats; track c[0]) {
                <button [class.on]="troFilter() === c[0]" (click)="troFilter.set(c[0])">
                  {{ c[1] }} {{ c[0] }} ({{ countByCat(c[0]) }})
                </button>
              }
            </div>
          }

          @for (i of filteredTrophies(); track i.id) {
            <div class="tro-row" [class.locked]="!i.done" (click)="checklist.toggle(i.id)"
                 [title]="i.done ? 'Desbloqueado — tocá para desmarcar' : 'Bloqueado — tocá para marcar'">
              <span class="tro-type">{{ icon(i.category) }}<small>{{ i.category }}</small></span>
              @if (i.hidden && !i.done) {
                <span class="tro-icon qmark">?</span>
                <span class="tro-name secret">Trofeo oculto</span>
              } @else {
                @if (i.iconUrl) {
                  <img class="tro-icon" [src]="i.iconUrl" loading="lazy" alt="" />
                } @else {
                  <span class="tro-icon qmark">{{ icon(i.category) }}</span>
                }
                <span class="tro-name">
                  {{ i.title }}
                  @if (i.detail) { <small>{{ i.detail }}</small> }
                </span>
              }
              <span class="tro-earned">{{ i.done ? '✅' : '❌' }}</span>
              <button class="del" (click)="$event.stopPropagation(); checklist.remove(i.id)"
                      title="Borrar">✕</button>
            </div>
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
  protected readonly psn = inject(PsnService);
  private readonly gameInfo = inject(GameInfoService);
  private readonly modalCtrl = inject(ModalController);
  private readonly supabase = inject(SupabaseService);
  private readonly auth = inject(AuthService);
  private readonly sanitizer = inject(DomSanitizer);

  protected readonly tab = signal<Tab>('info');
  protected readonly info = signal<GameInfo | null>(null);
  protected readonly infoLoading = signal(true);

  // ---- video embebido (2-A) ----
  protected readonly videoKind = signal<'trailer' | 'gameplay' | null>(null);
  protected readonly videoLoading = signal<'trailer' | 'gameplay' | null>(null);
  protected readonly videoError = signal<string | null>(null);
  private readonly videoId = signal<string | null>(null);
  protected readonly videoUrl = computed<SafeResourceUrl | null>(() => {
    const id = this.videoId();
    return id
      ? this.sanitizer.bypassSecurityTrustResourceUrl(
          `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`)
      : null;
  });

  // ---- importación PSN (2-B) ----
  protected readonly importing = signal(false);
  protected readonly importMsg = signal<string | null>(null);
  protected readonly importErr = signal<string | null>(null);

  protected readonly trophyCats = TROPHY_CATS;
  protected readonly progressCats = PROGRESS_CATS;
  /** orden del filtro: platino primero (pedido del usuario) */
  protected readonly filterCats: [string, string][] = [...TROPHY_CATS].reverse();

  /** filtro por tipo de trofeo ('' = todos) */
  protected readonly troFilter = signal<string>('');

  protected readonly trophies = computed(() => {
    this.checklist.items();
    return this.checklist.forGame(this.game.k, 'trophy');
  });

  protected readonly filteredTrophies = computed(() => {
    const f = this.troFilter();
    return f ? this.trophies().filter((t) => t.category === f) : this.trophies();
  });

  protected countByCat(cat: string): number {
    return this.trophies().filter((t) => t.category === cat).length;
  }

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

  /** Resuelve el video vía la Edge Function yt-search y lo embebe acá mismo (2-A). */
  protected async play(kind: 'trailer' | 'gameplay'): Promise<void> {
    if (this.videoKind() === kind) return; // ya está sonando ese
    this.videoError.set(null);
    const cacheKey = `ps3_yt_${normalize(this.game.t)}_${kind}`;
    const cached = localStorage.getItem(cacheKey);
    if (cached) {
      this.videoId.set(cached);
      this.videoKind.set(kind);
      return;
    }
    const client = this.supabase.client;
    if (!client) return;
    this.videoLoading.set(kind);
    try {
      const q = `${this.game.t} PS3 ${kind === 'trailer' ? 'trailer oficial' : 'gameplay'}`;
      const { data, error } = await client.functions.invoke('yt-search', { body: { q } });
      const id = (data as { videoId?: string } | null)?.videoId;
      if (error || !id) {
        this.videoError.set('No se encontró video — probá de nuevo en un rato.');
        return;
      }
      localStorage.setItem(cacheKey, id);
      this.videoId.set(id);
      this.videoKind.set(kind);
    } catch {
      this.videoError.set('No se pudo buscar el video (¿sin conexión?).');
    } finally {
      this.videoLoading.set(null);
    }
  }

  protected closeVideo(): void {
    this.videoId.set(null);
    this.videoKind.set(null);
  }

  /** Importa la lista de trofeos + estado ganado desde la cuenta PSN (2-B / #24). */
  protected async importPsn(): Promise<void> {
    this.importMsg.set(null);
    this.importErr.set(null);
    if (!this.auth.psnToken()) {
      this.importErr.set('Primero vinculá tu cuenta PSN en Ajustes → Cuenta PSN.');
      return;
    }
    const client = this.supabase.client;
    if (!client) return;
    this.importing.set(true);
    try {
      const { data, error } = await client.functions.invoke('psn-trophies', {
        body: { gameTitle: this.game.t, gameKey: this.game.k },
      });
      if (error) throw new Error(error.message);
      const res = data as {
        error?: string; message?: string;
        trophies?: { name: string; detail?: string; type: string; earned: boolean;
                     icon?: string | null; hidden?: boolean }[];
      };
      if (res.error || !res.trophies) {
        this.importErr.set(res.message ?? 'PSN no respondió — probá más tarde.');
        return;
      }
      const CAT: Record<string, string> = { bronze: 'bronce', silver: 'plata', gold: 'oro', platinum: 'platino' };
      const existing = new Set(this.trophies().map((t) => normalize(t.title)));
      let added = 0;
      for (const t of res.trophies) {
        if (existing.has(normalize(t.name))) continue;
        this.checklist.add(this.game.k, 'trophy', t.name, CAT[t.type] ?? 'bronce', t.earned, {
          detail: t.detail,
          iconUrl: t.icon ?? undefined,
          hidden: t.hidden,
        });
        added++;
      }
      this.importMsg.set(added
        ? `✓ ${added} trofeos importados (con tu progreso real de PSN).`
        : 'Ya estaban todos los trofeos importados.');
    } catch (e) {
      this.importErr.set('Error al importar: ' + (e instanceof Error ? e.message : String(e)));
    } finally {
      this.importing.set(false);
    }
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
