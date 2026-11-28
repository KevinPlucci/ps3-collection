import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { PROGRESS_CATS, categoryIcon } from '../../../core/checklist-categories';
import { ChecklistService } from '../../../core/checklist.service';
import { Game } from '../../../core/models';
import { TPipe } from '../../../core/i18n';

/** Tarjeta C: checklist propio para llegar al 100% del juego. */
@Component({
  selector: 'app-progress-card',
  standalone: true,
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="pane">
      @if (items().length) {
        <div class="bar-line">
          <div class="bar gold"><i [style.width.%]="pct()"></i></div>
          <span><b>{{ pct() }}%</b> · {{ doneCount() }}/{{ items().length }}</span>
        </div>
      } @else {
        <p class="muted">
          {{ 'Armá el checklist para el 100%: misiones principales, secundarias, objetos, etc. No existe una base pública con esta información, así que cada juego se arma a medida — una sola vez, y queda sincronizado en tu cuenta.' | t }}
        </p>
      }

      @for (i of items(); track i.id) {
        <label class="check" [class.done]="i.done">
          <input type="checkbox" name="itemHecho" [checked]="i.done" (change)="checklist.toggle(i.id)" />
          <span class="cat">{{ icon(i.category) }}</span>
          <span class="t">{{ i.title }}</span>
          <button class="del" (click)="$event.preventDefault(); checklist.remove(i.id)"
                  [title]="'Borrar' | t">✕</button>
        </label>
      }

      <form class="add" (submit)="$event.preventDefault(); add(titulo, cat.value); titulo.value = ''">
        <select #cat name="tipoItem" [attr.aria-label]="'Tipo' | t">
          @for (c of cats; track c[0]) { <option [value]="c[0]">{{ c[1] }} {{ c[0] | t }}</option> }
        </select>
        <input #titulo name="descripcionItem" type="text" maxlength="300" required pattern=".*\\S.*"
               [title]="'Escribí qué falta hacer (misión, objeto, tarea…)' | t" [placeholder]="'Misión, objeto, tarea…' | t"
               [attr.aria-label]="'Descripción' | t" />
        <button type="submit" class="pill">{{ '＋ Agregar' | t }}</button>
      </form>
    </section>
  `,
  styleUrls: ['./progress-card.component.scss'],
})
export class ProgressCardComponent {
  readonly game = input.required<Game>();

  protected readonly checklist = inject(ChecklistService);
  protected readonly cats = PROGRESS_CATS;

  protected readonly items = computed(() => {
    this.checklist.items();
    return this.checklist.forGame(this.game().k, 'progress');
  });

  protected readonly doneCount = computed(() => this.items().filter((i) => i.done).length);

  protected readonly pct = computed(() => {
    const list = this.items();
    return list.length ? Math.round((this.doneCount() / list.length) * 100) : 0;
  });

  protected icon(category?: string): string {
    return categoryIcon(category);
  }

  protected add(input: HTMLInputElement, category: string): void {
    this.checklist.add(this.game().k, 'progress', input.value, { category });
  }
}
