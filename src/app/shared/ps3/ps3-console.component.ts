import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';

export type LedConsola = 'verde' | 'rojo';

let instancias = 0;

const escapar = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * La PS3 original («fat»): tapa curva de piano black con brillo en la cresta,
 * ranura del Blu-ray, LED, base cromada y su reflejo en el piso.
 *
 * Los id de degradés y máscaras llevan un prefijo por instancia: si dos
 * consolas compartieran id (Dashboard y Míos viven juntas en el DOM), la
 * oculta con display:none dejaría a la otra sin pintar.
 *
 * Todo cabe dentro del viewBox y el SVG recorta lo que sobra: con
 * overflow visible, Chrome filtraba una fila de píxeles del reflejo en el
 * borde inferior de su máscara (una raya bajo la consola).
 */
function consolaSvg(p: string, led: LedConsola, escena: boolean, etiqueta: string | null): string {
  const [nucleo, luz] = led === 'verde' ? ['#eaffec', '#3dff6a'] : ['#ffe6e3', '#ff3b30'];
  const accesible = etiqueta ? `role="img" aria-label="${escapar(etiqueta)}"` : 'aria-hidden="true"';
  return `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="34 120 592 250" ${accesible} focusable="false"
     style="display:block;width:100%;height:auto">
  <style>.${p}halo{animation:${p}latido 3.6s ease-in-out infinite}@keyframes ${p}latido{50%{opacity:.62}}@media (prefers-reduced-motion:reduce){.${p}halo{animation:none}}</style>
  <defs>
    <radialGradient id="${p}foco" cx="50%" cy="46%" r="50%">
      <stop offset="0" stop-color="#fff" stop-opacity=".2"/>
      <stop offset=".55" stop-color="#fff" stop-opacity=".06"/>
      <stop offset="1" stop-color="#fff" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="${p}tapa" gradientUnits="userSpaceOnUse" x1="300" y1="242" x2="318" y2="174">
      <stop offset="0" stop-color="#040506"/><stop offset=".55" stop-color="#11141a"/><stop offset=".86" stop-color="#262c38"/><stop offset="1" stop-color="#3a4252"/>
    </linearGradient>
    <linearGradient id="${p}frente" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#232833"/><stop offset=".12" stop-color="#0b0d11"/><stop offset="1" stop-color="#020203"/>
    </linearGradient>
    <linearGradient id="${p}lado" gradientUnits="userSpaceOnUse" x1="430" y1="200" x2="590" y2="280">
      <stop offset="0" stop-color="#191d25"/><stop offset=".6" stop-color="#0a0b0e"/><stop offset="1" stop-color="#030304"/>
    </linearGradient>
    <linearGradient id="${p}cresta" gradientUnits="userSpaceOnUse" x1="0" y1="194" x2="0" y2="172">
      <stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".42"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="${p}cromo" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff"/><stop offset=".45" stop-color="#c3c9d4"/><stop offset=".55" stop-color="#6c7482"/><stop offset="1" stop-color="#eef1f6"/>
    </linearGradient>
    <linearGradient id="${p}filo" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#fff" stop-opacity=".05"/><stop offset=".35" stop-color="#dfe5ef" stop-opacity=".75"/><stop offset=".8" stop-color="#dfe5ef" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity=".15"/>
    </linearGradient>
    <radialGradient id="${p}led" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="${nucleo}"/><stop offset=".35" stop-color="${luz}"/><stop offset="1" stop-color="${luz}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="${p}charco" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="#fff" stop-opacity=".1"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="${p}sombra" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="#000" stop-opacity=".9"/><stop offset="1" stop-color="#000" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="${p}desvanece" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff" stop-opacity=".7"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/>
    </linearGradient>
    <mask id="${p}mascaraReflejo" maskUnits="userSpaceOnUse" x="0" y="292" width="640" height="108">
      <rect x="0" y="292" width="640" height="108" fill="url(#${p}desvanece)"/>
    </mask>
    <linearGradient id="${p}desvaneceLado" gradientUnits="userSpaceOnUse" x1="510" y1="279" x2="528.4" y2="349">
      <stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
    </linearGradient>
    <mask id="${p}mascaraLado" maskUnits="userSpaceOnUse" x="420" y="240" width="220" height="160">
      <rect x="420" y="240" width="220" height="160" fill="url(#${p}desvaneceLado)"/>
    </mask>
    <clipPath id="${p}recorteFrente"><rect x="0" y="0" width="430" height="400"/></clipPath>
    <clipPath id="${p}recorteLado"><path d="M430 300 L590 258 L590 400 L430 400 Z"/></clipPath>
    <clipPath id="${p}recorteTapa">
      <path d="M68 236 L430 244 C456 201.1 496.8 180.2 534.5 180.1 L172.5 172.1 C134.8 172.2 94 193.1 68 236 Z"/>
    </clipPath>
    <g id="${p}ps3">
      <path d="M430 244 C470 178 545 164 590 198 L590 258 L430 300 Z" fill="url(#${p}lado)"/>
      <path d="M68 236 L430 244 C456 201.1 496.8 180.2 534.5 180.1 L172.5 172.1 C134.8 172.2 94 193.1 68 236 Z" fill="url(#${p}tapa)"/>
      <g clip-path="url(#${p}recorteTapa)">
        <path d="M150 186 C160 176 168 172.6 176 172.4 L532 180.4 C522 181 512 184 504 192 Z" fill="url(#${p}cresta)"/>
      </g>
      <path d="M68 236 L430 244" stroke="url(#${p}filo)" stroke-width="1.5"/>
      <path d="M430 244 C470 178 545 164 590 198" stroke="#6b7484" stroke-opacity=".6" stroke-width="1.1" fill="none"/>
      <path d="M68 236 C94 193.1 134.8 172.2 172.5 172.1 L534.5 180.1" stroke="#c9d3e6" stroke-opacity=".35" stroke-width="1.2" fill="none"/>
      <path d="M68 236 L430 244 L430 300 L68 292 Z" fill="url(#${p}frente)"/>
      <path d="M146 261 L342 265.4" stroke="#000" stroke-width="5.5" stroke-linecap="round"/>
      <path d="M148 263.8 L340 268.2" stroke="#8e98a8" stroke-opacity=".5" stroke-width=".9" stroke-linecap="round"/>
      <circle cx="388" cy="270.2" r="4.4" fill="none" stroke="#97a0af" stroke-opacity=".75" stroke-width="1"/>
      <path d="M388 266.6 V270.2" stroke="#97a0af" stroke-opacity=".75" stroke-width="1"/>
      <path d="M401 272.6 L406.5 267 L412 272.6 Z M401 275 H412" fill="#97a0af" fill-opacity=".75" stroke="#97a0af" stroke-opacity=".75" stroke-width=".6"/>
      <circle class="${p}halo" cx="375" cy="270" r="7.5" fill="url(#${p}led)"/>
      <circle cx="375" cy="270" r="1.7" fill="${nucleo}"/>
      <path d="M68 292 L430 300" stroke="url(#${p}cromo)" stroke-width="2.4"/>
      <path d="M430 300 L590 258" stroke="#5b6372" stroke-width="1.4" opacity=".75"/>
      <path d="M590 198 L590 258" stroke="#2b303a" stroke-width="1"/>
      <g transform="matrix(1 .022 -.62 .5 206 224)">
        <text x="0" y="0" font-family="'M PLUS 1p', 'Segoe UI', sans-serif" font-weight="700" font-size="36"
              letter-spacing="3" fill="url(#${p}cromo)" opacity=".92">PS3</text>
      </g>
    </g>
  </defs>
  ${escena ? `<ellipse cx="330" cy="236" rx="292" ry="116" fill="url(#${p}foco)"/>
  <ellipse cx="330" cy="318" rx="300" ry="38" fill="url(#${p}charco)"/>` : ''}
  <ellipse cx="330" cy="301" rx="270" ry="9" fill="url(#${p}sombra)" opacity=".6"/>
  <g clip-path="url(#${p}recorteFrente)" mask="url(#${p}mascaraReflejo)"><use href="#${p}ps3" transform="matrix(1 .0442 0 -1 0 581)"/></g>
  <g clip-path="url(#${p}recorteLado)" mask="url(#${p}mascaraLado)"><use href="#${p}ps3" transform="matrix(1 -.525 0 -1 0 825.75)"/></g>
  <use href="#${p}ps3"/>
</svg>`;
}

/** Ilustración de la consola, para la portada, el Dashboard y los estados vacíos. */
@Component({
  selector: 'app-ps3-console',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  // contenido 100 % propio y estático (sin datos del usuario): se puede marcar como confiable
  template: `<div class="lienzo" [innerHTML]="svg()"></div>`,
  styles: [`:host { display: block; } .lienzo { width: 100%; }`],
})
export class Ps3ConsoleComponent {
  /** verde: encendida · rojo: en espera */
  readonly led = input<LedConsola>('verde');
  /** foco de luz detrás y brillo en el piso */
  readonly escena = input(true);
  /** texto alternativo; sin él la ilustración es decorativa */
  readonly etiqueta = input<string | null>(null);

  private readonly prefijo = `ps3c${++instancias}-`;
  private readonly sanitizer = inject(DomSanitizer);

  protected readonly svg = computed(() =>
    this.sanitizer.bypassSecurityTrustHtml(consolaSvg(this.prefijo, this.led(), this.escena(), this.etiqueta())));
}
