import {
  ChangeDetectionStrategy, Component, ElementRef, OnDestroy, OnInit, computed, inject, signal, viewChild,
} from '@angular/core';
import { ViewWillLeave } from '@ionic/angular';
import { IonButton, IonContent, IonIcon, ToastController } from '@ionic/angular/standalone';
import type { IonContent as IonContentEl } from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import { cameraOutline, stopCircleOutline } from 'ionicons/icons';
import { BarcodeService, CajaConocida } from '../../core/barcode.service';
import { CatalogService } from '../../core/catalog.service';
import { CollectionService } from '../../core/collection.service';
import { edicionesDelProducto, juegoDeLosNombres, limpiarTituloProducto, regionesDelCodigo, reedicionesDe } from '../../core/codigos';
import { Edition, Game, ORIGEN_FUNCIONES, REGION_LABEL, coincideBusqueda, normalize } from '../../core/models';
import { TPipe, t } from '../../core/i18n';
import { PsnService } from '../../core/psn.service';
import { errorCodigo, normalizarCodigo, urlImagenSegura } from '../../core/validacion';
import { WishlistService } from '../../core/wishlist.service';
import { CoverImgComponent } from '../../shared/cover-img/cover-img.component';
import { avisar } from '../../shared/ps3/aviso';
import { PsBtnComponent } from '../../shared/ps3/ps-btn.component';
import { XmbIconComponent } from '../../shared/ps3/xmb-icon.component';

/** Lo que entrega un detector de códigos: el nativo del navegador o el de ZXing. */
interface Detector {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
}
interface DetectorNativo {
  new (options?: { formats: string[] }): Detector;
  getSupportedFormats?(): Promise<string[]>;
}
declare global {
  interface Window {
    BarcodeDetector?: DetectorNativo;
  }
}

/** Los códigos de las cajas: EAN-13/EAN-8 (Europa, Japón) y UPC-A/UPC-E (América). */
const FORMATOS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'] as const;

/**
 * El detector nativo (Chrome en Android y Mac) o, si el navegador no trae
 * uno (Chrome en Windows, Safari del iPhone, Firefox), ZXing compilado a
 * WebAssembly. El .wasm lo sirve la propia app: sin depender de un CDN y
 * se carga recién la primera vez que se prende la cámara.
 */
async function crearDetector(): Promise<Detector> {
  const Nativo = window.BarcodeDetector;
  if (Nativo) {
    const soportados = Nativo.getSupportedFormats
      ? await Nativo.getSupportedFormats().catch(() => [] as string[])
      : [...FORMATOS];
    const formatos = FORMATOS.filter((f) => soportados.includes(f));
    if (formatos.length) return new Nativo({ formats: formatos });
  }
  const { BarcodeDetector, prepareZXingModule } = await import('barcode-detector/ponyfill');
  prepareZXingModule({
    overrides: {
      locateFile: (archivo: string, prefijo: string) =>
        archivo.endsWith('.wasm') ? new URL(`assets/zxing/${archivo}`, document.baseURI).href : prefijo + archivo,
    },
  });
  return new BarcodeDetector({ formats: [...FORMATOS] });
}

/**
 * La cámara de atrás si hay (celular); si no, cualquiera (la webcam de la PC).
 * Si el dispositivo no acepta ni lo mínimo pedido, se reintenta sin condiciones.
 */
async function pedirCamara(): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
    });
  } catch (e) {
    if ((e as { name?: string })?.name !== 'OverconstrainedError') throw e;
    return navigator.mediaDevices.getUserMedia({ video: true });
  }
}

/** Por qué no se pudo prender la cámara, dicho para el usuario (antes todo era «¿permiso denegado?»). */
export function mensajeErrorCamara(e: unknown): string {
  switch ((e as { name?: string })?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'No diste permiso para usar la cámara. Habilitalo desde el candado de la barra de direcciones (o en los permisos de la app) y volvé a tocar «Iniciar cámara».';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'No se encontró ninguna cámara en este dispositivo. Usá la entrada manual.';
    case 'NotReadableError':
    case 'AbortError':
      return 'La cámara está en uso por otra aplicación (Zoom, Teams, otra pestaña…). Cerrala y volvé a intentar.';
    default:
      return 'No se pudo prender la cámara. Usá la entrada manual.';
  }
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
  /** la caja estaba en la lista que trae la app (Redump) */
  deLista?: boolean;
  /** la edición que había puesto PSN (suposición de región) y la caja reemplazó */
  reemplazo?: string;
  /** PSN ya había puesto justo esta edición: con el escaneo pasa a tu colección */
  dePsn?: boolean;
}

