import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TPipe } from '../../core/i18n';

/** Anterior / siguiente de una lista. */
@Component({
  selector: 'app-paginas',
  standalone: true,
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (pagina() > 1 || hayMas()) {
      <nav class="acciones" [attr.aria-label]="'Páginas' | t">
        <button type="button" class="pill" [disabled]="pagina() <= 1" (click)="ir.emit(pagina() - 1)">{{ 'Anteriores' | t }}</button>
        <span class="muted">{{ pagina() }}</span>
        <button type="button" class="pill" [disabled]="!hayMas()" (click)="ir.emit(pagina() + 1)">{{ 'Siguientes' | t }}</button>
      </nav>
    }
  `,
  styleUrls: ['./admin.scss'],
})
export class PaginasComponent {
  readonly pagina = input.required<number>();
  readonly hayMas = input.required<boolean>();
  readonly ir = output<number>();
}
