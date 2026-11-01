import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { IonContent, IonIcon, IonSpinner, ModalController } from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import { searchOutline } from 'ionicons/icons';
import { CatalogService } from '../../core/catalog.service';
import { CollectionService } from '../../core/collection.service';
import { PsnService } from '../../core/psn.service';
import { Edition, Game, REGION_LABEL, REGION_SHORT, Region, normalize } from '../../core/models';
import { CoverImgComponent } from '../../shared/cover-img/cover-img.component';
import { GameDetailModalComponent } from '../../shared/game-detail-modal/game-detail-modal.component';
import { Ps3ConsoleComponent } from '../../shared/ps3/ps3-console.component';
import { PsBtnComponent } from '../../shared/ps3/ps-btn.component';
import { TrofeoCopaComponent } from '../../shared/ps3/trofeo-copa.component';
import { XmbIconComponent } from '../../shared/ps3/xmb-icon.component';

interface OwnedRow {
  game: Game;
  edition: Edition;
}

@Component({
  selector: 'app-mine',
  standalone: true,
  imports: [
    IonContent, IonIcon, IonSpinner, CoverImgComponent, DecimalPipe,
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
  private readonly modalCtrl = inject(ModalController);

  protected readonly REGION_SHORT = REGION_SHORT;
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

  /** Ediciones obtenidas, la más reciente primero. */
  protected readonly owned = computed<OwnedRow[]>(() => {
    const bySerial = this.bySerial();
    return [...this.collection.owned()]
      .reverse()
      .map((s) => bySerial.get(s))
      .filter((r): r is OwnedRow => r !== undefined);
  });

  /** Buscador de la colección: con un import de PSN puede haber cientos. */
  protected readonly query = signal('');

  protected readonly shown = computed<OwnedRow[]>(() => {
    const q = normalize(this.query().trim());
    if (!q) return this.owned();
    return this.owned().filter((r) =>
      normalize(`${r.edition.ft ?? ''} ${r.game.t} ${r.edition.id}`).includes(q));
  });

  protected readonly ownedGames = computed(() => {
    this.collection.owned();
    return this.catalog.games().reduce(
      (n, g) => n + (this.collection.ownedInGroup(g) > 0 ? 1 : 0), 0);
  });

  /** % del catálogo con al menos una edición obtenida (1 decimal). */
  protected readonly pct = computed(() => {
    const total = this.catalog.games().length;
    return total ? +((this.ownedGames() / total) * 100).toFixed(1) : 0;
  });

  /** stroke-dasharray del anillo de progreso (circunferencia r=16.5 ≈ 103.7). */
  protected readonly ringDash = computed(() => {
    const c = 2 * Math.PI * 16.5;
    // mínimo visible para que con 0.2% no parezca vacío
    return `${Math.max((this.pct() / 100) * c, 2)} ${c}`;
  });

  protected readonly byRegion = computed(() => {
    const counts = new Map<Region, number>();
    for (const r of this.owned()) {
      counts.set(r.edition.r, (counts.get(r.edition.r) ?? 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([region, n]) => ({ region, label: REGION_LABEL[region], n }));
  });

  constructor() {
    addIcons({ searchOutline });
  }

  async ngOnInit(): Promise<void> {
    await this.catalog.load();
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
        `✓ ${r.matched} de ${r.psnGames} juegos de PSN encontrados en el catálogo` +
        (r.added ? ` · ${r.added} ${r.added === 1 ? 'agregado' : 'agregados'} a Míos` : ' · ya estaban todos en Míos') +
        (r.unmatched.length ? ` · ${r.unmatched.length} sin coincidencia` : '') +
        (r.ajenos.length
          ? ` · se borraron los datos de ${r.ajenos.length} ${r.ajenos.length === 1 ? 'juego' : 'juegos'} de otra cuenta PSN` +
            (quitados ? ` (${quitados} ${quitados === 1 ? 'quitado' : 'quitados'} de Míos)` : '')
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