/** Lo que hizo un escaneo con Míos. */
type Suma = Pick<ScanHit, 'agregado' | 'reemplazo' | 'dePsn'>;

@Component({
  selector: 'app-scanner',
  host: { '(document:keydown.escape)': 'cartel.set(false)' },
  standalone: true,
  imports: [TPipe, IonContent, IonButton, IonIcon, CoverImgComponent, PsBtnComponent, XmbIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './scanner.page.html',
  styleUrls: ['./scanner.page.scss'],
})
export class ScannerPage implements OnInit, OnDestroy, ViewWillLeave {
  protected readonly catalog = inject(CatalogService);
  protected readonly collection = inject(CollectionService);
  protected readonly wishlist = inject(WishlistService);
  protected readonly barcodes = inject(BarcodeService);
  private readonly psn = inject(PsnService);
  private readonly toastCtrl = inject(ToastController);

  protected readonly REGION_LABEL = REGION_LABEL;
  /** con el lector de ZXing alcanza con que el navegador deje usar la cámara */
  protected readonly camaraDisponible = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
  protected readonly modo = signal<ModoEscaner>(leerModo());

  private readonly video = viewChild<ElementRef<HTMLVideoElement>>('video');
  private readonly content = viewChild<IonContentEl>(IonContent);
  private readonly cajaSugerido = viewChild<ElementRef<HTMLElement>>('cajaSugerido');
  private stream: MediaStream | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private detector: Detector | null = null;
  /** un cuadro todavía en análisis: ZXing puede tardar más que el intervalo */
  private detectando = false;

  protected readonly scanning = signal(false);
  protected readonly cameraError = signal<string | null>(null);
  /** por qué no se aceptó el código escrito a mano */
  protected readonly manualError = signal<string | null>(null);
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
  protected readonly verTodas = signal(false);
  /**
   * Reediciones del sugerido que el catálogo guarda como otro juego (GOTY,
   * Complete…), con sus ediciones de la región del código: la base de códigos
   * no siempre nombra la edición y así el serial de la caja aparece igual.
   */
  protected readonly reediciones = signal<readonly { juego: Game; marca: string; eds: readonly Edition[] }[]>([]);
  /** la base de códigos no contestó (sin red o se agotó el cupo del día) */
  protected readonly upcSinRespuesta = signal(false);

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

  constructor() {
    addIcons({ cameraOutline, stopCircleOutline });
  }

  async ngOnInit(): Promise<void> {
    await this.catalog.load();
    this.listaConocida = await this.barcodes.listaConocida();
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

  protected async startCamera(): Promise<void> {
    this.cameraError.set(null);
    if (!this.camaraDisponible) {
      this.cameraError.set('Este navegador no permite usar la cámara. Usá la entrada manual.');
      return;
    }
    try {
      this.detector ??= await crearDetector();
    } catch {
      this.cameraError.set('No se pudo cargar el lector de códigos (¿sin conexión?). Usá la entrada manual.');
      return;
    }
    try {
      this.stream = await pedirCamara();
      const videoEl = this.video()?.nativeElement;
      if (!videoEl) return;
      videoEl.srcObject = this.stream;
      await videoEl.play();
      this.scanning.set(true);
      this.timer = setInterval(() => void this.detectFrame(), 350);
    } catch (e) {
      // que no quede la cámara prendida si falló después de abrirla
      this.stream?.getTracks().forEach((t) => t.stop());
      this.stream = null;
      this.cameraError.set(mensajeErrorCamara(e));
    }
  }

  protected stopCamera(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.scanning.set(false);
  }

  private async detectFrame(): Promise<void> {
    const videoEl = this.video()?.nativeElement;
    if (!videoEl || !this.detector || videoEl.readyState < 2 || this.detectando) return;
    this.detectando = true;
    try {
      const found = await this.detector.detect(videoEl);
      // solo códigos de caja que pasan la verificación (largo y dígito verificador)
      const codigo = found.map((f) => normalizarCodigo(f.rawValue)).find((c) => !errorCodigo(c));
      if (codigo && this.timer) this.handleCode(codigo);
    } catch {
      // frame no decodificable: se ignora
    } finally {
      this.detectando = false;
    }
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
    if (this.timer) clearInterval(this.timer);
    this.timer = null;

    // feedback inmediato: el resultado aparece debajo de la cámara y sin esto
    // parecía que el escaneo "no devolvía nada"
    navigator.vibrate?.(80);
    let serial = this.barcodes.lookup(code);
    // una caja que la app ya trae vinculada: se vincula sola, como si ya la conociera
    const conocida = serial ? undefined : this.listaConocida.get(code);
    if (conocida && this.bySerial().has(conocida.serial)) serial = conocida.serial;
    const resolved = serial ? this.bySerial().get(serial) : undefined;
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
    void this.lookupUpc(code, auto);
  }

  /**
   * Consulta la base pública UPCitemdb (gratuita, limitada) para autocompletar
   * la búsqueda con el nombre del producto y, si trae foto, usarla como
   * carátula real de la edición al vincular (distingue Greatest Hits/Platinum
   * de la caja original aunque GameTDB comparta el mismo serial/carátula).
   * Si falla (sin red/límite del día/desconocido), el flujo manual sigue igual.
   */
  private async lookupUpc(code: string, auto: boolean): Promise<void> {
    try {
      // por nuestra Pages Function: UPCitemdb no acepta pedidos desde otro
      // sitio (CORS) y desde el navegador la consulta fallaba siempre en silencio
      const res = await fetch(`${ORIGEN_FUNCIONES}/upc/${encodeURIComponent(code)}`);
      if (this.unknownCode() !== code) return;
      if (!res.ok) {
        this.upcSinRespuesta.set(true);
        return;
      }
      const data = (await res.json()) as { titulo?: string | null; imagen?: string | null; ofertas?: unknown };
      if (this.unknownCode() !== code) return;
      const foto = urlImagenSegura(data.imagen);
      if (foto) this.upcImage.set(foto);
      if (typeof data.titulo !== 'string' || !data.titulo.trim()) return;
      const titulo = data.titulo.slice(0, 200);
      this.upcHint.set(titulo);
      // si el producto es un juego del catálogo y la edición no deja dudas
      // (región del código, reedición), se vincula sola y va a Míos; si hay
      // varias posibles, se muestran para elegir de un toque
      // las ofertas de las tiendas completan el título cuando viene cortado
      const ofertas = Array.isArray(data.ofertas)
        ? data.ofertas.filter((o): o is string => typeof o === 'string').map((o) => o.slice(0, 200)).slice(0, 12)
        : [];
      const juego = juegoDeLosNombres(titulo, ofertas, this.catalog.games());
      if (juego) {
        const nombres = [titulo, ...ofertas].join(' | ');
        const { ediciones, seguro, variante } = edicionesDelProducto(code, nombres, juego);
        this.variante.set(variante);
        const regiones = regionesDelCodigo(code);
        const reediciones = reedicionesDe(juego, this.catalog.games())
          .map((r) => ({ ...r, eds: r.juego.eds.filter((e) => !regiones || regiones.includes(e.r)) }))
          .filter((r) => r.eds.length > 0);
        this.reediciones.set(reediciones);
        // si hay una reedición posible en la misma región, que elija el usuario
        if (seguro && auto && reediciones.length === 0) {
          this.linkEdition(juego, ediciones[0], true);
          setTimeout(() => void this.content()?.scrollToBottom(350), 60);
          return;
        }
        this.sugerido.set(juego);
        this.candidatas.set(ediciones);
        // sin prellenar la búsqueda: con el título, una saga larga (Assassin's
        // Creed) listaba diez juegos y tapaba la sugerencia; queda a mano por si no es
        setTimeout(() => this.cajaSugerido()?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60);
        return;
      }
      const q = limpiarTituloProducto(titulo).split(' ').slice(0, 4).join(' ');
      if (q.length >= 3) this.query.set(q);
    } catch {
      if (this.unknownCode() === code) this.upcSinRespuesta.set(true);
    }
  }

  protected linkEdition(game: Game, edition: Edition, auto = false): void {
    const code = this.unknownCode();
    if (!code) return;
    // antes de vincular: después, esa edición ya cuenta como escaneada
    const puestaPorPsn = this.psn.edicionPuestaPorPsn(game);
    const variante = this.variante() ?? undefined;
    this.barcodes.link(code, edition.id, this.upcImage() ?? undefined, variante);
    const suma = this.sumarAMios(edition.id, puestaPorPsn);
    this.hit.set({ code, serial: edition.id, game, edition, ...suma, auto });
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

  protected scanNext(): void {
    this.cartel.set(false);
    this.hit.set(null);
    this.unknownCode.set(null);
    if (this.scanning() && !this.timer) {
      this.timer = setInterval(() => void this.detectFrame(), 350);
    }
  }

  private toast(message: string): Promise<void> {
    return avisar(this.toastCtrl, message, { duracion: 2500 });
  }
}
