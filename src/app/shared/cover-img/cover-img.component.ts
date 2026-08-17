import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { coverUrls } from '../../core/models';

/**
 * Carátula de GameTDB con cadena de fallback de idiomas y placeholder
 * shimmer mientras carga (#12: sin esto, en móvil quedaba un hueco oscuro
 * y parecía colgado).
 */
@Component({
  selector: 'app-cover-img',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!failed()) {
      <img [src]="urls()[index()]" (load)="onLoad()" (error)="next()"
           loading="lazy" decoding="async" [class.ready]="loaded()" [alt]="serial()" />
      @if (!loaded()) { <div class="shimmer"></div> }
    } @else {
      <!-- caja genérica: GameTDB no tiene arte para esta edición -->
      <div class="noimg" [title]="'Sin carátula disponible · ' + serial()">
        <svg viewBox="0 0 60 74" aria-hidden="true">
          <defs>
            <linearGradient id="ni-g" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stop-color="#2a3142" />
              <stop offset="1" stop-color="#1b2130" />
            </linearGradient>
          </defs>
          <rect x="3" y="2" width="54" height="70" rx="3" fill="url(#ni-g)" stroke="#39415a" />
          <rect x="3" y="2" width="7" height="70" rx="3" fill="#151a26" />
          <circle cx="34" cy="30" r="11" fill="none" stroke="#4a5570" stroke-width="2" />
          <path d="M30 30h8M34 26v8" stroke="#4a5570" stroke-width="2" stroke-linecap="round" />
          <rect x="20" y="49" width="29" height="3" rx="1.5" fill="#39415a" />
          <rect x="20" y="56" width="20" height="3" rx="1.5" fill="#2f374d" />
        </svg>
        <span class="ni-txt">Sin carátula</span>
        <span class="ni-ser">{{ serial() }}</span>
      </div>
    }
  `,
  styles: [`
    :host { position: relative; display: flex; align-items: center; justify-content: center;
            width: 100%; height: 100%; background: #11141b; overflow: hidden; }
    img { width: 100%; height: 100%; object-fit: contain; opacity: 0; transition: opacity .25s; }
    img.ready { opacity: 1; }
    .shimmer {
      position: absolute; inset: 0;
      background: linear-gradient(100deg, transparent 30%, rgba(120,150,220,.10) 50%, transparent 70%);
      background-size: 200% 100%;
      animation: shimmer 1.2s linear infinite;
    }
    @keyframes shimmer {
      from { background-position: 130% 0; }
      to { background-position: -70% 0; }
    }
    @media (prefers-reduced-motion: reduce) { .shimmer { animation: none; } }
    .noimg {
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      gap: 3px; width: 100%; height: 100%; padding: 8px; text-align: center;
      color: var(--ion-color-medium);
    }
    .noimg svg { width: 46%; max-width: 74px; height: auto; opacity: .85; }
    .ni-txt { font-size: .68rem; font-weight: 600; }
    .ni-ser { font-size: .58rem; opacity: .65; letter-spacing: .02em; }
  `],
})
export class CoverImgComponent {
  readonly serial = input.required<string>();
  /** Seriales alternativos (otras ediciones del grupo) a probar si el principal no tiene carátula. */
  readonly fallbackSerials = input<string[]>([]);
  /** Foto real de esta edición puntual (ej. vinculada por código de barras) — se prueba primero. */
  readonly overrideUrl = input<string | undefined>(undefined);

  protected readonly index = signal(0);
  protected readonly loaded = signal(false);

  /** Lo que el caché sabía de este serial ANTES de que este componente cargara.
   *  Se lee una sola vez por serial: si `urls` leyera el caché en vivo, guardar
   *  la URL que acaba de cargar reordenaría la lista, el índice actual pasaría
   *  a apuntar a otra imagen, esa cargaría y volvería a guardar… un bucle
   *  infinito (medido: 77.000 cambios de src en 8 s, se veía como parpadeo). */
  private memoSerial = '';
  private memoKnown: string | null | undefined;

  private known(): string | null | undefined {
    const s = this.serial();
    if (this.memoSerial !== s) {
      this.memoSerial = s;
      this.memoKnown = CoverMemory.get(s);
    }
    return this.memoKnown;
  }

  protected readonly urls = computed(() => {
    const primary = coverUrls(this.serial());
    const alts = this.fallbackSerials()
      .filter((s) => s !== this.serial())
      .map((s) => coverUrls(s)[0]);
    const override = this.overrideUrl();
    // primero la foto real vinculada (si hay), después el idioma principal de
    // cada edición, y por último el resto de la cadena del serial propio
    const chain = [...new Set([...(override ? [override] : []), primary[0], ...alts, ...primary.slice(1)])];

    const known = this.known();
    // "sin carátula" solo vale si no hay hermanas de las que heredar: con
    // fallbacks la cadena es otra y puede resolver aunque el serial propio no.
    if (known === null && !alts.length) return [];
    if (known && chain.includes(known)) return [known, ...chain.filter((u) => u !== known)];
    return chain;
  });

  protected readonly failed = computed(() => this.index() >= this.urls().length);

  protected onLoad(): void {
    this.loaded.set(true);
    // primera resolución gana: reescribir en cada carga es lo que realimentaba
    // el reordenamiento de la cadena
    if (this.memoKnown === undefined) {
      this.memoKnown = this.urls()[this.index()];
      CoverMemory.set(this.serial(), this.memoKnown ?? null);
    }
  }

  protected next(): void {
    const i = this.index() + 1;
    this.index.set(i);
    if (i >= this.urls().length && this.memoKnown === undefined && !this.fallbackSerials().length) {
      this.memoKnown = null; // este serial no tiene carátula en ningún idioma
      CoverMemory.set(this.serial(), null);
    }
  }
}

/**
 * Recuerda por serial qué URL de carátula funcionó, o null si ninguna.
 * GameTDB no tiene arte para bastantes ediciones asiáticas/japonesas y sin
 * esto cada una dispara hasta 5 requests 404 cada vez que se dibuja la grilla.
 */
class CoverMemory {
  private static readonly KEY = 'ps3_covers_v1';
  private static cache: Record<string, string | null> | null = null;

  static get(serial: string): string | null | undefined {
    return (this.cache ??= this.load())[serial];
  }

  static set(serial: string, url: string | null): void {
    const c = (this.cache ??= this.load());
    if (c[serial] === url) return;
    c[serial] = url;
    try {
      localStorage.setItem(this.KEY, JSON.stringify(c));
    } catch {
      // cuota llena: el caché es prescindible
    }
  }

  private static load(): Record<string, string | null> {
    try {
      const raw = JSON.parse(localStorage.getItem(this.KEY) ?? '{}');
      return typeof raw === 'object' && raw !== null ? raw : {};
    } catch {
      return {};
    }
  }
}
