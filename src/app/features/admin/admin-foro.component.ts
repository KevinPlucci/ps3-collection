import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FiltroForo, PublicacionAdmin } from '../../core/admin.service';
import { CatalogService } from '../../core/catalog.service';
import { TPipe } from '../../core/i18n';
import { ListaAdmin } from './lista-admin';
import { PaginasComponent } from './paginas.component';

const FILTROS: { id: FiltroForo; nombre: string }[] = [
  { id: 'reportadas', nombre: 'Denunciadas' }, { id: 'ocultas', nombre: 'Ocultas' }, { id: 'todas', nombre: 'Todas' },
];

@Component({
  selector: 'app-admin-foro',
  standalone: true,
  imports: [TPipe, DatePipe, PaginasComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="lista">
      <div class="secciones tres">
        @for (f of FILTROS; track f.id) {
          <button type="button" [class.on]="filtro() === f.id" [attr.aria-pressed]="filtro() === f.id" (click)="filtrar(f.id)">{{ f.nombre | t }}</button>
        }
      </div>
      @if (error()) { <p class="error" role="alert">{{ error() | t }}</p> }
      @for (p of datos()?.publicaciones; track p.id) {
        <article class="card">
          <div class="cab">
            <b>{{ titulos().get(p.juego) ?? p.juego }}</b>
            <span class="etiqueta">{{ (p.esRespuesta ? 'Respuesta' : 'Reseña') | t }}@if (p.puntaje) { · {{ p.puntaje }}/10 }</span>
            @if (p.oculta) { <span class="etiqueta alerta">{{ 'Oculta' | t }}</span> }
            <time>{{ p.autor }} · {{ p.creada | date: 'dd/MM/yyyy HH:mm' }}</time>
          </div>
          <p class="texto">{{ p.texto }}</p>
          @if (p.denuncias.length) { <ul class="denuncias">@for (d of p.denuncias; track $index) { <li>{{ d }}</li> }</ul> }
          <div class="acciones">
            @if (p.oculta) {
              <button type="button" class="pill" [disabled]="ocupado()" (click)="moderar(p, false)">{{ 'Volver a mostrar' | t }}</button>
            } @else {
              <button type="button" class="pill peligro" [disabled]="ocupado()" (click)="moderar(p, true)">{{ 'Ocultar' | t }}</button>
              @if (p.denuncias.length) { <button type="button" class="pill" [disabled]="ocupado()" (click)="moderar(p, false)">{{ 'Está bien: descartar denuncias' | t }}</button> }
            }
          </div>
        </article>
      } @empty { @if (datos()) { <p class="vacio">{{ 'No hay nada para mostrar.' | t }}</p> } }
      <app-paginas [pagina]="pagina()" [hayMas]="hayMas()" (ir)="cargar($event)" />
    </div>
  `,
  styleUrls: ['./admin.scss'],
})
export class AdminForoComponent extends ListaAdmin<{ total: number; porPagina: number; publicaciones: PublicacionAdmin[] }> {
  private readonly catalog = inject(CatalogService);
  /** la API manda la clave del juego: el título está en el catálogo */
  protected readonly titulos = computed(() => new Map(this.catalog.games().map((g) => [g.k, g.t])));
  protected readonly FILTROS = FILTROS;
  protected readonly filtro = signal<FiltroForo>('reportadas');

  override ngOnInit(): void {
    super.ngOnInit();
    void this.catalog.load();
  }

  protected traer(pagina: number) {
    return this.admin.publicaciones(this.filtro(), pagina);
  }

  protected filtrar(f: FiltroForo): void {
    this.filtro.set(f);
    void this.cargar(1);
  }

  protected async moderar(p: PublicacionAdmin, oculta: boolean): Promise<void> {
    await this.hacer(() => this.admin.moderar(p.id, oculta), oculta ? 'Publicación oculta.' : 'Publicación visible.');
  }
}
