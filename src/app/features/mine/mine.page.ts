import { DatePipe, DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonContent, IonIcon, IonSpinner, ModalController } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { searchOutline } from 'ionicons/icons';
import { BarcodeService } from '../../core/barcode.service';
import { CatalogService } from '../../core/catalog.service';
import { CollectionService } from '../../core/collection.service';
import { PsnProgress, PsnService } from '../../core/psn.service';
import { SinTrofeosService } from '../../core/sin-trofeos.service';
import { PromocionalesService } from '../../core/promocionales.service';
import { Edition, Game, REGION_LABEL, REGION_SHORT, Region, coincideBusqueda, normalize, textoBusqueda } from '../../core/models';
import { CoverImgComponent } from '../../shared/cover-img/cover-img.component';
import { GameDetailModalComponent } from '../../shared/game-detail-modal/game-detail-modal.component';
import { Ps3ConsoleComponent } from '../../shared/ps3/ps3-console.component';
import { PsBtnComponent } from '../../shared/ps3/ps-btn.component';
import { TrofeoCopaComponent } from '../../shared/ps3/trofeo-copa.component';
import { XmbIconComponent } from '../../shared/ps3/xmb-icon.component';
import { TPipe, t } from '../../core/i18n';

interface OwnedRow {
  game: Game;
  edition: Edition;
}

/** Un juego de la cuenta PSN, con la edición que se muestra (la tuya, si la tenés). */
interface JugadoRow extends OwnedRow {
  p: PsnProgress;
  /** también está en «Mi colección» (escaneado o marcado a mano) */
  enColeccion: boolean;
}

/** Las dos secciones de Míos: las cajas que tenés y lo que jugaste según PSN. */
export type VistaMios = 'coleccion' | 'jugados';
const LS_VISTA = 'ps3_mios_vista_v1';

function leerVista(): VistaMios {
  try {
    return localStorage.getItem(LS_VISTA) === 'jugados' ? 'jugados' : 'coleccion';
  } catch {
    return 'coleccion';
  }
}

