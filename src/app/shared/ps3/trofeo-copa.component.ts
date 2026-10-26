import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Copa de trofeo de PSN en su metal: bronce, plata, oro o platino.
 * Colores planos y sin id: en la lista de trofeos hay decenas a la vez.
 */
@Component({
  selector: 'app-trofeo-copa',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[attr.data-tipo]': 'tipo()' },
  template: `
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path class="asa" d="M6.6 5.3H3.7c0 3.3 1.5 5.2 4.3 5.6M17.4 5.3h2.9c0 3.3-1.5 5.2-4.3 5.6" />
      <path class="metal" d="M6 3h12v3.7c0 4.3-2.6 7.4-6 7.8-3.4-.4-6-3.5-6-7.8z" />
      <path class="sombra" d="M12 3h6v3.7c0 4.3-2.6 7.4-6 7.8z" />
      <path class="metal" d="M10.7 14.3h2.6v3.2h-2.6z" />
      <path class="metal" d="M7.7 17.5h8.6c.6 0 1.1.5 1.1 1.1V21H6.6v-2.4c0-.6.5-1.1 1.1-1.1z" />
      <path class="sombra" d="M12 17.5h4.3c.6 0 1.1.5 1.1 1.1V21H12z" />
      <path class="brillo" d="M8.2 4.6c.1 3 1 5.2 2.6 6.6" />
    </svg>
  `,
  styles: [`
    :host {
      display: inline-block;
      width: 1.2em;
      height: 1.2em;
      vertical-align: -0.22em;
      flex: 0 0 auto;
      --metal: #d38b52;
      --sombra: #9a5527;
    }
    :host([data-tipo='plata']) { --metal: #e3e8ef; --sombra: #9aa3b1; }
    :host([data-tipo='oro']) { --metal: #f5c842; --sombra: #bf8a12; }
    :host([data-tipo='platino']) { --metal: #eef4ff; --sombra: #93a9d2; }
    svg { display: block; width: 100%; height: 100%; overflow: visible; filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.5)); }
    .metal { fill: var(--metal); }
    .sombra { fill: var(--sombra); }
    .asa { fill: none; stroke: var(--sombra); stroke-width: 1.5; stroke-linecap: round; }
    .brillo { fill: none; stroke: rgba(255, 255, 255, 0.7); stroke-width: 0.9; stroke-linecap: round; }
  `],
})
export class TrofeoCopaComponent {
  /** bronce, plata, oro o platino: la categoría tal como la guarda el checklist */
  readonly tipo = input<string>('bronce');
}
