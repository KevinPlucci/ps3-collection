import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type XmbIcono =
  | 'catalogo' | 'mios' | 'dashboard' | 'wishlist' | 'escanear' | 'ajustes'
  | 'info' | 'trofeos' | 'progreso' | 'usuario' | 'tema' | 'comunidad';

/**
 * Íconos de categoría al estilo del XMB: siluetas blancas con los detalles
 * calados. El tamaño lo pone quien los usa (ancho y alto del elemento).
 */
@Component({
  selector: 'app-xmb-icon',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      @switch (nombre()) {
        @case ('catalogo') {
          <!-- el mando -->
          <path class="cuerpo" d="M15.6 14h16.8c4.7 0 7.8 2.9 9.2 7.6l3 10.7c1.1 4.2-1.4 7.7-5 7.7-2.4 0-4-1.3-5.3-3.7l-1.9-3.4H15.6l-1.9 3.4c-1.3 2.4-2.9 3.7-5.3 3.7-3.6 0-6.1-3.5-5-7.7l3-10.7c1.4-4.7 4.5-7.6 9.2-7.6z" />
          <path class="calado-trazo" stroke-width="2.3" d="M11.3 23.2h5.4M14 20.5v5.4" />
          <circle class="calado" cx="34" cy="20.6" r="1.4" />
          <circle class="calado" cx="36.6" cy="23.2" r="1.4" />
          <circle class="calado" cx="34" cy="25.8" r="1.4" />
          <circle class="calado" cx="31.4" cy="23.2" r="1.4" />
          <circle class="calado" cx="19.4" cy="29.2" r="2.8" />
          <circle class="calado" cx="28.6" cy="29.2" r="2.8" />
          <circle class="calado" cx="24" cy="24.8" r="1.3" />
        }
        @case ('mios') {
          <!-- un disco Blu-ray -->
          <circle class="cuerpo" cx="24" cy="24" r="17.5" />
          <path class="reflejo" d="M24 24 36.4 11.6A17.5 17.5 0 0 1 41.5 24z" />
          <path class="reflejo" opacity=".55" d="M24 24 11.6 36.4A17.5 17.5 0 0 1 6.5 24z" />
          <circle class="calado" opacity=".45" cx="24" cy="24" r="6.6" />
          <circle class="calado" cx="24" cy="24" r="2.9" />
        }
        @case ('dashboard') {
          <rect class="cuerpo" x="8.5" y="26" width="7.6" height="13" rx="1.6" />
          <rect class="cuerpo" x="20.2" y="17" width="7.6" height="22" rx="1.6" />
          <rect class="cuerpo" x="31.9" y="9" width="7.6" height="30" rx="1.6" />
          <path class="trazo" stroke-width="2.4" d="M5.5 42.5h37" />
        }
        @case ('wishlist') {
          <!-- la bolsa de la tienda, con un corazón -->
          <path class="trazo" stroke-width="2.8" d="M18 17.5v-3.4a6 6 0 0 1 12 0v3.4" />
          <path class="cuerpo" d="M10.4 17.5h27.2l-2 21.3a3.2 3.2 0 0 1-3.2 2.9H15.6a3.2 3.2 0 0 1-3.2-2.9z" />
          <path class="calado" d="M24 36.4s-6.6-3.9-6.6-8.4a3.6 3.6 0 0 1 6.6-2 3.6 3.6 0 0 1 6.6 2c0 4.5-6.6 8.4-6.6 8.4z" />
        }
        @case ('escanear') {
          <path class="trazo" stroke-width="2.6" d="M7.5 15.5v-6a2 2 0 0 1 2-2h6M32.5 7.5h6a2 2 0 0 1 2 2v6M40.5 32.5v6a2 2 0 0 1-2 2h-6M15.5 40.5h-6a2 2 0 0 1-2-2v-6" />
          <rect class="cuerpo" x="14.1" y="14.5" width="2.6" height="19" />
          <rect class="cuerpo" x="18.2" y="14.5" width="1.3" height="19" />
          <rect class="cuerpo" x="21" y="14.5" width="3.2" height="19" />
          <rect class="cuerpo" x="25.7" y="14.5" width="1.3" height="19" />
          <rect class="cuerpo" x="28.5" y="14.5" width="2.6" height="19" />
          <rect class="cuerpo" x="32.6" y="14.5" width="1.3" height="19" />
        }
        @case ('ajustes') {
          <!-- la caja de herramientas de Ajustes -->
          <path class="trazo" stroke-width="2.6" d="M18.5 15.5v-3.3a1.9 1.9 0 0 1 1.9-1.9h7.2a1.9 1.9 0 0 1 1.9 1.9v3.3" />
          <rect class="cuerpo" x="5.5" y="15.5" width="37" height="24" rx="3.2" />
          <path class="calado-trazo" stroke-width="1.6" stroke-linecap="butt" d="M6.3 24.5h35.4" />
          <rect class="calado" x="20.6" y="21.6" width="6.8" height="6" rx="1.3" />
        }
        @case ('info') {
          <circle class="cuerpo" cx="24" cy="24" r="17.5" />
          <circle class="calado" cx="24" cy="15.4" r="2.7" />
          <rect class="calado" x="21.5" y="20.6" width="5" height="14.6" rx="2.2" />
        }
        @case ('trofeos') {
          <path class="trazo" stroke-width="2.6" d="M13.5 12.5H8c0 6.2 3 9.7 8 10.4M34.5 12.5H40c0 6.2-3 9.7-8 10.4" />
          <path class="cuerpo" d="M13 9h22v6.6c0 7.7-4.6 13-11 13.7-6.4-.7-11-6-11-13.7z" />
          <rect class="cuerpo" x="21.6" y="28.8" width="4.8" height="5.4" />
          <path class="cuerpo" d="M16 34.2h16a2.2 2.2 0 0 1 2.2 2.2V40H13.8v-3.6a2.2 2.2 0 0 1 2.2-2.2z" />
          <path class="calado" d="m24 12.6 1.8 3.7 4 .6-2.9 2.8.7 4-3.6-1.9-3.6 1.9.7-4-2.9-2.8 4-.6z" />
        }
        @case ('usuario') {
          <circle class="cuerpo" cx="24" cy="16" r="8" />
          <path class="cuerpo" d="M8.5 41c0-8.6 6.9-14.5 15.5-14.5S39.5 32.4 39.5 41z" />
        }
        @case ('tema') {
          <!-- una pantalla con la onda del XMB -->
          <rect class="cuerpo" x="5" y="8.5" width="38" height="26" rx="3" />
          <path class="calado-trazo" stroke-width="2.2" d="M9.5 26.5c5-6 9.5-6.5 14.5-2.5s10 3.5 14.5-4" />
          <path class="trazo" stroke-width="2.6" d="M17 40.5h14M24 34.5v6" />
        }
        @case ('comunidad') {
          <!-- dos globos de charla -->
          <path class="cuerpo" opacity=".55" d="M22 7.5h17a4 4 0 0 1 4 4v11a4 4 0 0 1-4 4h-1.5V32l-6-5.500H22a4 4 0 0 1-4-4v-11a4 4 0 0 1 4-4z" />
          <path class="cuerpo" d="M9 16.500h18a4 4 0 0 1 4 4V31a4 4 0 0 1-4 4H16.500l-6.500 6v-6H9a4 4 0 0 1-4-4V20.500a4 4 0 0 1 4-4z" />
          <path class="calado-trazo" stroke-width="2.2" d="M10.500 23h15M10.500 28.500h9.500" />
        }
        @case ('progreso') {
          <circle class="trazo" opacity=".3" stroke-width="5" cx="24" cy="24" r="15" />
          <path class="trazo" stroke-width="5" d="M24 9a15 15 0 1 1-14.1 20.1" />
          <path class="trazo" stroke-width="3" d="m17.6 24.4 4.4 4.4 8.4-8.8" />
        }
      }
    </svg>
  `,
  styles: [`
    :host { display: inline-block; width: 2.4rem; height: 2.4rem; color: var(--texto-fuerte); flex: 0 0 auto; }
    svg { display: block; width: 100%; height: 100%; overflow: visible; }
    .cuerpo { fill: currentColor; }
    .trazo { fill: none; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; }
    .calado { fill: rgba(0, 0, 0, 0.42); }
    .calado-trazo { fill: none; stroke: rgba(0, 0, 0, 0.42); stroke-linecap: round; }
    .reflejo { fill: rgba(120, 165, 255, 0.45); }
  `],
})
export class XmbIconComponent {
  readonly nombre = input.required<XmbIcono>();
}
