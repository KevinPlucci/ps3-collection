import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { coverUrls } from '../../core/models';

/**
 * Carátula de GameTDB con cadena de fallback de idiomas.
 * Prueba cada URL posible para el serial; si ninguna existe muestra un placeholder.
 */
@Component({
  selector: 'app-cover-img',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!failed()) {
      <img [src]="urls()[index()]" (error)="next()" loading="lazy" [alt]="serial()" />
    } @else {
      <div class="noimg">Sin carátula<br />{{ serial() }}</div>
    }
  `,
  styles: [`
    :host { display: flex; align-items: center; justify-content: center;
            width: 100%; height: 100%; background: #11141b; overflow: hidden; }
    img { width: 100%; height: 100%; object-fit: contain; }
    .noimg { color: var(--ion-color-medium); font-size: .72rem; text-align: center; padding: 8px; }
  `],
})
export class CoverImgComponent {
  readonly serial = input.required<string>();
  /** Seriales alternativos (otras ediciones del grupo) a probar si el principal no tiene carátula. */
  readonly fallbackSerials = input<string[]>([]);

  protected readonly index = signal(0);

  protected readonly urls = computed(() => {
    const primary = coverUrls(this.serial());
    const alts = this.fallbackSerials()
      .filter((s) => s !== this.serial())
      .map((s) => coverUrls(s)[0]);
    // primero el idioma principal de cada edición, después el resto de la cadena del serial propio
    return [...new Set([primary[0], ...alts, ...primary.slice(1)])];
  });

  protected readonly failed = computed(() => this.index() >= this.urls().length);

  protected next(): void {
    this.index.update((i) => i + 1);
  }
}
