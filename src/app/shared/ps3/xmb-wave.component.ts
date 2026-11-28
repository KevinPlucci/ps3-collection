import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, NgZone, afterNextRender, effect, inject, untracked,
  viewChild,
} from '@angular/core';
import { ThemeService } from '../../core/theme.service';
import { FondoXmb, tonosFondo, tonosFondoClaro } from '../../core/xmb-palette';

/** Una cinta de la onda: un haz de líneas finas que se tuerce sobre sí mismo. */
interface Cinta {
  lineas: number;
  /** altura del eje, en fracción del alto de la pantalla */
  eje: number;
  /** ondulaciones a lo ancho de la pantalla: forma, contra-onda y torsión */
  forma: number;
  contra: number;
  torsion: number;
  /** velocidad (rad/s) de cada ondulación */
  vForma: number;
  vContra: number;
  vTorsion: number;
  fase: number;
  /** separación máxima entre la primera y la última línea, en px */
  abre: number;
  alfa: number;
}

const CINTAS: readonly Cinta[] = [
  { lineas: 16, eje: 0.6, forma: 0.8, contra: 1.7, torsion: 0.95, vForma: 0.13, vContra: -0.09, vTorsion: 0.11, fase: 0, abre: 80, alfa: 0.2 },
  { lineas: 11, eje: 0.63, forma: 0.55, contra: 1.3, torsion: 1.35, vForma: -0.1, vContra: 0.12, vTorsion: -0.08, fase: 2.4, abre: 54, alfa: 0.15 },
];

/** Partículas de luz que flotan junto a la onda. */
interface Chispa {
  x: number;
  y: number;
  v: number;
  r: number;
  fase: number;
}

const TAU = Math.PI * 2;

function yLinea(c: Cinta, k: number, u: number, t: number, h: number, amp: number, abre: number): number {
  return h * c.eje
    + Math.sin(k * c.forma * TAU + t * c.vForma + c.fase) * amp
    + Math.sin(k * c.contra * TAU + t * c.vContra + c.fase * 1.7) * amp * 0.38
    + u * abre * Math.sin(k * c.torsion * TAU + t * c.vTorsion + c.fase * 0.6);
}

/** Con qué se dibuja la onda: luz que se suma (oscuro) o tinta del mes (claro). */
interface Tinta {
  rgb: string;
  mezcla: GlobalCompositeOperation;
}
const LUZ: Tinta = { rgb: '255,255,255', mezcla: 'lighter' };

function pintar(
  ctx: CanvasRenderingContext2D, w: number, h: number, t: number, chispas: readonly Chispa[], tinta: Tinta,
): void {
  ctx.clearRect(0, 0, w, h);
  ctx.globalCompositeOperation = tinta.mezcla;
  const amp = Math.min(h * 0.07, 64);
  const escala = 0.55 + 0.45 * Math.min(1, w / 1280);
  const paso = Math.max(8, w / 140);
  const trazar = (c: Cinta, u: number, abre: number, desde: number, hasta: number) => {
    const dir = hasta > desde ? paso : -paso;
    for (let x = desde; dir > 0 ? x <= hasta : x >= hasta; x += dir) {
      ctx.lineTo(x, yLinea(c, x / w, u, t, h, amp, abre));
    }
  };

  for (const c of CINTAS) {
    const abre = c.abre * escala;
    // el velo: la superficie de la cinta, entre su primera y su última línea
    ctx.beginPath();
    trazar(c, -0.5, abre, -paso, w + paso);
    trazar(c, 0.5, abre, w + paso, -paso);
    ctx.closePath();
    ctx.fillStyle = `rgba(${tinta.rgb},${(c.alfa * 0.22).toFixed(3)})`;
    ctx.fill();

    ctx.lineWidth = 1;
    for (let i = 0; i < c.lineas; i++) {
      const u = i / (c.lineas - 1) - 0.5;
      ctx.beginPath();
      trazar(c, u, abre, -paso, w + paso);
      // las líneas del centro brillan más que las del borde
      ctx.strokeStyle = `rgba(${tinta.rgb},${(c.alfa * (0.3 + 0.7 * (1 - Math.abs(u) * 2))).toFixed(3)})`;
      ctx.stroke();
    }
  }

  for (const s of chispas) {
    const x = (((s.x + t * s.v) % 1.1) - 0.05) * w;
    const y = yLinea(CINTAS[0], x / w, 0, t, h, amp, 0) + s.y * 90 * escala;
    ctx.fillStyle = `rgba(${tinta.rgb},${(0.2 + 0.4 * (0.5 + 0.5 * Math.sin(t * 1.3 + s.fase))).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(x, y, s.r, 0, TAU);
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
}

/**
 * Fondo del XMB de la PS3: degradé del color del mes (más oscuro de noche)
 * con la onda de líneas de luz que se tuerce despacio.
 *
 * Corre fuera de la zona de Angular (cada cuadro no dispara detección de
 * cambios), a unos 30 cuadros por segundo; el navegador la pausa solo con la
 * pestaña oculta. Con «reducir movimiento» o la onda apagada en Ajustes
 * queda quieta.
 *
 * El lienzo va en su propia capa de composición: sin eso, cada cuadro de la
 * onda obligaba a repintar todo lo que tiene encima (medido: ~100 elementos
 * y todas las carátulas por cuadro, más de la mitad del hilo principal).
 */
@Component({
  selector: 'app-xmb-wave',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
  template: `<canvas #lienzo></canvas>`,
  styles: [`
    :host {
      position: fixed;
      inset: 0;
      z-index: 0;
      pointer-events: none;
      overflow: hidden;
      background:
        linear-gradient(180deg, transparent 48%, var(--fondo-pie) 100%),
        radial-gradient(125% 75% at 50% 14%, var(--xmb-claro) 0%, var(--xmb-medio) 50%, var(--xmb-oscuro) 100%);
    }
    canvas { display: block; width: 100%; height: 100%; will-change: transform; }
  `],
})
export class XmbWaveComponent {
  private readonly lienzo = viewChild.required<ElementRef<HTMLCanvasElement>>('lienzo');
  private readonly theme = inject(ThemeService);
  /** prende o apaga el movimiento; existe recién cuando el lienzo está listo */
  private moverOnda?: (si: boolean) => void;
  /** vuelve a pintar el cuadro actual (al cambiar de modo con la onda quieta) */
  private repintar?: () => void;
  private claro = false;
  /** la tinta de la onda: en modo claro, el tono oscuro del mes en vez de luz */
  private tinta: Tinta = LUZ;

