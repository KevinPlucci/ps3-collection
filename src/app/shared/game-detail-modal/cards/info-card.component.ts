import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { SafeResourceUrl } from '@angular/platform-browser';
import { IonSpinner } from '@ionic/angular/standalone';
import { BarcodeService } from '../../../core/barcode.service';
import { GameInfo, GameInfoService } from '../../../core/game-info.service';
import { Game, REGION_LABEL } from '../../../core/models';
import { PlaytimeService } from '../../../core/playtime.service';
import { PsnError, PsnService } from '../../../core/psn.service';
import { CatalogService } from '../../../core/catalog.service';
import { VideoKind, VideoService } from '../../../core/video.service';
import { CoverImgComponent } from '../../cover-img/cover-img.component';

/** Tarjeta A: ficha del juego, horas jugadas y videos embebidos. */
@Component({
  selector: 'app-info-card',
  standalone: true,
  imports: [IonSpinner, CoverImgComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="pane">
      <div class="info-top">
        <div class="cover">
          <app-cover-img [serial]="game().eds[0].id" [fallbackSerials]="allSerials()"
                         [overrideUrl]="barcodes.coverFor(game().eds[0].id)" />
        </div>
        <div class="facts">
          <div class="fact"><span>🕹 Consola</span><b>PlayStation 3</b></div>
          <div class="fact"><span>🗓 Lanzamiento</span><b>{{ launch() }}</b></div>
          <div class="fact"><span>🌍 Regiones</span><b>{{ regions() }}</b></div>
          <div class="fact"><span>💿 Ediciones</span><b>{{ game().eds.length }}</b></div>
          @if (psnInfo(); as p) {
            <div class="fact"><span>🏆 Trofeos PSN</span><b>{{ p.progress }}% ({{ p.earned }}/{{ p.total }})</b></div>
          }
          @if (lastPlayed(); as lp) {
            <div class="fact"><span>🎮 Último trofeo</span><b>{{ lp }}</b></div>
          }
          <div class="fact">
            <span>🔄 Datos de PSN</span>
            <span class="time-edit">
              <button class="mini-btn" [disabled]="refreshing()" (click)="refreshPsn()">
                @if (refreshing()) { <ion-spinner name="dots" /> Actualizando… }
                @else { Actualizar }
              </button>
              @if (refreshMsg()) { <em class="saved">{{ refreshMsg() }}</em> }
            </span>
          </div>
          <div class="fact time">
            <span>⏱ Jugado</span>
            <span class="time-edit">
              <input type="number" min="0" max="9999" [value]="hours()" aria-label="Horas jugadas"
                     (change)="saveTime($any($event.target).value, mins())" />
              <small>h</small>
              <input type="number" min="0" max="59" [value]="mins()" aria-label="Minutos jugados"
                     (change)="saveTime(hours(), $any($event.target).value)" />
              <small>min</small>
              @if (saved()) { <em class="saved">guardado ✓</em> }
            </span>
          </div>
        </div>
      </div>

      @if (infoLoading()) {
        <p class="desc muted">Buscando descripción…</p>
      } @else if (info(); as i) {
        <p class="desc">{{ i.extract }}</p>
        <a class="pill" [href]="i.url" target="_blank">📚 Leer más en Wikipedia ({{ i.lang }})</a>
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
        <button class="pill" (click)="editions.emit()">💿 Ver ediciones</button>
      </div>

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
  `,
  styleUrls: ['./info-card.component.scss'],
})
export class InfoCardComponent implements OnInit {
  readonly game = input.required<Game>();
  /** el modal es el dueño de abrir otros modales, la tarjeta solo avisa */
  readonly editions = output<void>();

  protected readonly barcodes = inject(BarcodeService);
  private readonly gameInfo = inject(GameInfoService);
  private readonly video = inject(VideoService);
  private readonly playtime = inject(PlaytimeService);
  private readonly psn = inject(PsnService);
  private readonly catalog = inject(CatalogService);

  protected readonly info = signal<GameInfo | null>(null);
  protected readonly infoLoading = signal(true);

  protected readonly videoKind = signal<VideoKind | null>(null);
  protected readonly videoLoading = signal<VideoKind | null>(null);
  protected readonly videoError = signal<string | null>(null);
  private readonly videoId = signal<string | null>(null);
  protected readonly videoUrl = computed<SafeResourceUrl | null>(() => {
    const id = this.videoId();
    return id ? this.video.embedUrl(id) : null;
  });

  protected readonly refreshing = signal(false);
  protected readonly refreshMsg = signal<string | null>(null);

  /** Progreso de trofeos que PSN sí informa para este juego. */
  protected readonly psnInfo = computed(() => {
    this.psn.progress();
    return this.psn.forGame(this.game().k) ?? null;
  });

  protected readonly saved = signal(false);
  private savedTimer: ReturnType<typeof setTimeout> | null = null;

  protected readonly allSerials = computed(() => this.game().eds.map((e) => e.id));

  protected readonly launch = computed(() => {
    const ys = this.game().years;
    if (!ys.length) return 'sin fecha';
    return ys[0] === ys[ys.length - 1] ? String(ys[0]) : `${ys[0]}–${ys[ys.length - 1]}`;
  });

  protected readonly regions = computed(() =>
    this.game().regions.map((r) => REGION_LABEL[r]).join(', '));

  /** PSN no da horas jugadas en PS3; lo más cercano es la fecha del último trofeo. */
  protected readonly lastPlayed = computed(() => {
    const iso = this.psn.forGame(this.game().k)?.lastPlayed;
    if (!iso) return null;
    const d = new Date(iso);
    return isNaN(d.getTime()) ? null : d.toLocaleDateString('es-AR');
  });

  private readonly totalMinutes = computed(() => {
    this.playtime.minutes();
    return this.playtime.forGame(this.game().k);
  });
  protected readonly hours = computed(() => Math.floor(this.totalMinutes() / 60));
  protected readonly mins = computed(() => this.totalMinutes() % 60);

  async ngOnInit(): Promise<void> {
    this.info.set(await this.gameInfo.lookup(this.game().t));
    this.infoLoading.set(false);
  }

  protected saveTime(h: number | string, m: number | string): void {
    this.playtime.set(this.game().k, Number(h) || 0, Number(m) || 0);
    this.saved.set(true);
    if (this.savedTimer) clearTimeout(this.savedTimer);
    this.savedTimer = setTimeout(() => this.saved.set(false), 1800);
  }

  /** Vuelve a pedirle a PSN el estado real de la cuenta (progreso y fechas). */
  protected async refreshPsn(): Promise<void> {
    this.refreshMsg.set(null);
    this.refreshing.set(true);
    try {
      await this.psn.importAll(this.catalog.games());
      this.refreshMsg.set('actualizado ✓');
    } catch (e) {
      this.refreshMsg.set(e instanceof PsnError ? e.message : 'no se pudo actualizar');
    } finally {
      this.refreshing.set(false);
      setTimeout(() => this.refreshMsg.set(null), 4000);
    }
  }

  protected async play(kind: VideoKind): Promise<void> {
    if (this.videoKind() === kind) return; // ya está sonando ese
    this.videoError.set(null);
    this.videoLoading.set(kind);
    try {
      const id = await this.video.findVideoId(this.game().t, kind);
      if (!id) {
        this.videoError.set('No se encontró video — probá de nuevo en un rato.');
        return;
      }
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
}
