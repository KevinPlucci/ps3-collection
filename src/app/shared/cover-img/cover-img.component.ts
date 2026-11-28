import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, input, signal,
  untracked,
} from '@angular/core';
import { Edition, coverUrls } from '../../core/models';
import { TPipe } from '../../core/i18n';

/**
 * Carátula de GameTDB con cadena de fallback de idiomas y una silueta de
 * caja con brillo mientras carga (#12: sin esto, en móvil quedaba un hueco
 * oscuro y parecía colgado).
 */
@Component({
  selector: 'app-cover-img',
  standalone: true,
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Sin loading="lazy" a propósito: la URL se asigna recién cuando la carátula
  // está a la vista y le toca turno. Con lazy, una tarjeta que se ocultaba
  // (otra pestaña de Ionic queda en display:none) nunca disparaba load ni
  // error, retenía su turno para siempre y trababa la cola: Míos quedaba con
  // las cajas vacías detrás del catálogo.
  template: `
    @if (!failed()) {
      @if (src(); as u) {
        <img [src]="u" (load)="onLoad()" (error)="next()"
             decoding="async" [class.ready]="loaded()" [alt]="serial()" />
      }
      @if (!loaded()) {
        <!-- cargando: silueta de caja con brillo; el shimmer solo, sobre el
             fondo oscuro, no se veía y la tarjeta parecía una caja negra rota -->
        <!-- el brillo corre solo si la carátula está cerca de la pantalla: con
             100 cajas esperando turno, animarlas todas repintaba la grilla
             entera en cada cuadro -->
        <div class="loading" [class.animado]="visible()" aria-hidden="true">
          <svg viewBox="0 0 60 74">
            <rect x="3" y="2" width="54" height="70" rx="3" fill="#1a1c21" stroke="#2e3139" />
            <rect x="3" y="2" width="7" height="70" rx="3" fill="#131418" />
            <rect x="18" y="49" width="29" height="3" rx="1.5" fill="#2e3139" />
            <rect x="18" y="56" width="20" height="3" rx="1.5" fill="#25282e" />
          </svg>
        </div>
      }
    } @else {
      <!-- caja genérica: GameTDB no tiene arte para esta edición -->
      <div class="noimg" [title]="'Sin carátula disponible · ' + serial()">
        <!-- colores planos y sin id: un degradé con id se repetía en cada caja
             y, si la primera quedaba oculta, las demás se pintaban vacías -->
        <svg viewBox="0 0 60 74" aria-hidden="true">
          <rect x="3" y="2" width="54" height="70" rx="3" fill="#202329" stroke="#3a3e47" />
          <rect x="3" y="2" width="54" height="22" rx="3" fill="#ffffff" fill-opacity=".04" />
          <rect x="3" y="2" width="7" height="70" rx="3" fill="#15171b" />
          <circle cx="34" cy="30" r="11" fill="none" stroke="#4b505b" stroke-width="2" />
          <path d="M30 30h8M34 26v8" stroke="#4b505b" stroke-width="2" stroke-linecap="round" />
          <rect x="20" y="49" width="29" height="3" rx="1.5" fill="#3a3e47" />
          <rect x="20" y="56" width="20" height="3" rx="1.5" fill="#30343c" />
        </svg>
        <span class="ni-txt">{{ 'Sin carátula' | t }}</span>
        <span class="ni-ser">{{ serial() }}</span>
      </div>
    }
  `,
  styles: [`
    :host { position: relative; display: flex; align-items: center; justify-content: center;
            width: 100%; height: 100%; background: #0c0d10; overflow: hidden; }
    img { width: 100%; height: 100%; object-fit: contain; opacity: 0; transition: opacity .25s; }
    img.ready { opacity: 1; }
    .loading {
      position: absolute; inset: 0; overflow: hidden;
      display: flex; align-items: center; justify-content: center;
    }
    /* se desplaza con transform (lo mueve la GPU sin repintar), no con background-position */
    .loading::after {
      content: ""; position: absolute; inset: 0;
      background: linear-gradient(100deg, transparent 25%, rgba(255,255,255,.1) 50%, transparent 75%);
      transform: translateX(-100%);
    }
    .loading.animado::after { animation: shimmer 1.1s linear infinite; }
    .loading svg { width: 44%; max-width: 70px; height: auto; opacity: .9; }
    @keyframes shimmer {
      from { transform: translateX(-100%); }
      to { transform: translateX(100%); }
    }
    @media (prefers-reduced-motion: reduce) { .loading.animado::after { animation: none; } }
    .noimg {
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      gap: 3px; width: 100%; height: 100%; padding: 8px; text-align: center;
      color: var(--ps3-texto-suave, #aeb6c4);
    }
    .noimg svg { width: 46%; max-width: 74px; height: auto; opacity: .85; }
    .ni-txt { font-size: .68rem; font-weight: 600; }
    .ni-ser { font-size: .58rem; opacity: .65; letter-spacing: .02em; }
  `],
})
export class CoverImgComponent {
  /** Edición a ilustrar: trae el serial y, si el build lo resolvió, el idioma. */
  readonly edition = input.required<Edition>();
  /** Otras ediciones del grupo, para heredar su carátula si esta no tiene. */
  readonly fallbacks = input<Edition[]>([]);
  /** Foto real de esta edición puntual (ej. vinculada por código de barras) — se prueba primero. */
  readonly overrideUrl = input<string | undefined>(undefined);

