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
      <div class="noimg">Sin carátula<br />{{ serial() }}</div>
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
    .noimg { color: var(--ion-color-medium); font-size: .72rem; text-align: center; padding: 8px; }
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
