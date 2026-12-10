import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { IonIcon, IonSpinner } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { searchOutline } from 'ionicons/icons';
import { TROPHY_FILTER_ORDER } from '../../../core/checklist-categories';
import { ChecklistItem, ChecklistService } from '../../../core/checklist.service';
import { Game, iconoTrofeo, normalize } from '../../../core/models';
import { PsnError, PsnService } from '../../../core/psn.service';
import { SinTrofeosService } from '../../../core/sin-trofeos.service';
import { PsBtnComponent } from '../../ps3/ps-btn.component';
import { TrofeoCopaComponent } from '../../ps3/trofeo-copa.component';
import { XmbIconComponent } from '../../ps3/xmb-icon.component';
import { TPipe, t } from '../../../core/i18n';

/** Tarjeta B: trofeos del juego con su estado real de PSN. */
@Component({
  selector: 'app-trophy-card',
  standalone: true,
  imports: [TPipe, IonIcon, IonSpinner, PsBtnComponent, TrofeoCopaComponent, XmbIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="pane">
      @if (psn.forGame(game().k); as p) {
        <p class="import-ok psn-total">
          <app-trofeo-copa tipo="oro" /> {{ 'En tu cuenta PSN:' | t }} {{ p.progress }}% ({{ p.earned }}/{{ p.total }} {{ 'trofeos)' | t }}
        </p>
      }

      @if (trophies().length) {
        <div class="bar-line">
          <div class="bar"><i [style.width.%]="pct()"></i></div>
          <span>{{ doneCount() }}/{{ trophies().length }} {{ 'desbloqueados' | t }}</span>
        </div>
        <p class="muted fijos">
          {{ 'Los trofeos son los de tu cuenta PSN: no se agregan, quitan ni marcan a mano. Para traer lo último que ganaste, tocá «Sincronizar con PSN».' | t }}
        </p>
      } @else if (sinSoporte()) {
        <!-- PSN no lo muestra en ningún lado: se sabe por la lista publicada -->
        <p class="sin-trofeos">
          <app-trofeo-copa tipo="bronce" />
          {{ 'Este juego no tiene trofeos: salió antes de que Sony los exigiera (2009) y nunca recibió un parche que los sumara.' | t }}
        </p>
      } @else {
        <p class="muted">
          {{ 'Importá los trofeos de este juego desde tu cuenta PSN con el botón de abajo: vienen con su ícono y con los que ya desbloqueaste marcados.' | t }}
        </p>
      }

      @if (!sinSoporte()) {
      <div class="row">
        <button class="pill" [disabled]="importing()" (click)="importPsn()">
          @if (importing()) { <ion-spinner name="dots" /> {{ 'Sincronizando…' | t }} }
          @else if (trophies().length) { <app-xmb-icon nombre="trofeos" /> {{ 'Sincronizar con PSN' | t }} }
          @else { <app-xmb-icon nombre="trofeos" /> {{ 'Importar de PSN' | t }} }
        </button>
      </div>
      }
      @if (importMsg()) { <p class="import-ok">{{ importMsg() | t }}</p> }
      @if (importErr()) { <p class="muted">{{ importErr() | t }}</p> }

      @if (trophies().length) {
        <!-- buscador por nombre: el tipo ya lo cubre el filtro de abajo -->
        <div class="tro-search">
          <ion-icon class="ico" name="search-outline" aria-hidden="true" />
          <input type="search" name="buscarTrofeo" maxlength="100" [value]="query()" [placeholder]="'Buscar trofeo por nombre…' | t"
                 [attr.aria-label]="'Buscar trofeo por nombre' | t"
                 (input)="query.set($any($event.target).value)" />
          @if (query()) {
            <button class="clear" (click)="query.set('')" [title]="'Limpiar búsqueda' | t" [attr.aria-label]="'Limpiar búsqueda' | t">
              <app-ps-btn tipo="cuadrado" />
            </button>
          }
        </div>

        <div class="tro-filter">
          <button [class.on]="filter() === ''" (click)="filter.set('')">{{ 'Todos' | t }}</button>
          @for (c of filterCats; track c[0]) {
            <button [class.on]="filter() === c[0]" (click)="filter.set(c[0])">
              <app-trofeo-copa [tipo]="c[0]" /> {{ c[0] | t }} ({{ countByCat(c[0]) }})
            </button>
          }
        </div>
      }

      @for (i of visible(); track i.id) {
        <!-- solo lectura: el estado lo define PSN (#trofeos fijos) -->
        <div class="tro-row" [class.locked]="!i.done"
             [title]="(i.done ? 'Desbloqueado en tu cuenta PSN' : 'Todavía bloqueado en tu cuenta PSN') | t">
          <span class="tro-type"><app-trofeo-copa [tipo]="i.category ?? ''" /><small>{{ i.category | t }}</small></span>
          @if (i.hidden && !i.done) {
            <span class="tro-icon qmark">?</span>
            <span class="tro-name secret">{{ 'Trofeo oculto' | t }}</span>
          } @else {
            @if (i.iconUrl && !sinIcono().has(i.id)) {
              <!-- si el ícono no llega (Sony caído), queda la copa del tipo de trofeo -->
              <img class="tro-icon" [src]="iconoTrofeo(i.iconUrl)" loading="lazy" alt="" (error)="iconoFallido(i.id)" />
            } @else {
              <span class="tro-icon qmark"><app-trofeo-copa [tipo]="i.category ?? ''" /></span>
            }
            <span class="tro-name">
              {{ i.title }}
              @if (i.detail) { <small>{{ i.detail }}</small> }
            </span>
          }
          <span class="tro-earned">{{ i.done ? '✅' : '❌' }}</span>
        </div>
      }

      @if (trophies().length && !visible().length) {
        <p class="muted empty-search">
          {{ 'Ningún trofeo coincide con «' | t }}{{ query() }}»{{ filter() ? (' en {0}' | t: (filter() | t)) : '' }}.
        </p>
      }
    </section>
  `,
  styleUrls: ['./trophy-card.component.scss'],
})
export class TrophyCardComponent {
  readonly game = input.required<Game>();

  protected readonly checklist = inject(ChecklistService);
  protected readonly psn = inject(PsnService);
  private readonly sinTrofeos = inject(SinTrofeosService);

  protected readonly filterCats = TROPHY_FILTER_ORDER;
  protected readonly iconoTrofeo = iconoTrofeo;
  /** trofeos cuyo ícono no se pudo cargar: se muestra la copa en su lugar */
  protected readonly sinIcono = signal<ReadonlySet<string>>(new Set());

  protected iconoFallido(id: string): void {
    this.sinIcono.update((s) => new Set(s).add(id));
  }
  protected readonly filter = signal('');
  protected readonly query = signal('');

  protected readonly importing = signal(false);
  protected readonly importMsg = signal<string | null>(null);
  protected readonly importErr = signal<string | null>(null);

  constructor() {
    addIcons({ searchOutline });
    void this.sinTrofeos.cargar();
  }

  /**
   * Juego sin soporte de trofeos (lista publicada). Si la cuenta PSN igual
   * tiene datos del juego (un parche posterior), manda PSN.
   */
  protected readonly sinSoporte = computed(() =>
    !this.trophies().length && !this.psn.forGame(this.game().k) && this.sinTrofeos.sinTrofeos(this.game()));

  protected readonly trophies = computed(() => {
    this.checklist.items();
    return this.checklist.forGame(this.game().k, 'trophy');
  });

  protected readonly doneCount = computed(() => this.trophies().filter((t) => t.done).length);

  protected readonly pct = computed(() => {
    const list = this.trophies();
    return list.length ? (this.doneCount() / list.length) * 100 : 0;
  });

  /** Lista final: filtro por tipo + búsqueda por nombre. */
  protected readonly visible = computed(() => {
    const cat = this.filter();
    const q = normalize(this.query().trim());
    return this.trophies().filter((t) =>
      (!cat || t.category === cat) && (!q || this.matches(t, q)));
  });

  protected countByCat(cat: string): number {
    return this.trophies().filter((t) => t.category === cat).length;
  }

  protected async importPsn(): Promise<void> {
    this.importMsg.set(null);
    this.importErr.set(null);
    this.importing.set(true);
    try {
      const { added, updated, removed } = await this.psn.importTrophies(this.game());
      this.importMsg.set(TrophyCardComponent.resumen(added, updated, removed));
    } catch (e) {
      this.importErr.set(e instanceof PsnError
        ? e.message
        : t('Error al importar: {0}', e instanceof Error ? e.message : String(e)));
    } finally {
      this.importing.set(false);
    }
  }

  /** Qué pasó al sincronizar, en una línea. */
  static resumen(added: number, updated: number, removed = 0): string {
    // una frase por caso (singular/plural): así cada idioma arma la suya
    const quitados = !removed ? ''
      : removed === 1 ? t(' Se quitó 1 que no está en PSN.') : t(' Se quitaron {0} que no están en PSN.', removed);
    const nuevos = added === 1 ? t('1 trofeo nuevo') : t('{0} trofeos nuevos', added);
    if (added && updated) {
      return '✓ ' + nuevos + (updated === 1 ? t(' y 1 actualizado con tu progreso de PSN.') : t(' y {0} actualizados con tu progreso de PSN.', updated)) + quitados;
    }
    if (added) {
      return (added === 1 ? t('✓ 1 trofeo importado con tu progreso real de PSN.') : t('✓ {0} trofeos importados con tu progreso real de PSN.', added)) + quitados;
    }
    if (updated) {
      return (updated === 1 ? t('✓ 1 trofeo actualizado con tu progreso de PSN.') : t('✓ {0} trofeos actualizados con tu progreso de PSN.', updated)) + quitados;
    }
    if (removed) return '✓' + quitados;
    return t('Ya estaba todo al día con tu cuenta PSN.');
  }

  /** Un oculto sin desbloquear no revela su nombre, así que tampoco se busca por él. */
  private matches(t: ChecklistItem, q: string): boolean {
    if (t.hidden && !t.done) return 'trofeo oculto'.includes(q);
    return normalize(t.title).includes(q) || normalize(t.detail ?? '').includes(q);
  }
}
