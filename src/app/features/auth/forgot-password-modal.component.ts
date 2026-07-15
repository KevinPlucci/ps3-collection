import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  IonButton, IonButtons, IonContent, IonHeader, IonInput, IonSpinner, IonTitle, IonToolbar,
  ModalController,
} from '@ionic/angular/standalone';
import { AuthService } from '../../core/auth.service';

/** Modal dedicado de recuperación de contraseña (separado del formulario de login). */
@Component({
  selector: 'app-forgot-password-modal',
  standalone: true,
  imports: [
    FormsModule, IonHeader, IonToolbar, IonTitle, IonButtons, IonButton, IonContent,
    IonInput, IonSpinner,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-title>Recuperar contraseña</ion-title>
        <ion-buttons slot="end">
          <ion-button (click)="close()">Cerrar</ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      @if (sent()) {
        <div class="done">
          <p class="big">📩</p>
          <p>Te mandamos un correo a <b>{{ email }}</b> con el link para elegir una contraseña nueva.</p>
          <p class="muted">Si no lo ves en unos minutos, revisá spam.</p>
          <ion-button expand="block" (click)="close()">Entendido</ion-button>
        </div>
      } @else {
        <p class="muted">
          Escribí el email de tu cuenta y te mandamos un link para definir una
          contraseña nueva.
        </p>
        <form (ngSubmit)="send()">
          <ion-input label="Email" labelPlacement="stacked" type="email" autocomplete="email"
                     [(ngModel)]="email" name="email" placeholder="tu@email.com" />
          @if (error()) { <p class="error">{{ error() }}</p> }
          <ion-button expand="block" type="submit" [disabled]="busy() || !email.trim()">
            @if (busy()) { <ion-spinner name="dots" /> } @else { Enviar link }
          </ion-button>
        </form>
      }
    </ion-content>
  `,
  styles: [`
    .muted { color: var(--ion-color-medium); font-size: .85rem; line-height: 1.55; margin-bottom: 14px; }
    .error { color: var(--ion-color-danger); font-size: .82rem; }
    ion-input {
      margin-bottom: 12px;
      --background: var(--app-chip);
      --padding-start: 12px;
      --padding-end: 12px;
      border: 1px solid var(--app-border);
      border-radius: 10px;
    }
    .done { text-align: center; padding: 20px 8px; }
    .done .big { font-size: 2.4rem; margin: 0 0 8px; }
    .done p { line-height: 1.6; }
    .done ion-button { margin-top: 16px; }
  `],
})
export class ForgotPasswordModalComponent {
  private readonly auth = inject(AuthService);
  private readonly modalCtrl = inject(ModalController);

  protected email = '';
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly sent = signal(false);

  protected async send(): Promise<void> {
    this.error.set(null);
    this.busy.set(true);
    const result = await this.auth.resetPassword(this.email.trim());
    this.busy.set(false);
    if (result) this.error.set(result);
    else this.sent.set(true);
  }

  protected close(): void {
    this.modalCtrl.dismiss();
  }
}
