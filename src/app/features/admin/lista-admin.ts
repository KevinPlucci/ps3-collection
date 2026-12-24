import { Directive, OnInit, inject, output, signal } from '@angular/core';
import { AlertController, ToastController } from '@ionic/angular';
import { AdminService } from '../../core/admin.service';
import { mensajeDe } from '../../core/api/api.service';
import { avisar } from '../../shared/ps3/aviso';

/**
 * Lo que repite cada sección del panel: traer una página, mostrar el error, y
 * hacer un cambio de a uno avisando y volviendo a traer la lista.
 */
@Directive()
export abstract class ListaAdmin<D extends { total: number; porPagina: number }> implements OnInit {
  protected readonly admin = inject(AdminService);
  protected readonly alertas = inject(AlertController);
  private readonly toasts = inject(ToastController);

  /** algo cambió: los números del panel se vuelven a pedir */
  readonly cambio = output<void>();

  protected readonly datos = signal<D | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly ocupado = signal(false);
  protected readonly pagina = signal(1);
  private pedido = 0;

  protected abstract traer(pagina: number): Promise<D>;

  ngOnInit(): void {
    void this.cargar(1);
  }

  protected async cargar(pagina = this.pagina()): Promise<void> {
    const este = ++this.pedido;
    try {
      const d = await this.traer(pagina);
      // al escribir en el buscador hay varios en vuelo: vale el último
      if (este !== this.pedido) return;
      this.datos.set(d);
      this.pagina.set(pagina);
      this.error.set(null);
    } catch (e) {
      if (este === this.pedido) this.error.set(mensajeDe(e));
    }
  }

  protected hayMas(): boolean {
    const d = this.datos();
    return !!d && this.pagina() * d.porPagina < d.total;
  }

  /** Devuelve si salió bien (para cerrar el formulario). */
  protected async hacer(accion: () => Promise<unknown>, listo: string): Promise<boolean> {
    if (this.ocupado()) return false;
    this.ocupado.set(true);
    try {
      await accion();
      await this.cargar();
      this.cambio.emit();
      await avisar(this.toasts, listo);
      return true;
    } catch (e) {
      await avisar(this.toasts, mensajeDe(e), { error: true });
      return false;
    } finally {
      this.ocupado.set(false);
    }
  }
}
