import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type PsBoton = 'cruz' | 'circulo' | 'triangulo' | 'cuadrado';

/**
 * Un botón del mando (✕ ○ △ □) dibujado como en las ayudas de la PS3:
 * ✕ confirma, ○ vuelve. Hereda el tamaño de la fuente de alrededor.
 */
@Component({
  selector: 'app-ps-btn',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[attr.data-tipo]': 'tipo()' },
  template: `
    <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <circle class="cuerpo" cx="10" cy="10" r="9.1" />
      <path class="brillo" d="M3.6 7.4a7 7 0 0 1 12.8 0" />
      @switch (tipo()) {
        @case ('cruz') { <path class="simbolo" d="m6.7 6.7 6.6 6.6m0-6.6-6.6 6.6" /> }
        @case ('circulo') { <circle class="simbolo" cx="10" cy="10" r="4.2" /> }
        @case ('triangulo') { <path class="simbolo" d="M10 5.5l4.4 7.6H5.6z" /> }
        @case ('cuadrado') { <rect class="simbolo" x="6.3" y="6.3" width="7.4" height="7.4" rx=".4" /> }
      }
    </svg>
  `,
  styles: [`
    :host {
      display: inline-block;
      width: 1.35em;
      height: 1.35em;
      vertical-align: -0.3em;
      flex: 0 0 auto;
      --simbolo: var(--ps-cruz, #8ab8ff);
    }
    :host([data-tipo='circulo']) { --simbolo: var(--ps-circulo, #ff6f6f); }
    :host([data-tipo='triangulo']) { --simbolo: var(--ps-triangulo, #43e0aa); }
    :host([data-tipo='cuadrado']) { --simbolo: var(--ps-cuadrado, #ff8fd6); }
    svg { display: block; width: 100%; height: 100%; }
    .cuerpo { fill: #121419; stroke: rgba(255, 255, 255, 0.3); stroke-width: 0.8; }
    .brillo { fill: none; stroke: rgba(255, 255, 255, 0.18); stroke-width: 0.9; stroke-linecap: round; }
    .simbolo { fill: none; stroke: var(--simbolo); stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
  `],
})
export class PsBtnComponent {
  readonly tipo = input<PsBoton>('cruz');
}
