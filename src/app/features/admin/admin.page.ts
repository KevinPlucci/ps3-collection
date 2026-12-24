import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { IonContent, ViewWillEnter } from '@ionic/angular';
import { AdminService, ResumenAdmin } from '../../core/admin.service';
import { mensajeDe } from '../../core/api/api.service';
import { TPipe } from '../../core/i18n';
import { XmbIconComponent } from '../../shared/ps3/xmb-icon.component';
import { AdminCatalogoComponent } from './admin-catalogo.component';
import { AdminForoComponent } from './admin-foro.component';
import { AdminRegistroComponent } from './admin-registro.component';
import { AdminUsuariosComponent } from './admin-usuarios.component';

const SECCIONES = [
  { id: 'foro', nombre: 'Moderación' },
  { id: 'usuarios', nombre: 'Usuarios' },
  { id: 'catalogo', nombre: 'Catálogo' },
  { id: 'registro', nombre: 'Registro' },
] as const;

/** Panel de Administración: los números generales y una sección por tarea. */
@Component({
  selector: 'app-admin',
  standalone: true,
  imports: [TPipe, IonContent, XmbIconComponent, AdminForoComponent, AdminUsuariosComponent, AdminCatalogoComponent, AdminRegistroComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-content class="ion-padding">
      <div class="wrap xmb-entrada">
        <h1 class="ps3-titulo"><app-xmb-icon nombre="ajustes" />{{ 'Administración' | t }}</h1>
        @if (error()) { <p class="error" role="alert">{{ error() | t }}</p> }
        @if (resumen(); as r) {
          <dl class="card numeros">
            <div><dt>{{ 'Usuarios' | t }}</dt><dd>{{ r.usuarios }}</dd></div>
            <div><dt>{{ 'Suspendidos' | t }}</dt><dd>{{ r.suspendidos }}</dd></div>
            <div><dt>{{ 'Reseñas' | t }}</dt><dd>{{ r.resenas }}</dd></div>
            <div [class.alerta]="r.denunciadas"><dt>{{ 'Denuncias sin revisar' | t }}</dt><dd>{{ r.denunciadas }}</dd></div>
            <div><dt>{{ 'Juegos' | t }}</dt><dd>{{ r.juegos }}</dd></div>
            <div><dt>{{ 'Ediciones' | t }}</dt><dd>{{ r.ediciones }}</dd></div>
          </dl>
        }
        <div class="secciones" role="tablist" [attr.aria-label]="'Administración' | t">
          @for (s of SECCIONES; track s.id) {
            <button type="button" role="tab" [class.on]="seccion() === s.id" [attr.aria-selected]="seccion() === s.id" (click)="seccion.set(s.id)">{{ s.nombre | t }}</button>
          }
        </div>
        @switch (seccion()) {
          @case ('foro') { <app-admin-foro (cambio)="contar()" /> }
          @case ('usuarios') { <app-admin-usuarios (cambio)="contar()" /> }
          @case ('catalogo') { <app-admin-catalogo (cambio)="contar()" /> }
          @case ('registro') { <app-admin-registro /> }
        }
      </div>
    </ion-content>
  `,
  styleUrls: ['./admin.scss'],
})
export class AdminPage implements ViewWillEnter {
  private readonly admin = inject(AdminService);
  protected readonly SECCIONES = SECCIONES;
  protected readonly seccion = signal<(typeof SECCIONES)[number]['id']>('foro');
  protected readonly resumen = signal<ResumenAdmin | null>(null);
  protected readonly error = signal<string | null>(null);

  ionViewWillEnter(): void {
    void this.contar();
  }

  protected async contar(): Promise<void> {
    try {
      this.resumen.set(await this.admin.resumen());
      this.error.set(null);
    } catch (e) {
      this.error.set(mensajeDe(e));
    }
  }
}
