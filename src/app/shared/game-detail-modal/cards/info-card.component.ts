import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { SafeResourceUrl } from '@angular/platform-browser';
import { IonIcon, IonSpinner } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { bookOutline, filmOutline, playOutline } from 'ionicons/icons';
import { BarcodeService } from '../../../core/barcode.service';
import { GameInfo, GameInfoService } from '../../../core/game-info.service';
import { HorasService, horasDe, leerHoras } from '../../../core/horas.service';
import { Game, REGION_LABEL } from '../../../core/models';
import { PsnError, PsnService } from '../../../core/psn.service';
import { CatalogService } from '../../../core/catalog.service';
import { VideoKind, VideoService } from '../../../core/video.service';
import { CoverImgComponent } from '../../cover-img/cover-img.component';
import { PsBtnComponent } from '../../ps3/ps-btn.component';
import { XmbIconComponent } from '../../ps3/xmb-icon.component';
import { TPipe } from '../../../core/i18n';

/** Tarjeta A: ficha del juego, datos de PSN y videos embebidos. */
@Component({
  selector: 'app-info-card',
  standalone: true,
  imports: [TPipe, IonIcon, IonSpinner, CoverImgComponent, PsBtnComponent, XmbIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="pane">
      <div class="info-top">
        <div class="cover">
          <app-cover-img [edition]="game().eds[0]" [fallbacks]="game().eds"
                         [overrideUrl]="barcodes.coverFor(game().eds[0].id)" />
        </div>
        <div class="facts">
          <div class="fact"><span>{{ 'Consola' | t }}</span><b>{{ 'PlayStation 3' | t }}</b></div>
          <div class="fact"><span>{{ 'Lanzamiento' | t }}</span><b>{{ launch() }}</b></div>
          <div class="fact"><span>{{ 'Regiones' | t }}</span><b>{{ regions() }}</b></div>
          <div class="fact"><span>{{ 'Ediciones' | t }}</span><b>{{ game().eds.length }}</b></div>
          @if (psnInfo(); as p) {
            <div class="fact"><span>{{ 'Trofeos PSN' | t }}</span><b>{{ p.progress }}% ({{ p.earned }}/{{ p.total }})</b></div>
          }
          @if (lastPlayed(); as lp) {
            <div class="fact"><span>{{ 'Último trofeo' | t }}</span><b>{{ lp }}</b></div>
          }
          <div class="fact">
            <span>{{ 'Horas jugadas' | t }}</span>
            <input type="number" class="horas" name="horasJugadas" min="0" step="0.5" inputmode="decimal" [placeholder]="'sin anotar' | t"
                   [attr.aria-label]="'Horas jugadas' | t" [value]="horasJugadas()" (change)="anotarHoras($event)" />
          </div>
          <div class="fact psn-row">
            <span>{{ 'Datos de PSN' | t }}</span>
            <span class="psn-actions">
              <button class="mini-btn" [disabled]="refreshing()" (click)="refreshPsn()">
                @if (refreshing()) { <ion-spinner name="dots" /> {{ 'Actualizando…' | t }} }
                @else { {{ 'Actualizar' | t }} }
              </button>
              @if (refreshMsg()) { <em class="saved">{{ refreshMsg() | t }}</em> }
            </span>
          </div>
        </div>
      </div>

      @if (infoLoading()) {
        <p class="desc muted">{{ 'Buscando descripción…' | t }}</p>
      } @else if (info(); as i) {
        <p class="desc">{{ i.extract }}</p>
        <a class="pill" [href]="i.url" target="_blank">
          <ion-icon name="book-outline" aria-hidden="true" /> {{ 'Leer más en Wikipedia (' | t }}{{ i.lang }})
        </a>
      } @else {
        <p class="desc muted">{{ 'Sin descripción disponible en Wikipedia para este título.' | t }}</p>
      }

      <div class="row">
        <button class="pill" [class.on]="videoKind() === 'trailer'" (click)="play('trailer')">
          @if (videoLoading() === 'trailer') { <ion-spinner name="dots" /> }
          @else { <ion-icon name="film-outline" aria-hidden="true" /> }
          {{ 'Tráiler' | t }}
        </button>
        <button class="pill" [class.on]="videoKind() === 'gameplay'" (click)="play('gameplay')">
          @if (videoLoading() === 'gameplay') { <ion-spinner name="dots" /> }
          @else { <ion-icon name="play-outline" aria-hidden="true" /> }
          {{ 'Gameplay' | t }}
        </button>
        <button class="pill" (click)="editions.emit()"><app-xmb-icon nombre="mios" /> {{ 'Ver ediciones' | t }}</button>
      </div>

      @if (videoUrl(); as url) {
        <div class="player">
          <iframe [src]="url" [title]="'Video' | t" frameborder="0"
                  allow="autoplay; encrypted-media; picture-in-picture; fullscreen"></iframe>
          <button class="player-close" (click)="closeVideo()" [title]="'Cerrar video' | t" [attr.aria-label]="'Cerrar video' | t">
            <app-ps-btn tipo="circulo" />
          </button>
        </div>
      } @else if (videoError()) {
        <p class="muted">{{ videoError() | t }}</p>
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
  private readonly psn = inject(PsnService);
  private readonly catalog = inject(CatalogService);
  private readonly horas = inject(HorasService);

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

  constructor() {
    addIcons({ bookOutline, filmOutline, playOutline });
  }

  /** Progreso de trofeos que PSN sí informa para este juego. */
  protected readonly psnInfo = computed(() => {
    this.psn.progress();
    return this.psn.forGame(this.game().k) ?? null;
  });

  protected readonly launch = computed(() => {
    const ys = this.game().years;
    if (!ys.length) return 'sin fecha';
    return ys[0] === ys[ys.length - 1] ? String(ys[0]) : `${ys[0]}–${ys[ys.length - 1]}`;
  });

  protected readonly regions = computed(() =>
    this.game().regions.map((r) => REGION_LABEL[r]).join(', '));

  protected readonly horasJugadas = computed(() => {
    const min = this.horas.datos().get(this.game().k);
    return min ? String(horasDe(min)) : '';
  });

  /** Vacío o 0 borra las horas; algo que no es un número vuelve a lo que había. */
  protected anotarHoras(ev: Event): void {
    const campo = ev.target as HTMLInputElement;
    const minutos = campo.validity.badInput ? null : leerHoras(campo.value);
    if (minutos !== null) this.horas.fijar(this.game().k, minutos || undefined);
    campo.value = this.horasJugadas();
  }

  /** PSN no da horas jugadas en PS3; lo más cercano es la fecha del último trofeo. */
  protected readonly lastPlayed = computed(() => {
    const iso = this.psn.forGame(this.game().k)?.lastPlayed;
    if (!iso) return null;
    const d = new Date(iso);
    return isNaN(d.getTime()) ? null : d.toLocaleDateString('es-AR');
  });

  async ngOnInit(): Promise<void> {
    this.info.set(await this.gameInfo.lookup(this.game().t));
    this.infoLoading.set(false);
  }

  /** Vuelve a pedirle a PSN el estado real de la cuenta (progreso y fechas). */
  protected async refreshPsn(): Promise<void> {
    this.refreshMsg.set(null);
    this.refreshing.set(true);
    try {
      // solo el progreso: actualizar no tiene que volver a poner en Míos un juego quitado
      await this.psn.importAll(this.catalog.games(), { agregarAMios: false, trofeos: false });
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