  constructor() {
    // el color: al elegir otro fondo en Ajustes y cada minuto, por la luz del día
    effect(() => {
      this.claro = this.theme.claro();
      this.aplicarColores(this.theme.fondo());
      this.repintar?.();
    });
    effect(() => {
      const animada = this.theme.animada();
      untracked(() => this.moverOnda?.(animada));
    });
    const reloj = setInterval(() => this.aplicarColores(untracked(this.theme.fondo)), 60_000);
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => clearInterval(reloj));
    const zona = inject(NgZone);
    afterNextRender(() => zona.runOutsideAngular(() => this.animar(destroyRef, zona)));
  }

  private aplicarColores(fondo: FondoXmb): void {
    const tonos = this.claro ? tonosFondoClaro(fondo, new Date()) : tonosFondo(fondo, new Date());
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(tonos.oscuro.slice(i, i + 2), 16) * 0.55);
    this.tinta = this.claro ? { rgb: `${r | 0},${g | 0},${b | 0}`, mezcla: 'source-over' } : LUZ;
    // en la raíz y no solo en el fondo: las tarjetas (wishlist) también se tiñen con el mes
    const s = document.documentElement.style;
    s.setProperty('--xmb-claro', tonos.claro);
    s.setProperty('--xmb-medio', tonos.medio);
    s.setProperty('--xmb-oscuro', tonos.oscuro);
    // la barra del navegador del celular, del mismo color que la parte de arriba
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', tonos.medio);
  }

  private animar(destroyRef: DestroyRef, zona: NgZone): void {
    const canvas = this.lienzo().nativeElement;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const reducido = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const chispas: Chispa[] = Array.from({ length: 34 }, () => ({
      x: Math.random() * 1.1,
      y: Math.random() * 2 - 1,
      v: 0.004 + Math.random() * 0.008,
      r: 0.7 + Math.random() * 1.1,
      fase: Math.random() * TAU,
    }));

    let w = 0;
    let h = 0;
    const medir = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    // la onda quieta se queda en el último momento que se dibujó
    let t = 8;
    const fotoFija = () => pintar(ctx, w, h, t, chispas, this.tinta);
    this.repintar = fotoFija;

    let corriendo = false;
    let raf = 0;
    let espera: ReturnType<typeof setTimeout> | undefined;
    let base = 0;
    // una onda lenta no necesita más de ~30 cuadros por segundo; el próximo
    // cuadro se pide recién cuando toca dibujar, no en cada refresco de pantalla
    const cuadro = (ahora: number) => {
      if (!corriendo) return;
      t = (ahora - base) / 1000;
      pintar(ctx, w, h, t, chispas, this.tinta);
      espera = setTimeout(() => {
        if (corriendo) raf = requestAnimationFrame(cuadro);
      }, Math.max(0, 33 - (performance.now() - ahora)));
    };
    const parar = () => {
      corriendo = false;
      clearTimeout(espera);
      cancelAnimationFrame(raf);
    };
    // fuera de la zona también al reanudar desde Ajustes: si no, cada cuadro
    // volvería a disparar la detección de cambios de toda la app
    this.moverOnda = (si) => zona.runOutsideAngular(() => {
      if (si && !reducido) {
        if (corriendo) return;
        corriendo = true;
        base = performance.now() - t * 1000; // sigue desde donde quedó
        raf = requestAnimationFrame(cuadro);
      } else {
        parar();
        fotoFija();
      }
    });
    const alRedimensionar = () => {
      medir();
      if (!corriendo) fotoFija();
    };

    medir();
    this.moverOnda(untracked(this.theme.animada));
    window.addEventListener('resize', alRedimensionar);
    destroyRef.onDestroy(() => {
      parar();
      this.moverOnda = undefined;
      window.removeEventListener('resize', alRedimensionar);
    });
  }
}
