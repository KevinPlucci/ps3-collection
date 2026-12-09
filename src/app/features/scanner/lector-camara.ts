import { signal } from '@angular/core';
import { errorCodigo, normalizarCodigo } from '../../core/validacion';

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
/** cada cuánto se analiza un cuadro del video */
const INTERVALO_MS = 350;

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

/**
 * La cámara del escáner: la prende, analiza cuadros y avisa cada código de caja
 * válido (largo y dígito verificador). Después de cada lectura queda en pausa
 * hasta `seguir()`, así el resultado no se pisa con la caja que sigue enfocada.
 * No sabe nada de juegos ni de la colección: eso es de la página.
 */
export class LectorCamara {
  /** con el lector de ZXing alcanza con que el navegador deje usar la cámara */
  readonly disponible = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
  readonly activa = signal(false);
  readonly error = signal<string | null>(null);

  private stream: MediaStream | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private detector: Detector | null = null;
  private video: HTMLVideoElement | null = null;
  /** un cuadro todavía en análisis: ZXing puede tardar más que el intervalo */
  private detectando = false;

  constructor(private readonly alLeer: (codigo: string) => void) {}

  async iniciar(video: HTMLVideoElement | undefined): Promise<void> {
    this.error.set(null);
    if (!this.disponible) {
      this.error.set('Este navegador no permite usar la cámara. Usá la entrada manual.');
      return;
    }
    try {
      this.detector ??= await crearDetector();
    } catch {
      this.error.set('No se pudo cargar el lector de códigos (¿sin conexión?). Usá la entrada manual.');
      return;
    }
    try {
      this.stream = await pedirCamara();
      if (!video) return;
      this.video = video;
      video.srcObject = this.stream;
      await video.play();
      this.activa.set(true);
      this.seguir();
    } catch (e) {
      // que no quede la cámara prendida si falló después de abrirla
      this.apagarStream();
      this.error.set(mensajeErrorCamara(e));
    }
  }

  detener(): void {
    this.pausar();
    this.apagarStream();
    this.activa.set(false);
  }

  /** Deja de analizar cuadros (la cámara sigue prendida). */
  pausar(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Vuelve a analizar cuadros, si la cámara está prendida y en pausa. */
  seguir(): void {
    if (this.activa() && !this.timer) this.timer = setInterval(() => void this.analizar(), INTERVALO_MS);
  }

  private apagarStream(): void {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
  }

  private async analizar(): Promise<void> {
    const video = this.video;
    if (!video || !this.detector || video.readyState < 2 || this.detectando) return;
    this.detectando = true;
    try {
      const found = await this.detector.detect(video);
      const codigo = found.map((f) => normalizarCodigo(f.rawValue)).find((c) => !errorCodigo(c));
      // en pausa (ya se leyó uno) se descarta lo que estuviera en análisis
      if (codigo && this.timer) {
        this.pausar();
        this.alLeer(codigo);
      }
    } catch {
      // cuadro no decodificable: se ignora
    } finally {
      this.detectando = false;
    }
  }
}
