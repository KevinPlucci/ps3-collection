import { DatePipe, JsonPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { AccionRegistrada, AdminService } from '../../core/admin.service';
import { mensajeDe } from '../../core/api/api.service';
import { TPipe } from '../../core/i18n';

/** Las últimas 100 acciones de los administradores. Solo se lee. */
@Component({
  selector: 'app-admin-registro',
  standalone: true,
  imports: [TPipe, DatePipe, JsonPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="card">
      @if (error()) { <p class="error" role="alert">{{ error() | t }}</p> }
      @for (a of acciones(); track a.id) {
        <div class="edicion">
          <time>{{ a.fecha | date: 'dd/MM/yyyy HH:mm' }}</time>
          <span class="etiqueta">{{ a.accion }}</span>
          <span>{{ a.sobre }}</span>
          @if (a.detalle) { <code>{{ a.detalle | json }}</code> }
          <time>{{ a.admin ?? ('cuenta borrada' | t) }}</time>
        </div>
      } @empty { @if (acciones()) { <p class="vacio">{{ 'No hay nada para mostrar.' | t }}</p> } }
    </div>
  `,
  styleUrls: ['./admin.scss'],
})
export class AdminRegistroComponent implements OnInit {
  private readonly admin = inject(AdminService);
  protected readonly acciones = signal<AccionRegistrada[] | null>(null);
  protected readonly error = signal<string | null>(null);

  async ngOnInit(): Promise<void> {
    try {
      this.acciones.set(await this.admin.registro());
    } catch (e) {
      this.error.set(mensajeDe(e));
    }
  }
}