  protected readonly index = signal(0);
  protected readonly loaded = signal(false);
  /** URL que se está cargando; vacía hasta que la cola da turno. */
  protected readonly src = signal<string | null>(null);
  /** El host está en pantalla (o cerca): solo así se pide turno. */
  protected readonly visible = signal(false);
  private turno: CoverTicket | null = null;

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    let io: IntersectionObserver | null = null;
    let destruido = false;
    const observar = (root: Element | null) => {
      if (destruido) return;
      // si llegan varias entradas juntas (apareció y se ocultó), vale la última
      io = new IntersectionObserver((es) => this.visible.set(es[es.length - 1].isIntersecting),
        { root, rootMargin: '600px 0px' });
      io.observe(host);
    };
    if (typeof IntersectionObserver === 'undefined') {
      this.visible.set(true); // sin IntersectionObserver: comportamiento de siempre
    } else {
      // Dentro de ion-content lo que recorta es su contenedor con scroll (en su
      // shadow DOM), y contra la ventana el margen no aplica: la carátula se
      // pedía recién al asomar y al bajar se veían filas de cajas vacías.
      // Observando ese contenedor, se piden 600 px antes de que aparezcan.
      const content = host.closest('ion-content') as (HTMLElement & { getScrollElement?: () => Promise<HTMLElement> }) | null;
      if (content?.getScrollElement) content.getScrollElement().then(observar, () => observar(null));
      else observar(null);
    }

    // pedir turno cuando hay URL nueva (alta o reintento) y la carátula se ve;
    // si deja de verse antes de que le toque, sale de la fila
    effect((onCleanup) => {
      const u = this.urls()[this.index()];
      const visible = this.visible();
      if (!u) { this.src.set(null); return; }
      if (!visible || untracked(this.src) === u) return;
      this.liberar(); // un turno de otra URL (cambió la edición) ya no sirve
      const turno = CoverQueue.pedir(() => this.src.set(u));
      this.turno = turno;
      onCleanup(() => { if (turno.esperando) turno.liberar(); });
    });
    inject(DestroyRef).onDestroy(() => {
      destruido = true;
      (io as IntersectionObserver | null)?.disconnect();
      this.liberar();
    });
  }

  private liberar(): void {
    this.turno?.liberar();
    this.turno = null;
  }

  /** Lo que el caché sabía de este serial ANTES de que este componente cargara.
   *  Se lee una sola vez por serial: si `urls` leyera el caché en vivo, guardar
   *  la URL que acaba de cargar reordenaría la lista, el índice actual pasaría
   *  a apuntar a otra imagen, esa cargaría y volvería a guardar… un bucle
   *  infinito (medido: 77.000 cambios de src en 8 s, se veía como parpadeo). */
  private memoSerial = '';
  private memoKnown: string | undefined;

  protected serial(): string {
    return this.edition().id;
  }

  private known(): string | undefined {
    const s = this.serial();
    if (this.memoSerial !== s) {
      this.memoSerial = s;
      this.memoKnown = CoverMemory.get(s);
    }
    return this.memoKnown;
  }

  protected readonly urls = computed(() => {
    const ed = this.edition();
    const primary = coverUrls(ed.id, ed.c);
    const alts = this.fallbacks()
      .filter((e) => e.id !== ed.id)
      .map((e) => coverUrls(e.id, e.c)[0])
      .filter((u): u is string => !!u);
    const override = this.overrideUrl();
    // primero la foto real vinculada (si hay), después el idioma principal de
    // cada edición, y por último el resto de la cadena del serial propio.
    // primary puede venir vacío: el build ya sabe que esta edición no tiene arte.
    const chain = [...new Set([
      ...(override ? [override] : []),
      ...primary.slice(0, 1),
      ...alts,
      ...primary.slice(1),
    ])];

    const known = this.known();
    if (known && chain.includes(known)) return [known, ...chain.filter((u) => u !== known)];
    return chain;
  });

  protected readonly failed = computed(() => this.index() >= this.urls().length);

  protected onLoad(): void {
    this.loaded.set(true);
    this.liberar();
    // primera resolución gana: reescribir en cada carga es lo que realimentaba
    // el reordenamiento de la cadena
    if (this.memoKnown === undefined) {
      const u = this.urls()[this.index()];
      if (u) { this.memoKnown = u; CoverMemory.set(this.serial(), u); }
    }
  }

  protected next(): void {
    this.liberar();
    this.index.update((i) => i + 1);
    // A propósito NO se guarda "no tiene carátula": el evento error de un <img>
    // no distingue un 404 real de un servidor caído o una conexión mala, y
    // persistir eso dejaría el juego sin imagen para siempre aunque sí exista.
    // Qué ediciones no tienen arte lo decide el build (campo "c"), que lo
    // verifica con reintentos.
  }
}

