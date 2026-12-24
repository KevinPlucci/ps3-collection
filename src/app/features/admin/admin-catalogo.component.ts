import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { DatosEdicion, EdicionAdmin, JuegoAdmin } from '../../core/admin.service';
import { CatalogService } from '../../core/catalog.service';
import { TPipe, t } from '../../core/i18n';
import { REGION_LABEL, Region } from '../../core/models';
import { confirmar, pedirTexto } from '../../shared/dialogos';
import { ListaAdmin } from './lista-admin';
import { PaginasComponent } from './paginas.component';

/** Alta, baja y modificación de juegos y ediciones. */
@Component({
  selector: 'app-admin-catalogo',
  standalone: true,
  imports: [TPipe, PaginasComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './admin-catalogo.component.html',
  styleUrls: ['./admin.scss'],
})
export class AdminCatalogoComponent extends ListaAdmin<{ total: number; porPagina: number; juegos: JuegoAdmin[] }> {
  private readonly catalog = inject(CatalogService);
  protected readonly REGION_LABEL = REGION_LABEL;
  protected readonly REGIONES = Object.keys(REGION_LABEL) as Region[];
  private readonly texto = signal('');
  /** formulario abierto: la edición que se corrige, o el juego al que se le agrega una */
  protected readonly editando = signal<number | null>(null);
  protected readonly agregandoA = signal<number | null>(null);

  protected traer(pagina: number) {
    return this.admin.juegos(this.texto(), pagina);
  }

  protected buscar(texto: string): void {
    this.texto.set(texto.trim());
    void this.cargar(1);
  }

  protected async nuevoJuego(): Promise<void> {
    const titulo = await pedirTexto(this.alertas, {
      titulo: t('Juego nuevo'), mensaje: t('Aparece en el catálogo cuando le agregues una edición.'), placeholder: t('Título'), max: 200, accion: t('Crear'),
    });
    if (!titulo) return;
    this.texto.set(titulo);
    await this.guardar(() => this.admin.crearJuego(titulo), 'Juego creado.');
  }

  protected async renombrar(j: JuegoAdmin): Promise<void> {
    const titulo = await pedirTexto(this.alertas, { titulo: t('Cambiar el título'), valor: j.titulo, max: 200, accion: t('Guardar') });
    if (titulo && titulo !== j.titulo) await this.guardar(() => this.admin.editarJuego(j.id, titulo), 'Título actualizado.');
  }

  protected abrir(edicion: number | null, juego: number | null): void {
    this.editando.set(edicion);
    this.agregandoA.set(juego);
  }

  protected async enviar(ev: Event, juego: JuegoAdmin, edicion: EdicionAdmin | null): Promise<void> {
    ev.preventDefault();
    const f = new FormData(ev.target as HTMLFormElement);
    const texto = (k: string) => String(f.get(k) ?? '').trim();
    const d: DatosEdicion = {
      region: texto('region') as Region, anio: texto('anio') ? Number(texto('anio')) : null, titulo: texto('titulo') || null, ean: texto('ean') || null,
    };
    const ok = edicion
      ? await this.guardar(() => this.admin.editarEdicion(edicion.id, d), 'Edición actualizada.')
      : await this.guardar(() => this.admin.crearEdicion(juego.id, texto('serial'), d), 'Edición agregada.');
    if (ok) this.abrir(null, null);
  }

  protected async baja(e: EdicionAdmin): Promise<void> {
    if (!e.baja && !(await confirmar(this.alertas, e.serial, t('Deja de verse en el catálogo. Se puede restaurar.'), t('Dar de baja')))) return;
    await this.guardar(() => this.admin.bajaEdicion(e.id, !e.baja), e.baja ? 'Edición restaurada.' : 'Edición dada de baja.');
  }

  /** Además de la lista del panel, se actualiza el catálogo de esta app. */
  private async guardar(accion: () => Promise<unknown>, listo: string): Promise<boolean> {
    const ok = await this.hacer(accion, listo);
    if (ok) void this.catalog.refrescar();
    return ok;
  }
}
