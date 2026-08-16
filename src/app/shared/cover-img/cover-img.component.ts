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

  protected readonly urls = computed(() => {
    const primary = coverUrls(this.serial());
    const alts = this.fallbackSerials()
      .filter((s) => s !== this.serial())
      .map((s) => coverUrls(s)[0]);
    const override = this.overrideUrl();
    // primero la foto real vinculada (si hay), después el idioma principal de
    // cada edición, y por último el resto de la cadena del serial propio
    const chain = [...new Set([...(override ? [override] : []), primary[0], ...alts, ...primary.slice(1)])];

    // Ya sabemos de antes cuál funciona (o que ninguna): arrancar directo por
    // ahí en vez de repetir toda la cadena de 404 en cada render.
    const known = CoverMemory.get(this.serial());
    if (known === null) return [];
    if (known && chain.includes(known)) return [known, ...chain.filter((u) => u !== known)];
    return chain;
  });

  protected readonly failed = computed(() => this.index() >= this.urls().length);

  protected onLoad(): void {
    this.loaded.set(true);
    CoverMemory.set(this.serial(), this.urls()[this.index()]);
  }

  protected next(): void {
    const i = this.index() + 1;
    this.index.set(i);
    if (i >= this.urls().length) CoverMemory.set(this.serial(), null); // no tiene carátula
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
