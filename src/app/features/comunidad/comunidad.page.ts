import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { IonContent, IonSpinner, ModalController, ViewWillEnter } from '@ionic/angular';
import { ApiService, mensajeDe } from '../../core/api/api.service';
import { CatalogService } from '../../core/catalog.service';
import { ForoService, RECIENTES_POR_PAGINA, Resena } from '../../core/foro.service';
import { TPipe } from '../../core/i18n';
import { Game, coincideBusqueda } from '../../core/models';
import { CoverImgComponent } from '../../shared/cover-img/cover-img.component';
import { ForoModalComponent } from '../../shared/foro/foro-modal.component';
import { XmbIconComponent } from '../../shared/ps3/xmb-icon.component';

/** Lo último que se escribió, y un buscador para ir al foro de cualquier juego. */
@Component({
  selector: 'app-comunidad',
  standalone: true,
  imports: [TPipe, DatePipe, IonContent, IonSpinner, CoverImgComponent, XmbIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './comunidad.page.html',
  styleUrls: ['./comunidad.page.scss'],
})
export class ComunidadPage implements ViewWillEnter {
  private readonly foro = inject(ForoService);
  private readonly catalog = inject(CatalogService);
  private readonly modalCtrl = inject(ModalController);
  protected readonly api = inject(ApiService);

  protected readonly query = signal('');
  protected readonly resenas = signal<Resena[] | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly hayMas = signal(false);
  protected readonly cargando = signal(false);
  private pagina = 1;

  private readonly porClave = computed(() => new Map(this.catalog.games().map((g) => [g.k, g])));

  protected readonly resultados = computed<Game[]>(() => {
    const q = this.query().trim();
    return q.length < 2 ? [] : this.catalog.games().filter((g) => coincideBusqueda(g.search, q)).slice(0, 12);
  });

  /** solo lo de juegos que están en el catálogo (uno dado de baja no se puede abrir) */
  protected readonly recientes = computed(() =>
    (this.resenas() ?? []).flatMap((r) => {
      const game = this.porClave().get(r.juego);
      return game ? [{ r, game }] : [];
    }));

  ionViewWillEnter(): void {
    void this.catalog.load();
    if (this.api.configurada) void this.cargar(1);
  }

  protected mas(): Promise<void> {
    return this.cargar(this.pagina + 1);
  }

  protected async cargar(pagina: number): Promise<void> {
    if (this.cargando()) return;
    this.cargando.set(true);
    this.error.set(null);
    try {
      const nuevas = await this.foro.recientes(pagina);
      const previas = pagina === 1 ? [] : this.resenas() ?? [];
      // si alguien publicó mientras tanto, la página siguiente repite alguna
      this.resenas.set([...new Map([...previas, ...nuevas].map((r) => [r.id, r])).values()]);
      this.hayMas.set(nuevas.length === RECIENTES_POR_PAGINA);
      this.pagina = pagina;
    } catch (e) {
      this.error.set(mensajeDe(e));
    } finally {
      this.cargando.set(false);
    }
  }

  protected async abrir(game: Game): Promise<void> {
    const modal = await this.modalCtrl.create({ component: ForoModalComponent, componentProps: { game } });
    await modal.present();
    await modal.onDidDismiss();
    if (this.api.configurada) await this.cargar(1);
  }
}
