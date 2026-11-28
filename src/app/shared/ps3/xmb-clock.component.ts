import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';

const FECHA = new Intl.DateTimeFormat('es-AR', { day: '2-digit', month: '2-digit' });
const HORA = new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });

/** El reloj de la esquina del XMB: «25/10 14:32». */
@Component({
  selector: 'app-xmb-clock',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<time [attr.datetime]="iso()">{{ fecha() }}<span class="hora">{{ hora() }}</span></time>`,
  styles: [`
    :host {
      display: block;
      color: var(--texto-fuerte);
      font-size: 1rem;
      font-weight: 300;
      letter-spacing: 0.04em;
      text-shadow: 0 0 10px rgba(255, 255, 255, 0.5);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .hora { margin-left: 0.6em; }
  `],
})
export class XmbClockComponent {
  private readonly ahora = signal(new Date());
  protected readonly fecha = computed(() => FECHA.format(this.ahora()));
  protected readonly hora = computed(() => HORA.format(this.ahora()));
  protected readonly iso = computed(() => this.ahora().toISOString());

  constructor() {
    // se alinea con el cambio de minuto: si no, la hora quedaba vieja hasta 59 s
    let timer: ReturnType<typeof setTimeout>;
    const programar = () => {
      timer = setTimeout(() => {
        this.ahora.set(new Date());
        programar();
      }, 60_000 - (Date.now() % 60_000) + 50);
    };
    programar();
    inject(DestroyRef).onDestroy(() => clearTimeout(timer));
  }
}
