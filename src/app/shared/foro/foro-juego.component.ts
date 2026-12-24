import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { AlertController, IonSpinner, ToastController } from '@ionic/angular';
import { ApiService, mensajeDe } from '../../core/api/api.service';
import { AuthService } from '../../core/auth.service';
import { ForoJuego, ForoService, Publicacion, TEXTO_MAX } from '../../core/foro.service';
import { TPipe, t } from '../../core/i18n';
import { Game } from '../../core/models';
import { confirmar, pedirTexto } from '../dialogos';
import { avisar } from '../ps3/aviso';

/** El foro de un juego: su promedio, tu reseña y las de los demás con sus respuestas. */
@Component({
  selector: 'app-foro-juego',
  standalone: true,
  imports: [TPipe, DatePipe, IonSpinner],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './foro-juego.component.html',
  styleUrls: ['./foro-juego.component.scss'],
})
export class ForoJuegoComponent implements OnInit {
  readonly game = input.required<Game>();

  private readonly foro = inject(ForoService);
  private readonly auth = inject(AuthService);
  private readonly alertas = inject(AlertController);
  private readonly toasts = inject(ToastController);
  protected readonly api = inject(ApiService);

  protected readonly TEXTO_MAX = TEXTO_MAX;
  protected readonly PUNTAJES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  protected readonly datos = signal<ForoJuego | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly ocupado = signal(false);
  protected readonly pagina = signal(1);
  /** el formulario de tu reseña está abierto */
  protected readonly escribiendo = signal(false);
  protected readonly puntaje = signal(0);
  protected readonly texto = signal('');
  /** reseña a la que se está respondiendo */
  protected readonly respondiendo = signal<string | null>(null);

  protected readonly puedeEscribir = computed(() => !this.auth.esDemo());
  protected readonly paginas = computed(() => {
    const d = this.datos();
    return d ? Math.max(1, Math.ceil(d.cantidad / d.porPagina)) : 1;
  });

  ngOnInit(): void {
    if (this.api.configurada) void this.cargar();
  }

  protected async cargar(pagina = this.pagina()): Promise<void> {
    this.error.set(null);
    try {
      this.datos.set(await this.foro.delJuego(this.game().k, pagina));
      this.pagina.set(pagina);
    } catch (e) {
      this.error.set(mensajeDe(e));
    }
  }

  protected abrirFormulario(): void {
    const mia = this.datos()?.mia;
    this.puntaje.set(mia?.puntaje ?? 0);
    this.texto.set(mia?.texto ?? '');
    this.escribiendo.set(true);
  }

  protected guardar(): Promise<void> {
    const texto = this.texto().trim();
    if (!this.puntaje()) return this.falta('Elegí un puntaje del 1 al 10.');
    if (!texto) return this.falta('Escribí tu reseña.');
    const mia = this.datos()?.mia;
    return this.hacer(async () => {
      if (mia) await this.foro.editar(mia.id, texto, this.puntaje());
      else await this.foro.resenar(this.game().k, this.puntaje(), texto);
      this.escribiendo.set(false);
    }, mia ? 'Reseña actualizada.' : '¡Gracias! Tu reseña ya está publicada.');
  }

  protected responder(id: string, campo: HTMLTextAreaElement): Promise<void> {
    const texto = campo.value.trim();
    if (!texto) return this.falta('Escribí tu respuesta.');
    return this.hacer(async () => {
      await this.foro.responder(id, texto);
      this.respondiendo.set(null);
    }, 'Respuesta publicada.');
  }

  protected async borrar(p: Pick<Publicacion, 'id'>, esResena: boolean): Promise<void> {
    const mensaje = esResena ? t('Se borran también sus respuestas. No se puede deshacer.') : t('No se puede deshacer.');
    if (!(await confirmar(this.alertas, t('¿Borrar?'), mensaje, t('Borrar')))) return;
    await this.hacer(() => this.foro.borrar(p.id), 'Borrado.');
  }

  protected async reportar(p: Publicacion): Promise<void> {
    const motivo = await pedirTexto(this.alertas, {
      titulo: t('Reportar'), mensaje: t('Un administrador lo va a revisar.'), placeholder: t('¿Qué tiene de malo?'), accion: t('Reportar'),
    });
    if (motivo) await this.hacer(() => this.foro.reportar(p.id, motivo), 'Gracias: lo va a revisar un administrador.');
  }

  /** Una escritura por vez; lo escrito queda en pantalla si falla. */
  private async hacer(accion: () => Promise<unknown>, listo: string): Promise<void> {
    if (this.ocupado()) return;
    this.ocupado.set(true);
    try {
      await accion();
      await this.cargar();
      await avisar(this.toasts, listo);
    } catch (e) {
      await avisar(this.toasts, mensajeDe(e), { error: true });
    } finally {
      this.ocupado.set(false);
    }
  }

  private falta(mensaje: string): Promise<void> {
    return avisar(this.toasts, mensaje, { error: true });
  }
}
