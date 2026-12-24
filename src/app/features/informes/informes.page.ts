import { DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { RouterLink } from '@angular/router';
import { IonContent } from '@ionic/angular';
import { CatalogService } from '../../core/catalog.service';
import { ChecklistService } from '../../core/checklist.service';
import { CollectionService } from '../../core/collection.service';
import { DetallesCopiaService, nombreCondicion } from '../../core/detalles-copia.service';
import { downloadFile } from '../../core/download';
import { HorasService, horasDe } from '../../core/horas.service';
import { TPipe, t } from '../../core/i18n';
import { Parte, casiCompletos, celdaCsv, informeGastos, informeParaJugar, masJugados, sagasCasiCompletas } from '../../core/informes';
import { Edition, REGION_LABEL } from '../../core/models';
import { PreciosPagadosService } from '../../core/precios-pagados.service';
import { PsnService } from '../../core/psn.service';
import { SinTrofeosService } from '../../core/sin-trofeos.service';
import { JuegoFilaComponent } from '../../shared/juego-fila/juego-fila.component';
import { PrecioPipe } from '../../shared/precio.pipe';
import { XmbIconComponent } from '../../shared/ps3/xmb-icon.component';

const SECCIONES = [
  { id: 'jugar', nombre: 'Para jugar' },
  { id: 'gastos', nombre: 'Gastos' },
  { id: 'completar', nombre: 'Casi completo' },
  { id: 'horas', nombre: 'Horas jugadas' },
] as const;
type Seccion = (typeof SECCIONES)[number]['id'];

/** de a cuántos se muestra una lista larga */
const TANDA = 25;

/** Informes de la colección. Los cálculos están en core/informes.ts; acá solo se muestran. */
@Component({
  selector: 'app-informes',
  standalone: true,
  imports: [TPipe, DatePipe, DecimalPipe, PrecioPipe, RouterLink, IonContent, JuegoFilaComponent, XmbIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './informes.page.html',
  styleUrls: ['./informes.page.scss'],
})
export class InformesPage implements OnInit {
  private readonly catalog = inject(CatalogService);
  protected readonly collection = inject(CollectionService);
  private readonly precios = inject(PreciosPagadosService);
  private readonly detalles = inject(DetallesCopiaService);
  private readonly checklist = inject(ChecklistService);
  private readonly sinTrofeos = inject(SinTrofeosService);
  protected readonly psn = inject(PsnService);
  protected readonly horas = inject(HorasService);

  protected readonly SECCIONES = SECCIONES;
  protected readonly REGION_LABEL = REGION_LABEL;
  protected readonly horasDe = horasDe;
  protected readonly seccion = signal<Seccion>('jugar');
  protected readonly limite = signal(TANDA);
  protected readonly porMes = signal(false);
  /** el WebView de Android no imprime */
  protected readonly puedeImprimir = !Capacitor.isNativePlatform();
  protected readonly hoy = new Date();

  protected readonly jugar = computed(() => informeParaJugar({
    juegos: this.catalog.games(),
    owned: this.collection.owned(),
    avance: this.psn.progress(),
    horas: this.horas.datos(),
    sinTrofeos: (g) => this.sinTrofeos.sinTrofeos(g),
  }));

  /** juegos con el trofeo de platino ganado */
  protected readonly platinos = computed(() => {
    const claves = new Set<string>();
    for (const i of this.checklist.items().values()) if (i.kind === 'trophy' && i.category === 'platinum' && i.done) claves.add(i.gameKey);
    return this.catalog.games().filter((g) => claves.has(g.k));
  });

  protected readonly gastos = computed(() => informeGastos(this.catalog.games(), this.precios.datos(), this.detalles.datos()));
  protected readonly gastosEnElTiempo = computed(() => (this.porMes() ? this.gastos().porMes : this.gastos().porAnio));

  protected readonly casi = computed(() => casiCompletos(this.catalog.games(), this.collection.owned(), this.collection.mode()));
  protected readonly sagas = computed(() => sagasCasiCompletas(this.catalog.games(), this.collection.owned()));

  protected readonly ranking = computed(() => masJugados(this.catalog.games(), this.horas.datos()));

  async ngOnInit(): Promise<void> {
    await this.catalog.load();
    void this.sinTrofeos.cargar();
  }

  protected elegir(s: Seccion): void {
    this.seccion.set(s);
    this.limite.set(TANDA);
  }

  protected mas(): void {
    this.limite.update((n) => n + TANDA);
  }

  /** ancho de una barra respecto de la más larga de su lista */
  protected ancho(p: Parte, lista: readonly Parte[]): number {
    return (p.total / Math.max(...lista.map((x) => x.total))) * 100;
  }

  protected periodo(clave: string): string {
    const [anio, mes] = clave.split('-');
    return mes ? `${mes}/${anio}` : anio;
  }

  protected faltan(eds: readonly Edition[]): string {
    const lista = eds.slice(0, 3).map((e) => `${e.id} (${t(REGION_LABEL[e.r])})`).join(', ');
    return t('Te falta: {0}', lista) + (eds.length > 3 ? '…' : '');
  }

  /** En dólares, como se guarda: el CSV no depende de la cotización del día. */
  protected exportarCsv(): Promise<void> {
    const cab = ['Juego', 'Serial', 'Región', 'Estado', 'Fecha de compra', 'Precio (US$)', 'Notas'].map((c) => celdaCsv(t(c)));
    const filas = this.gastos().compras.map(({ game, edition, precio, detalle }) => [
      edition.ft ?? game.t, edition.id, t(REGION_LABEL[edition.r]), t(nombreCondicion(detalle?.condicion ?? 'completo')),
      detalle?.compradaEl ?? '', precio.toFixed(2).replace('.', ','), detalle?.notas ?? '',
    ].map(celdaCsv).join(';'));
    return downloadFile('gastos-ps3.csv', '\ufeff' + [cab.join(';'), ...filas].join('\r\n'), 'text/csv;charset=utf-8');
  }

  /** El navegador ofrece «Guardar como PDF»; los estilos de impresión están en global.scss. */
  protected imprimir(): void {
    window.print();
  }
}
