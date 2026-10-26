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
import { Edition, Game, REGION_LABEL, normalize } from '../../core/models';
import { errorCodigo, normalizarCodigo, urlImagenSegura } from '../../core/validacion';
import { WishlistService } from '../../core/wishlist.service';
import { CoverImgComponent } from '../../shared/cover-img/cover-img.component';
import { avisar } from '../../shared/ps3/aviso';
import { PsBtnComponent } from '../../shared/ps3/ps-btn.component';
import { XmbIconComponent } from '../../shared/ps3/xmb-icon.component';

/** API nativa del navegador (Chrome/Edge/WebView Android). */
interface Detector {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
}
declare global {
  interface Window {
    BarcodeDetector?: new (options?: { formats: string[] }) => Detector;
  }
}

interface ScanHit {
  code: string;
  serial: string;
  game: Game;
  edition: Edition;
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
  protected readonly supported = typeof window !== 'undefined' && !!window.BarcodeDetector;

  private readonly video = viewChild<ElementRef<HTMLVideoElement>>('video');
  private readonly content = viewChild<IonContentEl>(IonContent);
  private stream: MediaStream | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private detector: Detector | null = null;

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
    return this.catalog.games().filter((g) => g.search.includes(q)).slice(0, 10);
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

  protected async startCamera(): Promise<void> {
    this.cameraError.set(null);
    if (!window.BarcodeDetector) {
      this.cameraError.set('Este navegador no soporta detección de códigos. Usá la entrada manual.');
      return;
    }
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      const videoEl = this.video()?.nativeElement;
      if (!videoEl) return;
      videoEl.srcObject = this.stream;
      await videoEl.play();
      this.detector = new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a'] });
      this.scanning.set(true);
      this.timer = setInterval(() => void this.detectFrame(), 350);
    } catch {
      this.cameraError.set('No se pudo acceder a la cámara (¿permiso denegado?). Usá la entrada manual.');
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
    if (!videoEl || !this.detector || videoEl.readyState < 2) return;
    try {
      const found = await this.detector.detect(videoEl);
      if (found.length) this.handleCode(found[0].rawValue);
    } catch {
      // frame no decodificable: se ignora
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
      this.hit.set({ code, serial, ...resolved });
      this.unknownCode.set(null);
      void this.toast(`Código ${code} → ${resolved.edition.id}`);
    } else {
      this.hit.set(null);
      this.unknownCode.set(code);
      this.query.set('');
      this.upcHint.set(null);
      this.upcImage.set(null);
      void this.lookupUpc(code);
      void this.toast(`Código ${code} leído: es nuevo, vinculalo abajo`);
    }
    // bajar hasta el resultado
    setTimeout(() => void this.content()?.scrollToBottom(350), 60);
  }

  /**
   * Consulta la base pública UPCitemdb (gratuita, limitada) para autocompletar
   * la búsqueda con el nombre del producto y, si trae foto, usarla como
   * carátula real de la edición al vincular (distingue Greatest Hits/Platinum
   * de la caja original aunque GameTDB comparta el mismo serial/carátula).
   * Si falla (CORS/límite/desconocido), el flujo manual sigue igual.
   */
  private async lookupUpc(code: string): Promise<void> {
    try {
      const res = await fetch(`https://api.upcitemdb.com/prod/trial/lookup?upc=${encodeURIComponent(code)}`);
      if (!res.ok) return;
      const data = (await res.json()) as { items?: { title?: string; images?: string[] }[] };
      const item = data.items?.[0];
      const title = item?.title;
      if (this.unknownCode() !== code) return;
      const foto = urlImagenSegura(item?.images?.[0]);
      if (foto) this.upcImage.set(foto);
      if (typeof title !== 'string' || !title.trim()) return;
      this.upcHint.set(title.slice(0, 200));
      // primeras palabras "limpias" del nombre como búsqueda inicial
      const q = title
        .slice(0, 200)
        .replace(/\b(ps3|playstation\s*3|sony|videogame|video game|nuevo|new|sealed)\b/gi, ' ')
        .replace(/[^\p{L}\p{N} ]/gu, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .split(' ')
        .slice(0, 4)
        .join(' ');
      if (q.length >= 3) this.query.set(q);
    } catch {
      // sin red hacia la base pública: no pasa nada
    }
  }

  protected linkEdition(game: Game, edition: Edition): void {
    const code = this.unknownCode();
    if (!code) return;
    this.barcodes.link(code, edition.id, this.upcImage() ?? undefined);
    this.hit.set({ code, serial: edition.id, game, edition });
    this.unknownCode.set(null);
    void this.toast(`Código ${code} vinculado a ${edition.id}.`);
  }

  protected unlink(): void {
    const h = this.hit();
    if (!h) return;
    this.barcodes.unlink(h.code);
    this.unknownCode.set(h.code);
    this.hit.set(null);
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
