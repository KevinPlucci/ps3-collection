import {
  ChangeDetectionStrategy, Component, ElementRef, OnDestroy, OnInit, computed, inject, signal, viewChild,
} from '@angular/core';
import { ViewWillLeave } from '@ionic/angular';
import { IonButton, IonContent, IonIcon, ToastController } from '@ionic/angular';
import type { IonContent as IonContentEl } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { cameraOutline, stopCircleOutline } from 'ionicons/icons';
import { BarcodeService, CajaConocida } from '../../core/barcode.service';
import { CatalogService } from '../../core/catalog.service';
import { CollectionService } from '../../core/collection.service';
import { limpiarTituloProducto, sugerenciaDelProducto } from '../../core/codigos';
import { HistorialEscaneosService } from '../../core/historial-escaneos.service';
import { UpcService } from '../../core/upc.service';
import { Edition, Game, REGION_LABEL, Region, coincideBusqueda, normalize } from '../../core/models';
import { DatePipe } from '@angular/common';
import { TPipe, t } from '../../core/i18n';
import { PromocionalesService, esCodigoGenerico } from '../../core/promocionales.service';
import { NFR_CONOCIDOS } from '../../core/nfr-conocidos';
import { PsnService } from '../../core/psn.service';
import { errorCodigo, normalizarCodigo, urlImagenSegura } from '../../core/validacion';
import { WishlistService } from '../../core/wishlist.service';
import { CoverImgComponent } from '../../shared/cover-img/cover-img.component';
import { avisar } from '../../shared/ps3/aviso';
import { PsBtnComponent } from '../../shared/ps3/ps-btn.component';
import { XmbIconComponent } from '../../shared/ps3/xmb-icon.component';
import { LectorCamara } from './lector-camara';

/** de a cuántos juegos se muestra el catálogo en la tarjeta del código genérico */
const TANDA_GENERICO = 30;

/** Un juego en la lista del código genérico; `conocido` = se sabe que tuvo copias «Not for Resale». */
interface ItemGenerico {
  game: Game;
  eds: Edition[];
  conocido: boolean;
}

/** Qué hace un escaneo: sumar el juego a Míos (lo de siempre) o solo decir si ya lo tenés. */
export type ModoEscaner = 'agregar' | 'consultar';
const LS_MODO = 'ps3_escaner_modo_v1';

function leerModo(): ModoEscaner {
  try {
    return localStorage.getItem(LS_MODO) === 'consultar' ? 'consultar' : 'agregar';
  } catch {
    return 'agregar';
  }
}

interface ScanHit {
  code: string;
  serial: string;
  game: Game;
  edition: Edition;
  /** este escaneo lo sumó a Míos recién (se puede deshacer) */
  agregado: boolean;
  /** lo reconoció la base de códigos y se vinculó solo */
  auto?: boolean;
  /** lo reconoció otra gente que ya había vinculado ese código */
  comunidad?: boolean;
  /** la caja estaba en la lista que trae la app (Redump) */
  deLista?: boolean;
  /** la edición que había puesto PSN (suposición de región) y la caja reemplazó */
  reemplazo?: string;
  /** PSN ya había puesto justo esta edición: con el escaneo pasa a tu colección */
  dePsn?: boolean;
  /** copia promocional «Not for Resale» (código genérico, sin vínculo) */
  promocional?: boolean;
}

/** Lo que hizo un escaneo con Míos. */
type Suma = Pick<ScanHit, 'agregado' | 'reemplazo' | 'dePsn'>;

