import {
  ChangeDetectionStrategy, Component, ElementRef, OnDestroy, OnInit, computed, inject, signal, viewChild,
} from '@angular/core';
import { ViewWillLeave } from '@ionic/angular';
import { IonButton, IonContent, IonIcon, ToastController } from '@ionic/angular/standalone';
import type { IonContent as IonContentEl } from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import { cameraOutline, stopCircleOutline } from 'ionicons/icons';
import { BarcodeService } from '../../core/barcode.service';
import { CatalogService } from '../../core/catalog.service';
import { CollectionService } from '../../core/collection.service';
import { juegoDelProducto, limpiarTituloProducto } from '../../core/codigos';
import { Edition, Game, ORIGEN_FUNCIONES, REGION_LABEL, normalize } from '../../core/models';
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
      return 'No diste permiso para usar la cámara. Habilitalo desde el candado de la barra de direcciones ' +
        '(o en los permisos de la app) y volvé a tocar «Iniciar cámara».';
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
}

@Component({
  selector: 'app-scanner',
  standalone: true,
  imports: [IonContent, IonButton, IonIcon, CoverImgComponent, PsBtnComponent, XmbIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './scanner.page.html',
  styleUrls: ['./scanner.page.scss'],
})
export class ScannerPage implements OnInit, OnDestroy, ViewWillLeave {
  protected readonly catalog = inject(CatalogService);
  protected readonly collection = inject(CollectionService);
  protected readonly wishlist = inject(WishlistService);
  protected readonly barcodes = inject(BarcodeService);
  private readonly toastCtrl = inject(ToastController);

  protected readonly REGION_LABEL = REGION_LABEL;
  /** con el lector de ZXing alcanza con que el navegador deje usar la cámara */
  protected readonly camaraDisponible = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
  protected readonly modo = signal<ModoEscaner>(leerModo());

  private readonly video = viewChild<ElementRef<HTMLVideoElement>>('video');
  private readonly content = viewChild<IonContentEl>(IonContent);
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
  protected readonly query = signal('');
  /** nombre del producto según la base pública de códigos, si se encontró */
  protected readonly upcHint = signal<string | null>(null);
  /** foto real del producto según la base pública de códigos, si se encontró */
  protected readonly upcImage = signal<string | null>(null);
  /** el juego del catálogo que corresponde al producto, según la base de códigos */
  protected readonly sugerido = signal<Game | null>(null);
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
    return this.catalog.games().filter((g) => g !== sugerido && g.search.includes(q)).slice(0, 10);
  });

  constructor() {
    addIcons({ cameraOutline, stopCircleOutline });
  }

  async ngOnInit(): Promise<void> {
    await this.catalog.load();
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
    const serial = this.barcodes.lookup(code);
    const resolved = serial ? this.bySerial().get(serial) : undefined;
    if (serial && resolved) {
      const agregado = this.sumarAMios(serial);
      this.hit.set({ code, serial, ...resolved, agregado });
      this.unknownCode.set(null);
      const titulo = resolved.edition.ft ?? resolved.game.t;
      void this.toast(
        agregado ? `Agregado a Míos: ${titulo}`
        : this.modo() === 'agregar' ? `Ya estaba en Míos: ${titulo}`
        : `Código ${code} → ${resolved.edition.id}`,
      );
    } else {
      this.hit.set(null);
      this.mostrarNuevo(code);
      void this.toast(`Código ${code} leído: es nuevo, vinculalo abajo`);
    }
    // bajar hasta el resultado
    setTimeout(() => void this.content()?.scrollToBottom(350), 60);
  }

  /** Tarjeta «Código nuevo» en limpio para `code`, y a preguntarle a la base de códigos. */
  private mostrarNuevo(code: string): void {
    this.unknownCode.set(code);
    this.query.set('');
    this.upcHint.set(null);
    this.upcImage.set(null);
    this.sugerido.set(null);
    this.upcSinRespuesta.set(false);
    void this.lookupUpc(code);
  }

  /**
   * Consulta la base pública UPCitemdb (gratuita, limitada) para autocompletar
   * la búsqueda con el nombre del producto y, si trae foto, usarla como
   * carátula real de la edición al vincular (distingue Greatest Hits/Platinum
   * de la caja original aunque GameTDB comparta el mismo serial/carátula).
   * Si falla (sin red/límite del día/desconocido), el flujo manual sigue igual.
   */
  private async lookupUpc(code: string): Promise<void> {
    try {
      // por nuestra Pages Function: UPCitemdb no acepta pedidos desde otro
      // sitio (CORS) y desde el navegador la consulta fallaba siempre en silencio
      const res = await fetch(`${ORIGEN_FUNCIONES}/upc/${encodeURIComponent(code)}`);
      if (this.unknownCode() !== code) return;
      if (!res.ok) {
        this.upcSinRespuesta.set(true);
        return;
      }
      const data = (await res.json()) as { titulo?: string | null; imagen?: string | null };
      if (this.unknownCode() !== code) return;
      const foto = urlImagenSegura(data.imagen);
      if (foto) this.upcImage.set(foto);
      if (typeof data.titulo !== 'string' || !data.titulo.trim()) return;
      const titulo = data.titulo.slice(0, 200);
      this.upcHint.set(titulo);
      // si el producto es un juego del catálogo, se muestran sus ediciones para
      // vincular de un toque; si no, el nombre limpio queda como búsqueda
      const juego = juegoDelProducto(titulo, this.catalog.games());
      if (juego) {
        this.sugerido.set(juego);
        this.query.set(juego.t);
        return;
      }
      const q = limpiarTituloProducto(titulo).split(' ').slice(0, 4).join(' ');
      if (q.length >= 3) this.query.set(q);
    } catch {
      if (this.unknownCode() === code) this.upcSinRespuesta.set(true);
    }
  }

  protected linkEdition(game: Game, edition: Edition): void {
    const code = this.unknownCode();
    if (!code) return;
    this.barcodes.link(code, edition.id, this.upcImage() ?? undefined);
    const agregado = this.sumarAMios(edition.id);
    this.hit.set({ code, serial: edition.id, game, edition, agregado });
    this.unknownCode.set(null);
    void this.toast(agregado
      ? `Código vinculado y agregado a Míos: ${edition.ft ?? game.t}`
      : `Código ${code} vinculado a ${edition.id}.`);
  }

  /** En modo «Agregar a Míos», suma la edición si no estaba. Devuelve si la sumó. */
  private sumarAMios(serial: string): boolean {
    if (this.modo() !== 'agregar' || this.collection.isOwned(serial)) return false;
    this.collection.toggle(serial, true);
    return true;
  }

  /** Saca de Míos lo que acaba de sumar este escaneo. */
  protected deshacer(): void {
    const h = this.hit();
    if (!h?.agregado) return;
    this.collection.toggle(h.serial, false);
    this.hit.set({ ...h, agregado: false });
    void this.toast(`Quitado de Míos: ${h.edition.ft ?? h.game.t}`);
  }

  protected unlink(): void {
    const h = this.hit();
    if (!h) return;
    this.barcodes.unlink(h.code);
    // si el vínculo estaba mal, lo que sumó este escaneo tampoco va
    if (h.agregado) this.collection.toggle(h.serial, false);
    this.hit.set(null);
    // sin esto quedaba la sugerencia/búsqueda del código anterior
    this.mostrarNuevo(h.code);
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
