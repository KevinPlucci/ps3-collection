import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { IonContent, IonSpinner } from '@ionic/angular';
import { mensajeDe } from '../../core/api/api.service';
import { CatalogService } from '../../core/catalog.service';
import { ColeccionPublica, CompartirService } from '../../core/compartir.service';
import { nombreCondicion } from '../../core/detalles-copia.service';
import { TPipe } from '../../core/i18n';
import { Edition, Game, REGION_LABEL, coincideBusqueda, textoBusqueda } from '../../core/models';
import { CoverImgComponent } from '../../shared/cover-img/cover-img.component';
import { XmbIconComponent } from '../../shared/ps3/xmb-icon.component';

interface Fila { game: Game; edition: Edition; condicion: string }

/** La colección de otra persona, de solo lectura y sin cuenta (/compartida?c=…). */
@Component({
  selector: 'app-compartida',
  standalone: true,
  imports: [TPipe, RouterLink, IonContent, IonSpinner, CoverImgComponent, XmbIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './compartida.page.html',
  styleUrls: ['./compartida.page.scss'],
})
export class CompartidaPage implements OnInit {
  private readonly token = inject(ActivatedRoute).snapshot.queryParamMap.get('c') ?? '';
  private readonly compartir = inject(CompartirService);
  private readonly catalog = inject(CatalogService);

  protected readonly REGION_LABEL = REGION_LABEL;
  protected readonly coleccion = signal<ColeccionPublica | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly query = signal('');

  protected readonly filas = computed<Fila[]>(() => {
    const porSerial = new Map(this.catalog.games().flatMap((game) => game.eds.map((edition) => [edition.id, { game, edition }] as const)));
    return (this.coleccion()?.ediciones ?? []).flatMap((e) => {
      const r = porSerial.get(e.serial);
      // «completo» es el valor por defecto: no dice nada, no se muestra
      return r ? [{ ...r, condicion: e.condicion === 'completo' ? '' : nombreCondicion(e.condicion) }] : [];
    });
  });
  protected readonly vista = computed(() => {
    const q = this.query().trim();
    return q ? this.filas().filter((f) => coincideBusqueda(textoBusqueda(`${f.edition.ft ?? ''} ${f.game.t} ${f.edition.id}`), q)) : this.filas();
  });
  protected readonly juegos = computed(() => new Set(this.filas().map((f) => f.game.k)).size);

  async ngOnInit(): Promise<void> {
    if (!this.token) {
      this.error.set('A este link le falta una parte: pedí que te lo manden de nuevo.');
      return;
    }
    try {
      const [c] = await Promise.all([this.compartir.publica(this.token), this.catalog.load()]);
      this.coleccion.set(c);
    } catch (e) {
      this.error.set(mensajeDe(e));
    }
  }
}
