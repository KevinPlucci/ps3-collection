import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { UsuarioAdmin } from '../../core/admin.service';
import { AuthService } from '../../core/auth.service';
import { TPipe, t } from '../../core/i18n';
import { confirmar } from '../../shared/dialogos';
import { ListaAdmin } from './lista-admin';
import { PaginasComponent } from './paginas.component';

@Component({
  selector: 'app-admin-usuarios',
  standalone: true,
  imports: [TPipe, DatePipe, PaginasComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="lista">
      <input type="search" class="campo" name="buscarUsuario" maxlength="100" [placeholder]="'Buscar por email o nombre…' | t"
             [attr.aria-label]="'Buscar por email o nombre…' | t" (input)="buscar($any($event.target).value)" />
      @if (error()) { <p class="error" role="alert">{{ error() | t }}</p> }
      @for (u of datos()?.usuarios; track u.id) {
        <article class="card">
          <div class="cab">
            <b>{{ u.email }}</b>
            @if (u.rol === 'admin') { <span class="etiqueta bien">{{ 'Administrador' | t }}</span> }
            @if (u.esDemo) { <span class="etiqueta">{{ 'Demo' | t }}</span> }
            @if (!u.confirmado) { <span class="etiqueta">{{ 'Sin confirmar' | t }}</span> }
            @if (u.suspendido) { <span class="etiqueta alerta">{{ 'Suspendida' | t }}</span> }
          </div>
          <p class="muted">{{ u.nombre }} · {{ 'alta' | t }} {{ u.alta | date: 'dd/MM/yyyy' }} · {{ '{0} ediciones, {1} publicaciones' | t: u.ediciones : u.publicaciones }}</p>
          @if (editable(u)) {
            <div class="acciones">
              <button type="button" class="pill" [disabled]="ocupado()" (click)="cambiarRol(u)">{{ (u.rol === 'admin' ? 'Quitar administrador' : 'Hacer administrador') | t }}</button>
              <button type="button" class="pill" [class.peligro]="!u.suspendido" [disabled]="ocupado()" (click)="suspender(u)">{{ (u.suspendido ? 'Reactivar' : 'Suspender') | t }}</button>
            </div>
          } @else if (u.fijo) { <p class="muted">{{ 'Administrador por configuración del servidor.' | t }}</p> }
        </article>
      } @empty { @if (datos()) { <p class="vacio">{{ 'No hay nada para mostrar.' | t }}</p> } }
      <app-paginas [pagina]="pagina()" [hayMas]="hayMas()" (ir)="cargar($event)" />
    </div>
  `,
  styleUrls: ['./admin.scss'],
})
export class AdminUsuariosComponent extends ListaAdmin<{ total: number; porPagina: number; usuarios: UsuarioAdmin[] }> {
  private readonly auth = inject(AuthService);
  private readonly texto = signal('');

  protected traer(pagina: number) {
    return this.admin.usuarios(this.texto(), pagina);
  }

  protected buscar(texto: string): void {
    this.texto.set(texto.trim());
    void this.cargar(1);
  }

  /** lo mismo que rechaza la API: tu cuenta, la demo y los admin por configuración */
  protected editable(u: UsuarioAdmin): boolean {
    return !u.fijo && !u.esDemo && u.id !== this.auth.user()?.id;
  }

  protected async cambiarRol(u: UsuarioAdmin): Promise<void> {
    const rol = u.rol === 'admin' ? 'usuario' : 'admin';
    const mensaje = rol === 'admin' ? t('Va a poder suspender cuentas, ocultar reseñas y cambiar el catálogo.') : t('Deja de ver este panel al instante.');
    if (!(await confirmar(this.alertas, u.email, mensaje, t(rol === 'admin' ? 'Hacer administrador' : 'Quitar administrador')))) return;
    await this.hacer(() => this.admin.cambiarUsuario(u.id, { rol }), 'Rol actualizado.');
  }

  protected async suspender(u: UsuarioAdmin): Promise<void> {
    if (!u.suspendido && !(await confirmar(this.alertas, u.email,
      t('Se cierran sus sesiones, no puede volver a entrar y se dejan de ver sus reseñas. Sus datos quedan y se puede reactivar.'), t('Suspender')))) return;
    await this.hacer(() => this.admin.cambiarUsuario(u.id, { suspendido: !u.suspendido }), u.suspendido ? 'Cuenta reactivada.' : 'Cuenta suspendida.');
  }
}
