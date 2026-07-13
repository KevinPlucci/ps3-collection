import { ChangeDetectionStrategy, Component, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { IonButton, IonContent, IonInput, IonSpinner } from '@ionic/angular/standalone';
import { AuthService } from '../../core/auth.service';

type Mode = 'login' | 'register';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [FormsModule, IonContent, IonInput, IonButton, IonSpinner],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './login.page.html',
  styleUrls: ['./login.page.scss'],
})
export class LoginPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly mode = signal<Mode>('login');
  protected email = '';
  protected password = '';
  protected password2 = '';
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);

  constructor() {
    // si ya hay sesión (o llega por el login), directo al catálogo
    effect(() => {
      if (this.auth.user()) void this.router.navigateByUrl('/tabs/catalogo');
    });
  }

  protected switchMode(m: Mode): void {
    this.mode.set(m);
    this.error.set(null);
    this.notice.set(null);
  }

  protected async submit(): Promise<void> {
    this.error.set(null);
    this.notice.set(null);
    if (this.mode() === 'register' && this.password !== this.password2) {
      this.error.set('Las contraseñas no coinciden.');
      return;
    }
    this.busy.set(true);
    const result = this.mode() === 'login'
      ? await this.auth.signIn(this.email.trim(), this.password)
      : await this.auth.signUp(this.email.trim(), this.password);
    this.busy.set(false);
    if (result === 'CONFIRM_EMAIL') {
      this.notice.set('¡Cuenta creada! Revisá tu correo y confirmá el email; después iniciá sesión acá.');
      this.mode.set('login');
    } else if (result) {
      this.error.set(result);
    }
    // si salió bien, el effect del constructor redirige solo
  }

  protected async google(): Promise<void> {
    this.busy.set(true);
    const result = await this.auth.signInWithGoogle();
    this.busy.set(false);
    if (result) this.error.set(result);
  }
}
