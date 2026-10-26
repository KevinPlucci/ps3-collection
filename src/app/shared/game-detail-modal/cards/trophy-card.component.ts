import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { IonIcon, IonSpinner } from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import { searchOutline } from 'ionicons/icons';
import { TROPHY_FILTER_ORDER } from '../../../core/checklist-categories';
import { ChecklistItem, ChecklistService } from '../../../core/checklist.service';
import { Game, normalize } from '../../../core/models';
import { PsnError, PsnService } from '../../../core/psn.service';
import { PsBtnComponent } from '../../ps3/ps-btn.component';
import { TrofeoCopaComponent } from '../../ps3/trofeo-copa.component';
import { XmbIconComponent } from '../../ps3/xmb-icon.component';

/** Tarjeta B: trofeos del juego con su estado real de PSN. */
@Component({
  selector: 'app-trophy-card',
  standalone: true,
  imports: [IonIcon, IonSpinner, PsBtnComponent, TrofeoCopaComponent, XmbIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="pane">
      @if (psn.forGame(game().k); as p) {
        <p class="import-ok psn-total">
          <app-trofeo-copa tipo="oro" /> En tu cuenta PSN: {{ p.progress }}% ({{ p.earned }}/{{ p.total }} trofeos)
        </p>
      }

      @if (trophies().length) {
        <div class="bar-line">
          <div class="bar"><i [style.width.%]="pct()"></i></div>
          <span>{{ doneCount() }}/{{ trophies().length }} desbloqueados</span>
        </div>
        <p class="muted fijos">
          Los trofeos son los de tu cuenta PSN: no se agregan, quitan ni marcan a
          mano. Para traer lo último que ganaste, tocá «Sincronizar con PSN».
        </p>
      } @else {
        <p class="muted">
          Importá los trofeos de este juego desde tu cuenta PSN con el botón de
          abajo: vienen con su ícono y con los que ya desbloqueaste marcados.
        </p>
      }

      <div class="row">
        <button class="pill" [disabled]="importing()" (click)="importPsn()">
          @if (importing()) { <ion-spinner name="dots" /> Sincronizando… }
          @else if (trophies().length) { <app-xmb-icon nombre="trofeos" /> Sincronizar con PSN }
          @else { <app-xmb-icon nombre="trofeos" /> Importar de PSN }
        </button>
      </div>
      @if (importMsg()) { <p class="import-ok">{{ importMsg() }}</p> }
      @if (importErr()) { <p class="muted">{{ importErr() }}</p> }

      @if (trophies().length) {
        <!-- buscador por nombre: el tipo ya lo cubre el filtro de abajo -->
        <div class="tro-search">
          <ion-icon class="ico" name="search-outline" aria-hidden="true" />
          <input type="search" name="buscarTrofeo" maxlength="100" [value]="query()" placeholder="Buscar trofeo por nombre…"
                 aria-label="Buscar trofeo por nombre"
                 (input)="query.set($any($event.target).value)" />
          @if (query()) {
            <button class="clear" (click)="query.set('')" title="Limpiar búsqueda" aria-label="Limpiar búsqueda">
              <app-ps-btn tipo="cuadrado" />
            </button>
          }
        </div>

        <div class="tro-filter">
          <button [class.on]="filter() === ''" (click)="filter.set('')">Todos</button>
          @for (c of filterCats; track c[0]) {
            <button [class.on]="filter() === c[0]" (click)="filter.set(c[0])">
              <app-trofeo-copa [tipo]="c[0]" /> {{ c[0] }} ({{ countByCat(c[0]) }})
            </button>
          }
        </div>
      }

      @for (i of visible(); track i.id) {
        <!-- solo lectura: el estado lo define PSN (#trofeos fijos) -->
        <div class="tro-row" [class.locked]="!i.done"
             [title]="i.done ? 'Desbloqueado en tu cuenta PSN' : 'Todavía bloqueado en tu cuenta PSN'">
          <span class="tro-type"><app-trofeo-copa [tipo]="i.category ?? ''" /><small>{{ i.category }}</small></span>
          @if (i.hidden && !i.done) {
            <span class="tro-icon qmark">?</span>
            <span class="tro-name secret">Trofeo oculto</span>
          } @else {
            @if (i.iconUrl) {
              <img class="tro-icon" [src]="i.iconUrl" loading="lazy" alt="" />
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
          Ningún trofeo coincide con «{{ query() }}»{{ filter() ? ' en ' + filter() : '' }}.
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

  protected readonly filterCats = TROPHY_FILTER_ORDER;
  protected readonly filter = signal('');
  protected readonly query = signal('');

  protected readonly importing = signal(false);
  protected readonly importMsg = signal<string | null>(null);
  protected readonly importErr = signal<string | null>(null);

  constructor() {
    addIcons({ searchOutline });
  }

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
        : 'Error al importar: ' + (e instanceof Error ? e.message : String(e)));
    } finally {
      this.importing.set(false);
    }
  }

  /** Qué pasó al sincronizar, en una línea. */
  static resumen(added: number, updated: number, removed = 0): string {
    const plural = (n: number, s: string) => `${n} ${s}${n === 1 ? '' : 's'}`;
    const quitados = removed
      ? ` Se ${removed === 1 ? 'quitó 1 que no está' : `quitaron ${removed} que no están`} en PSN.`
      : '';
    if (added && updated) {
      return `✓ ${plural(added, 'trofeo')} nuevo${added === 1 ? '' : 's'} y ` +
        `${plural(updated, 'actualizado')} con tu progreso de PSN.${quitados}`;
    }
    if (added) return `✓ ${plural(added, 'trofeo')} importado${added === 1 ? '' : 's'} con tu progreso real de PSN.${quitados}`;
    if (updated) return `✓ ${plural(updated, 'trofeo')} actualizado${updated === 1 ? '' : 's'} con tu progreso de PSN.${quitados}`;
    if (removed) return '✓' + quitados;
    return 'Ya estaba todo al día con tu cuenta PSN.';
  }

  /** Un oculto sin desbloquear no revela su nombre, así que tampoco se busca por él. */
  private matches(t: ChecklistItem, q: string): boolean {
    if (t.hidden && !t.done) return 'trofeo oculto'.includes(q);
    return normalize(t.title).includes(q) || normalize(t.detail ?? '').includes(q);
  }
}