@Component({
  selector: 'app-mine',
  standalone: true,
  imports: [TPipe, 
    IonContent, IonIcon, IonSpinner, CoverImgComponent, DatePipe, DecimalPipe, NgTemplateOutlet, RouterLink,
    Ps3ConsoleComponent, PsBtnComponent, TrofeoCopaComponent, XmbIconComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './mine.page.html',
  styleUrls: ['./mine.page.scss'],
})
export class MinePage implements OnInit {
  protected readonly catalog = inject(CatalogService);
  protected readonly collection = inject(CollectionService);
  protected readonly psn = inject(PsnService);
  protected readonly barcodes = inject(BarcodeService);
  protected readonly sinTrofeos = inject(SinTrofeosService);
  protected readonly promocionales = inject(PromocionalesService);
  private readonly modalCtrl = inject(ModalController);

  protected readonly REGION_SHORT = REGION_SHORT;
  protected readonly vista = signal<VistaMios>(leerVista());
  protected readonly psnMsg = signal<string | null>(null);
  protected readonly psnErr = signal<string | null>(null);
  /** títulos de PSN que no se pudieron cruzar con el catálogo */
  protected readonly psnUnmatched = signal<readonly string[]>([]);
  /** juegos que la importación de OTRA cuenta PSN había puesto en Míos y se sacaron */
  protected readonly psnQuitados = signal<readonly string[]>([]);

  private readonly bySerial = computed(() => {
    const map = new Map<string, OwnedRow>();
    for (const game of this.catalog.games()) {
      for (const edition of game.eds) map.set(edition.id, { game, edition });
    }
    return map;
  });

  private readonly porClave = computed(() => new Map(this.catalog.games().map((g) => [g.k, g])));

  /**
   * Ediciones que están en Míos solo porque las puso la importación de PSN
   * (una suposición de región, sin caja escaneada): van en «Jugados», no en
   * «Mi colección».
   */
  private readonly soloDePsn = computed(() => {
    const porClave = this.porClave();
    const out = new Set<string>();
    for (const p of this.psn.progress().values()) {
      const g = porClave.get(p.gameKey);
      const s = g ? this.psn.edicionPuestaPorPsn(g) : null;
      if (s) out.add(s);
    }
    return out;
  });

  /** «Mi colección»: las ediciones escaneadas o marcadas a mano, la más reciente primero. */
  protected readonly coleccion = computed<OwnedRow[]>(() => {
    const bySerial = this.bySerial();
    const soloDePsn = this.soloDePsn();
    return [...this.collection.owned()]
      .reverse()
      .filter((s) => !soloDePsn.has(s))
      .map((s) => bySerial.get(s))
      .filter((r): r is OwnedRow => r !== undefined);
  });

  /** «Jugados en tu PS3»: los juegos de la cuenta PSN, el último jugado primero. */
  protected readonly jugados = computed<JugadoRow[]>(() => {
    const porClave = this.porClave();
    const enColeccion = new Set(this.coleccion().map((r) => r.edition.id));
    const rows: JugadoRow[] = [];
    for (const p of this.psn.progress().values()) {
      const game = porClave.get(p.gameKey);
      if (!game) continue;
      // la carátula de tu edición: la de la colección, si no la que puso PSN
      const edition = game.eds.find((e) => enColeccion.has(e.id))
        ?? game.eds.find((e) => this.collection.isOwned(e.id))
        ?? game.eds[0];
      rows.push({ game, edition, p, enColeccion: game.eds.some((e) => enColeccion.has(e.id)) });
    }
    return rows.sort((a, b) =>
      (b.p.lastPlayed ?? '').localeCompare(a.p.lastPlayed ?? '') || b.p.progress - a.p.progress);
  });

  /** Buscador: con un import de PSN puede haber cientos. Busca en la sección abierta. */
  protected readonly query = signal('');

  protected readonly coleccionVista = computed<OwnedRow[]>(() => this.filtrar(this.coleccion()));
  protected readonly jugadosVista = computed<JugadoRow[]>(() => this.filtrar(this.jugados()));

  private filtrar<T extends OwnedRow>(rows: T[]): T[] {
    const q = normalize(this.query().trim());
    if (!q) return rows;
    return rows.filter((r) => coincideBusqueda(textoBusqueda(`${r.edition.ft ?? ''} ${r.game.t} ${r.edition.id}`), q));
  }

  /** Juegos distintos de la colección. */
  protected readonly coleccionJuegos = computed(() => new Set(this.coleccion().map((r) => r.game.k)).size);

  protected readonly escaneados = computed(() =>
    this.coleccion().filter((r) => this.barcodes.escaneado(r.edition.id)).length);

  /** % del catálogo con al menos una edición en la colección (1 decimal). */
  protected readonly pct = computed(() => {
    const total = this.catalog.games().length;
    return total ? +((this.coleccionJuegos() / total) * 100).toFixed(1) : 0;
  });

  protected readonly byRegion = computed(() => {
    const counts = new Map<Region, number>();
    for (const r of this.coleccion()) {
      counts.set(r.edition.r, (counts.get(r.edition.r) ?? 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([region, n]) => ({ region, label: REGION_LABEL[region], n }));
  });

  /** Resumen de «Jugados»: trofeos de la cuenta en los juegos de PS3. */
  protected readonly trofeos = computed(() => {
    const rows = this.jugados();
    const ganados = rows.reduce((n, r) => n + r.p.earned, 0);
    const total = rows.reduce((n, r) => n + r.p.total, 0);
    const promedio = rows.length ? +(rows.reduce((n, r) => n + r.p.progress, 0) / rows.length).toFixed(1) : 0;
    return { ganados, total, promedio, completos: rows.filter((r) => r.p.progress >= 100).length };
  });

  /** % que muestra el anillo: catálogo cubierto o promedio de trofeos, según la sección. */
  protected readonly anillo = computed(() => (this.vista() === 'coleccion' ? this.pct() : this.trofeos().promedio));

  /** stroke-dasharray del anillo de progreso (circunferencia r=16.5 ≈ 103.7). */
  protected readonly ringDash = computed(() => {
    const c = 2 * Math.PI * 16.5;
    // mínimo visible para que con 0.2% no parezca vacío
    return `${Math.max((this.anillo() / 100) * c, 2)} ${c}`;
  });

  constructor() {
    addIcons({ searchOutline });
  }

  async ngOnInit(): Promise<void> {
    await this.catalog.load();
    void this.sinTrofeos.cargar();
    // gancho de testing visual (?testDemo=1), mismo criterio que el dashboard
    const search = (window as { __initialSearch?: string }).__initialSearch ?? '';
    if (new URLSearchParams(search).has('testDemo') && this.collection.ownedCount() === 0) {
      const demo: string[] = [];
      let i = 0;
      for (const g of this.catalog.games()) {
        for (const e of g.eds) if (i++ % 7 === 0) demo.push(e.id);
      }
      this.collection.seedDemo(demo);
    }
  }

  protected elegirVista(v: VistaMios): void {
    this.vista.set(v);
    try {
      localStorage.setItem(LS_VISTA, v);
    } catch {
      // sin almacenamiento: vale para esta visita
    }
  }

  /** Vincula los juegos de la cuenta PSN con Míos, con su % de trofeos (#28). */
  protected async importPsn(): Promise<void> {
    this.psnMsg.set(null);
    this.psnErr.set(null);
    this.psnUnmatched.set([]);
    this.psnQuitados.set([]);
    try {
      const r = await this.psn.importAll(this.catalog.games());
      const quitados = r.quitadosDeMios.length;
      this.psnMsg.set(
        t('✓ {0} de {1} juegos de PSN encontrados en el catálogo', r.matched, r.psnGames) +
        (r.unmatched.length ? t(' · {0} sin coincidencia', r.unmatched.length) : '') +
        (r.ajenos.length
          ? (r.ajenos.length === 1
            ? t(' · se borraron los datos de 1 juego de otra cuenta PSN')
            : t(' · se borraron los datos de {0} juegos de otra cuenta PSN', r.ajenos.length)) +
            (quitados ? (quitados === 1 ? t(' (1 quitado de Míos)') : t(' ({0} quitados de Míos)', quitados)) : '')
          : ''),
      );
      // decir CUÁLES no calzaron y cuáles se fueron por ser de otra cuenta: un
      // número solo esconde el detalle
      this.psnUnmatched.set(r.unmatched);
      this.psnQuitados.set(r.quitadosDeMios);
    } catch (e) {
      this.psnErr.set(e instanceof Error ? e.message : String(e));
    }
  }

  /** Detalle con las 3 cards (#22): Información · Trofeos · Porcentaje. */
  protected async openModal(game: Game): Promise<void> {
    const modal = await this.modalCtrl.create({
      component: GameDetailModalComponent,
      componentProps: { game },
    });
    await modal.present();
  }
}
