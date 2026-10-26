import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  IonButton, IonButtons, IonContent, IonHeader, IonInput, IonSpinner, IonTitle, IonToolbar,
  ModalController,
} from '@ionic/angular/standalone';
import { AuthService } from '../../core/auth.service';
import { PsBtnComponent } from '../../shared/ps3/ps-btn.component';
import { XmbIconComponent } from '../../shared/ps3/xmb-icon.component';

/** Modal dedicado de recuperación de contraseña (separado del formulario de login). */
@Component({
  selector: 'app-forgot-password-modal',
  standalone: true,
  imports: [
    FormsModule, IonHeader, IonToolbar, IonTitle, IonButtons, IonButton, IonContent,
    IonInput, IonSpinner, PsBtnComponent, XmbIconComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-title>Recuperar contraseña</ion-title>
        <ion-buttons slot="end">
          <ion-button class="volver" (click)="close()" aria-label="Volver">
            <app-ps-btn tipo="circulo" />Volver
          </ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      @if (sent()) {
        <div class="done">
          <app-xmb-icon class="big" nombre="usuario" />
          <p>Te mandamos un correo a <b>{{ email }}</b> con el link para elegir una contraseña nueva.</p>
          <p class="muted">Si no lo ves en unos minutos, revisá spam.</p>
          <ion-button expand="block" (click)="close()"><app-ps-btn tipo="cruz" /> Entendido</ion-button>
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
            @if (busy()) { <ion-spinner name="dots" /> } @else { <app-ps-btn tipo="cruz" /> Enviar link }
          </ion-button>
        </form>
      }
    </ion-content>
  `,
  styles: [`
    .muted { color: var(--ps3-texto-suave); font-size: .86rem; line-height: 1.55; margin-bottom: 14px; }
    .error { color: #ff8a8a; font-size: .82rem; }
    .done { text-align: center; padding: 20px 8px; }
    .done .big { width: 54px; height: 54px; margin-bottom: 8px; filter: drop-shadow(0 0 12px rgba(255, 255, 255, .5)); }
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