@Component({
  selector: 'app-scanner',
  host: { '(document:keydown.escape)': 'cartel.set(false)' },
  standalone: true,
  imports: [TPipe, DatePipe, IonContent, IonButton, IonIcon, CoverImgComponent, PsBtnComponent, XmbIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './scanner.page.html',
  styleUrls: ['./scanner.page.scss'],
})
export class ScannerPage implements OnInit, OnDestroy, ViewWillLeave {
  protected readonly catalog = inject(CatalogService);
  protected readonly collection = inject(CollectionService);
  protected readonly wishlist = inject(WishlistService);
  protected readonly barcodes = inject(BarcodeService);
  protected readonly historial = inject(HistorialEscaneosService);
  private readonly psn = inject(PsnService);
  protected readonly promocionales = inject(PromocionalesService);
  private readonly toastCtrl = inject(ToastController);

  protected readonly REGION_LABEL = REGION_LABEL;
  protected readonly modo = signal<ModoEscaner>(leerModo());

  private readonly video = viewChild<ElementRef<HTMLVideoElement>>('video');
  private readonly content = viewChild<IonContentEl>(IonContent);
  private readonly cajaSugerido = viewChild<ElementRef<HTMLElement>>('cajaSugerido');
  /** la cámara y el detector; cada código leído viene a handleCode (y la lectura queda en pausa) */
  private readonly lector = new LectorCamara((codigo) => this.handleCode(codigo));
  protected readonly camaraDisponible = this.lector.disponible;
  protected readonly scanning = this.lector.activa;
  protected readonly cameraError = this.lector.error;
  /** por qué no se aceptó el código escrito a mano */
  protected readonly manualError = signal<string | null>(null);
  /**
   * Código genérico de una copia promocional (0 00000 00000 0): lo comparten
   * muchos juegos, así que no se vincula; se elige cuál es la caja.
   */
  protected readonly generico = signal<string | null>(null);

  /** las copias promocionales ya registradas, para elegir de un toque */
  protected readonly promos = computed(() =>
    this.promocionales.serials()
      .map((s) => this.bySerial().get(s))
      .filter((r): r is { game: Game; edition: Edition } => r !== undefined));

  /** último código leído (para vincular si es desconocido) */
  protected readonly unknownCode = signal<string | null>(null);
  protected readonly hit = signal<ScanHit | null>(null);
  /** el cartel de «juego escaneado» encima de todo, con el resultado */
  protected readonly cartel = signal(false);
  /** las cajas que la app ya trae vinculadas */
  private listaConocida: ReadonlyMap<string, CajaConocida> = new Map();
  protected readonly query = signal('');
  /** nombre del producto según la base pública de códigos, si se encontró */
  protected readonly upcHint = signal<string | null>(null);
  /** foto real del producto según la base pública de códigos, si se encontró */
  protected readonly upcImage = signal<string | null>(null);
  /** el juego del catálogo que corresponde al producto, según la base de códigos */
  protected readonly sugerido = signal<Game | null>(null);
  /** sus ediciones que coinciden con el código (región, reedición); con «ver todas», todas */
  protected readonly candidatas = signal<readonly Edition[]>([]);
  /** reedición que nombra la tienda y el catálogo no separa (Platinum europea): va con el vínculo */
  protected readonly variante = signal<string | null>(null);
  /** cuántas personas vincularon este código a lo que se sugiere (0 = la sugerencia no es de la comunidad) */
  protected readonly personas = signal(0);
  protected readonly verTodas = signal(false);
  /**
   * Reediciones del sugerido que el catálogo guarda como otro juego (GOTY,
   * Complete…), con sus ediciones de la región del código: la base de códigos
   * no siempre nombra la edición y así el serial de la caja aparece igual.
   */
  protected readonly reediciones = signal<readonly { juego: Game; marca: string; eds: readonly Edition[] }[]>([]);
  /** la base de códigos no contestó (sin red o caída) */
  protected readonly upcSinRespuesta = signal(false);
  /** se agotaron las consultas gratis del día; `libre` = a qué hora se liberan, si se sabe */
  protected readonly upcLimite = signal<{ libre: Date | null } | null>(null);
  private readonly upc = inject(UpcService);

  /** «hoy a las 11:28» / «mañana 11:28» / «10/12 11:28», para cuándo se libera el cupo */
  protected diaLibre(d: Date): string {
    const hoy = new Date();
    const manana = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + 1);
    if (d.toDateString() === hoy.toDateString()) return t("'hoy a las' HH:mm");
    if (d.toDateString() === manana.toDateString()) return t("'mañana a las' HH:mm");
    return 'd/M HH:mm';
  }

  /** serial → {game, edition} para resolver escaneos */
  private readonly bySerial = computed(() => {
    const map = new Map<string, { game: Game; edition: Edition }>();
    for (const g of this.catalog.games()) {
      for (const e of g.eds) map.set(e.id, { game: g, edition: e });
    }
    return map;
  });

  /** resultados de búsqueda para vincular un código desconocido */
  protected readonly results = computed<Game[]>(() => {
    const q = normalize(this.query().trim());
    if (q.length < 2) return [];
    const sugerido = this.sugerido();
    // el sugerido ya se muestra arriba con sus ediciones: no se repite en la lista
    return this.catalog.games().filter((g) => g !== sugerido && coincideBusqueda(g.search, q)).slice(0, 10);
  });

  // ---------- código genérico: el catálogo entero para elegir la copia ----------

  /**
   * No hay una lista completa de qué juegos tuvieron copias «Not for Resale»
   * (las hacían las editoras para prensa, tiendas y packs con la consola):
   * sin escribir se ven solo los conocidos (NFR_CONOCIDOS); al buscar, todo
   * el catálogo con los conocidos primero. Filtrable por región, de a tandas.
   */
  protected readonly regionGenerico = signal<Region | ''>('');
  protected readonly limiteGenerico = signal(TANDA_GENERICO);
  protected readonly REGIONES = Object.keys(REGION_LABEL) as Region[];

  private readonly catalogoGenerico = computed(() => {
    const q = normalize(this.query().trim());
    const region = this.regionGenerico();
    const conocidos: ItemGenerico[] = [];
    const resto: ItemGenerico[] = [];
    for (const g of this.catalog.games()) {
      if (q.length >= 2 && !coincideBusqueda(g.search, q)) continue;
      const eds = region ? g.eds.filter((e) => e.r === region) : g.eds;
      if (!eds.length) continue;
      const nfr = eds.filter((e) => NFR_CONOCIDOS.has(e.id));
      if (nfr.length) conocidos.push({ game: g, eds: [...nfr, ...eds.filter((e) => !NFR_CONOCIDOS.has(e.id))], conocido: true });
      else if (q.length >= 2) resto.push({ game: g, eds, conocido: false });
    }
    return [...conocidos, ...resto];
  });
  protected readonly NFR_CONOCIDOS = NFR_CONOCIDOS;
  /** ¿hay algo escrito en el buscador del código genérico? (sin texto se ven solo los conocidos) */
  protected readonly buscandoGenerico = computed(() => normalize(this.query().trim()).length >= 2);
  protected readonly listaGenerico = computed(() => this.catalogoGenerico().slice(0, this.limiteGenerico()));
  protected readonly restoGenerico = computed(() => this.catalogoGenerico().length - this.listaGenerico().length);

  protected filtrarGenerico(texto: string): void {
    this.query.set(texto);
    this.limiteGenerico.set(TANDA_GENERICO);
  }

  protected elegirRegionGenerico(r: Region | ''): void {
    this.regionGenerico.set(r);
    this.limiteGenerico.set(TANDA_GENERICO);
  }

  constructor() {
    addIcons({ cameraOutline, stopCircleOutline });
  }

  async ngOnInit(): Promise<void> {
    await this.catalog.load();
    this.listaConocida = await this.barcodes.listaConocida();
    // lo escaneado sin red en otra visita: si ahora hay conexión, se consulta
    const n = await this.historial.reintentar();
    if (n) void this.toast(t('Se consultaron {0} códigos que habías escaneado sin conexión: mirá «Últimos escaneos».', n));
  }

  ionViewWillLeave(): void {
    this.stopCamera();
  }

  ngOnDestroy(): void {
    this.stopCamera();
  }

  protected elegirModo(modo: ModoEscaner): void {
    this.modo.set(modo);
    try {
      localStorage.setItem(LS_MODO, modo);
    } catch {
      // sin almacenamiento: vale para esta visita
    }
  }

  protected startCamera(): Promise<void> {
    return this.lector.iniciar(this.video()?.nativeElement);
  }

  protected stopCamera(): void {
    this.lector.detener();
  }

  protected manualSubmit(input: HTMLInputElement): void {
    // la cámara ya entrega códigos verificados; lo escrito a mano se revisa
    // (un dígito mal tipeado vincularía la caja equivocada para siempre)
    const error = errorCodigo(input.value);
    this.manualError.set(error);
    if (error) return; // el texto queda para corregirlo
    this.handleCode(normalizarCodigo(input.value));
    input.value = '';
  }

  protected handleCode(code: string): void {
    // pausa la detección mientras se muestra el resultado
    this.lector.pausar();

    // feedback inmediato: el resultado aparece debajo de la cámara y sin esto
    // parecía que el escaneo "no devolvía nada"
    navigator.vibrate?.(80);
    if (esCodigoGenerico(code)) {
      this.mostrarGenerico(code);
      return;
    }
    let serial = this.barcodes.lookup(code);
    // una caja que la app ya trae vinculada: se vincula sola, como si ya la conociera
    const conocida = serial ? undefined : this.listaConocida.get(code);
    if (conocida && this.bySerial().has(conocida.serial)) serial = conocida.serial;
    const resolved = serial ? this.bySerial().get(serial) : undefined;
    this.historial.registrar(code);
    if (serial && resolved) {
      // antes de vincular: después, esa edición ya cuenta como escaneada
      const puestaPorPsn = this.psn.edicionPuestaPorPsn(resolved.game);
      if (conocida) this.barcodes.link(code, serial, undefined, conocida.variante);
      const suma = this.sumarAMios(serial, puestaPorPsn);
      this.hit.set({ code, serial, ...resolved, ...suma, deLista: !!conocida });
      this.cartel.set(true);
      this.unknownCode.set(null);
      const titulo = resolved.edition.ft ?? resolved.game.t;
      void this.toast(
        suma.agregado ? t('Agregado a Míos: {0}', titulo)
        : this.modo() === 'agregar' ? t('Ya estaba en Míos: {0}', titulo)
        : t('Código {0} → {1}', code, resolved.edition.id),
      );
    } else {
      this.hit.set(null);
      this.mostrarNuevo(code);
      void this.toast(t('Código {0} leído: es nuevo, vinculalo abajo', code));
    }
    // bajar hasta el resultado
    setTimeout(() => void this.content()?.scrollToBottom(350), 60);
  }

  /** Tarjeta «Código genérico»: elegir cuál de las copias promocionales es (o buscar otra). */
  private mostrarGenerico(code: string): void {
    // si antes se había vinculado como un código común, ese juego pasa a la lista
    // y el vínculo se va (si no, todas las copias promocionales serían ese juego)
    const vinculado = this.barcodes.lookup(code);
    if (vinculado) {
      this.promocionales.agregar(vinculado);
      this.barcodes.unlink(code);
    }
    this.hit.set(null);
    this.unknownCode.set(null);
    this.query.set('');
    this.regionGenerico.set('');
    this.limiteGenerico.set(TANDA_GENERICO);
    this.generico.set(code);
    void this.toast(t('Código genérico de copia promocional: elegí qué juego es'));
    setTimeout(() => void this.content()?.scrollToBottom(350), 60);
  }

  /** La caja promocional es esta edición: queda en la lista y, en modo «Agregar», en Míos. */
  protected elegirPromocional(game: Game, edition: Edition): void {
    const code = this.generico();
    if (!code) return;
    const puestaPorPsn = this.psn.edicionPuestaPorPsn(game);
    this.promocionales.agregar(edition.id);
    const suma = this.sumarAMios(edition.id, puestaPorPsn);
    this.hit.set({ code, serial: edition.id, game, edition, ...suma, promocional: true });
    this.cartel.set(true);
    this.generico.set(null);
    const titulo = edition.ft ?? game.t;
    void this.toast(suma.agregado ? t('Agregado a Míos: {0}', titulo) : t('Copia promocional: {0}', titulo));
  }

  /** «No es esta»: deshace lo que sumó y vuelve a la lista para elegir otra. */
  protected otraPromocional(): void {
    const h = this.hit();
    if (!h?.promocional) return;
    this.deshacer();
    this.mostrarGenerico(h.code);
  }

  /**
   * Tarjeta «Código nuevo» en limpio para `code`, y a preguntarle a la base de
   * códigos. Sin `auto` (venimos de «¿vínculo equivocado?») no se vincula solo:
   * se sugiere y elige el usuario.
   */
  private mostrarNuevo(code: string, auto = true): void {
    this.unknownCode.set(code);
    this.query.set('');
    this.upcHint.set(null);
    this.upcImage.set(null);
    this.sugerido.set(null);
    this.candidatas.set([]);
    this.variante.set(null);
    this.verTodas.set(false);
    this.reediciones.set([]);
    this.upcSinRespuesta.set(false);
    this.upcLimite.set(null);
    this.personas.set(0);
    void this.buscarCodigo(code, auto);
  }

  /**
   * Primero lo que vinculó la comunidad (la caja en la mano de otro
   * coleccionista vale más que el título de una tienda) y, si no alcanza, la
   * base pública. Lo que no es confiable solo se sugiere.
   */
  private async buscarCodigo(code: string, auto: boolean): Promise<void> {
    const c = await this.barcodes.comunidad(code);
    if (this.unknownCode() !== code) return;
    const r = c ? this.bySerial().get(c.serial) : undefined;
    if (c && r) {
      this.variante.set(c.variante);
      if (c.confiable && auto) {
        this.linkEdition(r.game, r.edition, true, true);
        setTimeout(() => void this.content()?.scrollToBottom(350), 60);
        return;
      }
      this.personas.set(c.personas);
      this.sugerido.set(r.game);
      this.candidatas.set([r.edition]);
    }
    await this.lookupUpc(code, auto);
  }

  /**
   * Consulta la base pública UPCitemdb (gratuita, limitada) para autocompletar
   * la búsqueda con el nombre del producto y, si trae foto, usarla como
   * carátula real de la edición al vincular (distingue Greatest Hits/Platinum
   * de la caja original aunque GameTDB comparta el mismo serial/carátula).
   * Si falla (sin red/límite del día/desconocido), el flujo manual sigue igual.
   */
  private async lookupUpc(code: string, auto: boolean): Promise<void> {
    const r = await this.upc.consultar(code);
    // sin respuesta o sin cupo: queda pendiente y se consulta sola al volver la red
    if (r.tipo !== 'producto') this.historial.marcar(code, { estado: 'pendiente' });
    else if (r.producto.titulo) this.historial.marcar(code, { sugerencia: r.producto.titulo });
    if (this.unknownCode() !== code) return;
    if (r.tipo === 'limite') {
      this.upcLimite.set({ libre: r.libre });
      return;
    }
    if (r.tipo === 'error') {
      this.upcSinRespuesta.set(true);
      return;
    }
    const { titulo, imagen, ofertas } = r.producto;
    const foto = urlImagenSegura(imagen);
    if (foto) this.upcImage.set(foto);
    if (!titulo) return;
    this.upcHint.set(titulo);
    // si el producto es un juego del catálogo y la edición no deja dudas
    // (región del código, reedición), se vincula sola y va a Míos; si hay
    // varias posibles, se muestran para elegir de un toque
    const s = sugerenciaDelProducto(code, titulo, ofertas, this.catalog.games());
    if (s) {
      this.variante.set(s.variante);
      this.reediciones.set(s.reediciones);
      if (s.seguro && auto) {
        this.linkEdition(s.juego, s.ediciones[0], true);
        setTimeout(() => void this.content()?.scrollToBottom(350), 60);
        return;
      }
      this.personas.set(0);
      this.sugerido.set(s.juego);
      this.candidatas.set(s.ediciones);
      // sin prellenar la búsqueda: con el título, una saga larga (Assassin's
      // Creed) listaba diez juegos y tapaba la sugerencia; queda a mano por si no es
      setTimeout(() => this.cajaSugerido()?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60);
      return;
    }
    if (this.sugerido()) return; // ya está la de la comunidad
    const q = limpiarTituloProducto(titulo).split(' ').slice(0, 4).join(' ');
    if (q.length >= 3) this.query.set(q);
  }

  protected linkEdition(game: Game, edition: Edition, auto = false, comunidad = false): void {
    const code = this.unknownCode();
    if (!code) return;
    // antes de vincular: después, esa edición ya cuenta como escaneada
    const puestaPorPsn = this.psn.edicionPuestaPorPsn(game);
    const variante = this.variante() ?? undefined;
    this.barcodes.link(code, edition.id, this.upcImage() ?? undefined, variante);
    const suma = this.sumarAMios(edition.id, puestaPorPsn);
    this.hit.set({ code, serial: edition.id, game, edition, ...suma, auto, comunidad });
    this.cartel.set(true);
    this.unknownCode.set(null);
    const titulo = (edition.ft ?? game.t) + (variante ? ` (${t(variante)})` : '');
    void this.toast(
      suma.agregado ? t(auto ? 'Reconocido y agregado a Míos: {0}' : 'Código vinculado y agregado a Míos: {0}', titulo)
      : suma.dePsn ? t('{0} pasó a tu colección (ya figuraba por PSN)', titulo)
      : auto ? t('Reconocido: {0}', titulo)
      : t('Código {0} vinculado a {1}.', code, edition.id),
    );
  }

  /**
   * En modo «Agregar a Míos», suma la edición si no estaba. `puestaPorPsn` es
   * la edición que había puesto la importación de PSN para ese juego (sin
   * saber la región del disco): si es otra, la caja escaneada la reemplaza.
   */
  private sumarAMios(serial: string, puestaPorPsn: string | null): Suma {
    if (this.modo() !== 'agregar') return { agregado: false };
    if (puestaPorPsn === serial) return { agregado: false, dePsn: true };
    if (this.collection.isOwned(serial)) return { agregado: false };
    this.collection.toggle(serial, true);
    if (!puestaPorPsn) return { agregado: true };
    this.collection.toggle(puestaPorPsn, false);
    return { agregado: true, reemplazo: puestaPorPsn };
  }

  /** Saca de Míos lo que acaba de sumar este escaneo (y vuelve lo que había puesto PSN). */
  protected deshacer(): void {
    const h = this.hit();
    if (!h?.agregado) return;
    this.collection.toggle(h.serial, false);
    if (h.reemplazo) this.collection.toggle(h.reemplazo, true);
    this.hit.set({ ...h, agregado: false, reemplazo: undefined });
    void this.toast(t('Quitado de Míos: {0}', h.edition.ft ?? h.game.t));
  }

  protected unlink(): void {
    const h = this.hit();
    if (!h) return;
    this.barcodes.unlink(h.code);
    // si el vínculo estaba mal, lo que sumó este escaneo tampoco va
    if (h.agregado) this.collection.toggle(h.serial, false);
    if (h.agregado && h.reemplazo) this.collection.toggle(h.reemplazo, true);
    this.hit.set(null);
    // sin esto quedaba la sugerencia/búsqueda del código anterior
    this.mostrarNuevo(h.code, false);
  }

  protected isOwned(serial: string): boolean {
    this.collection.owned();
    return this.collection.isOwned(serial);
  }

  protected toggleOwned(serial: string, ev: Event): void {
    this.collection.toggle(serial, (ev.target as HTMLInputElement).checked);
  }

  protected wished(k: string): boolean {
    this.wishlist.items();
    return this.wishlist.has(k);
  }

  /** Título de lo que tiene vinculado un código (o null si no está vinculado). */
  protected tituloDe(code: string): string | null {
    this.barcodes.count(); // dependencia reactiva
    const serial = this.barcodes.lookup(code);
    const r = serial ? this.bySerial().get(serial) : undefined;
    return r ? (r.edition.ft ?? r.game.t) : null;
  }

  /** Vuelve a abrir un código del historial, como si se acabara de leer. */
  protected abrirEscaneo(code: string): void {
    this.handleCode(code);
  }

  protected scanNext(): void {
    this.cartel.set(false);
    this.generico.set(null);
    this.hit.set(null);
    this.unknownCode.set(null);
    this.lector.seguir();
  }

  private toast(message: string): Promise<void> {
    return avisar(this.toastCtrl, message, { duracion: 2500 });
  }
}