/**
 * Recuerda por serial qué URL de carátula funcionó, o null si ninguna.
 * GameTDB no tiene arte para bastantes ediciones asiáticas/japonesas y sin
 * esto cada una dispara hasta 5 requests 404 cada vez que se dibuja la grilla.
 */
class CoverMemory {
  // v3: la v1 guardaba "sin carátula" ante fallos de red (dejaba juegos sin
  // imagen para siempre) y la v2 tiene URLs directas a art.gametdb.com, que
  // ahora se piden por nuestro proxy /cover/. Cambiar la clave descarta ambas.
  private static readonly KEY = 'ps3_covers_v3';
  private static cache: Record<string, string> | null = null;

  static get(serial: string): string | undefined {
    return (this.cache ??= this.load())[serial];
  }

  static set(serial: string, url: string): void {
    const c = (this.cache ??= this.load());
    if (c[serial] === url) return;
    c[serial] = url;
    try {
      localStorage.setItem(this.KEY, JSON.stringify(c));
    } catch {
      // cuota llena: el caché es prescindible
    }
  }

  private static load(): Record<string, string> {
    try {
      localStorage.removeItem('ps3_covers_v1'); // envenenado por fallos de red
      localStorage.removeItem('ps3_covers_v2'); // apuntaba directo a gametdb
      const raw = JSON.parse(localStorage.getItem(this.KEY) ?? '{}');
      return typeof raw === 'object' && raw !== null ? raw : {};
    } catch {
      return {};
    }
  }
}

/** Un lugar en la cola de carátulas: esperando, con turno, o terminado. */
export class CoverTicket {
  private estado: 'esperando' | 'activo' | 'listo' = 'esperando';
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly darTurno: () => void,
    private readonly alTerminar: (t: CoverTicket, eraActivo: boolean) => void,
  ) {}

  get esperando(): boolean {
    return this.estado === 'esperando';
  }

  /** @internal lo llama la cola cuando hay lugar */
  activar(timeoutMs: number): void {
    this.estado = 'activo';
    // red de seguridad: si la imagen nunca dispara load ni error, el turno
    // se devuelve igual y la cola sigue (antes eso la trababa para siempre)
    this.timer = setTimeout(() => this.liberar(), timeoutMs);
    this.darTurno();
  }

  /** Devuelve el turno (o deja la fila). Llamarlo de más no hace nada. */
  liberar(): void {
    if (this.estado === 'listo') return;
    const eraActivo = this.estado === 'activo';
    this.estado = 'listo';
    if (this.timer) clearTimeout(this.timer);
    this.alTerminar(this, eraActivo);
  }
}

/**
 * Limita cuántas carátulas se piden a la vez.
 *
 * GameTDB es un servidor comunitario chico: medido, de 90 pedidos simultáneos
 * (lo que hacía el catálogo al abrirse, con ~120 tarjetas) solo respondía 32 y
 * el resto daba timeout. Hoy las imágenes salen de nuestro proxy en
 * Cloudflare, pero un caché frío igual termina en GameTDB, así que se sigue
 * pidiendo de a pocos. Solo entran a la fila las carátulas visibles.
 */
export class CoverQueue {
  static readonly MAX = 6;
  static readonly TIMEOUT_MS = 12_000;
  private static activos = 0;
  private static readonly fila: CoverTicket[] = [];

  /** Pide turno; `darTurno` se ejecuta cuando hay lugar (puede ser ya). */
  static pedir(darTurno: () => void): CoverTicket {
    const t = new CoverTicket(darTurno, (ticket, eraActivo) => {
      if (eraActivo) this.activos--;
      else {
        const i = this.fila.indexOf(ticket);
        if (i >= 0) this.fila.splice(i, 1);
      }
      this.avanzar();
    });
    this.fila.push(t);
    this.avanzar();
    return t;
  }

  /** Para tests: cuántos turnos hay en uso y cuántos esperan. */
  static estado(): { activos: number; esperando: number } {
    return { activos: this.activos, esperando: this.fila.length };
  }

  private static avanzar(): void {
    while (this.activos < this.MAX && this.fila.length) {
      this.activos++;
      this.fila.shift()!.activar(this.TIMEOUT_MS);
    }
  }
}
