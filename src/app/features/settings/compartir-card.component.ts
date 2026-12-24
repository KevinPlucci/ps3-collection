import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { AlertController, ToastController } from '@ionic/angular';
import { mensajeDe } from '../../core/api/api.service';
import { CompartirService } from '../../core/compartir.service';
import { compartirTexto } from '../../core/download';
import { TPipe, t } from '../../core/i18n';
import { confirmar } from '../../shared/dialogos';
import { avisar } from '../../shared/ps3/aviso';
import { XmbIconComponent } from '../../shared/ps3/xmb-icon.component';

/** Ajustes → el link público a la colección: prenderlo, mandarlo, cambiarlo y apagarlo. */
@Component({
  selector: 'app-compartir-card',
  standalone: true,
  imports: [TPipe, XmbIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="card">
      <h2 class="ps3-titulo"><app-xmb-icon nombre="comunidad" />{{ 'Compartir mi colección' | t }}</h2>
      <p class="muted">{{ 'Un link de solo lectura, sin cuenta. Muestra tu nombre, tus ediciones y su estado; nunca precios, fechas, notas ni tu email.' | t }}</p>
      @if (error()) { <p class="error" role="alert">{{ error() | t }}</p> }
      @if (link(); as url) {
        <input class="campo" name="linkCompartir" readonly [value]="url" [attr.aria-label]="'Link para compartir' | t" />
        <div class="acciones">
          <button type="button" class="pill principal" (click)="enviar(url)">{{ 'Compartir' | t }}</button>
          <button type="button" class="pill" [disabled]="ocupado()" (click)="renovar()">{{ 'Cambiar el link' | t }}</button>
          <button type="button" class="pill peligro" [disabled]="ocupado()" (click)="cambiar(false)">{{ 'Dejar de compartir' | t }}</button>
        </div>
      } @else {
        <button type="button" class="pill" [disabled]="ocupado()" (click)="cambiar(true)">{{ 'Crear el link' | t }}</button>
      }
    </section>
  `,
  styles: [`@use '../../../theme/panel'; .card { padding: 18px 20px; } .acciones { margin-top: 10px; }`],
})
export class CompartirCardComponent implements OnInit {
  private readonly compartir = inject(CompartirService);
  private readonly toasts = inject(ToastController);
  private readonly alertas = inject(AlertController);

  private readonly token = signal<string | null>(null);
  protected readonly link = computed(() => {
    const token = this.token();
    return token ? this.compartir.url(token) : null;
  });
  protected readonly ocupado = signal(true);
  protected readonly error = signal<string | null>(null);

  ngOnInit(): void {
    void this.pedir(() => this.compartir.estado());
  }

  protected cambiar(activo: boolean, renovar = false): Promise<void> {
    return this.pedir(() => this.compartir.cambiar(activo, renovar));
  }

  protected async renovar(): Promise<void> {
    if (await confirmar(this.alertas, t('Cambiar el link'), t('El link anterior deja de andar para quien lo tenga.'), t('Cambiar'))) await this.cambiar(true, true);
  }

  protected async enviar(url: string): Promise<void> {
    if ((await compartirTexto(t('Mi colección de PS3'), url)) === 'copiado') await avisar(this.toasts, 'Link copiado.');
  }

  private async pedir(accion: () => Promise<string | null>): Promise<void> {
    this.ocupado.set(true);
    try {
      this.token.set(await accion());
      this.error.set(null);
    } catch (e) {
      this.error.set(mensajeDe(e));
    } finally {
      this.ocupado.set(false);
    }
  }
}
