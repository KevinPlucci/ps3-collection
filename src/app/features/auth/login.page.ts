import { ChangeDetectionStrategy, Component, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  IonButton, IonContent, IonIcon, IonInput, IonSpinner, ToastController,
} from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import { logoFacebook, logoGithub, logoGoogle, personCircleOutline } from 'ionicons/icons';
import { AuthService, OAuthProvider, RecentUser } from '../../core/auth.service';

type Mode = 'login' | 'register';

/** Reglas de contraseña del ticket #5: 8+ caracteres, 4+ letras, 2+ números, 1+ especial. */
export interface PassRules {
  len: boolean;
  letters: boolean;
  digits: boolean;
  special: boolean;
}

const NAME_RE = /^[\p{L}][\p{L}\s'’-]*$/u;

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [FormsModule, IonContent, IonInput, IonButton, IonSpinner, IonIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './login.page.html',
  styleUrls: ['./login.page.scss'],
})
export class LoginPage {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly toastCtrl = inject(ToastController);

  protected readonly mode = signal<Mode>('login');
  protected email = '';
  protected password = '';
  protected password2 = '';
  protected firstName = '';
  protected lastName = '';
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);
  protected readonly fabOpen = signal(false);
  protected readonly recent: RecentUser[] = this.auth.recentUsers();

  constructor() {
    addIcons({ logoGoogle, logoGithub, logoFacebook, personCircleOutline });
    // gancho de testing visual: ?testRegister=1 abre en modo Crear cuenta
    const search = (window as { __initialSearch?: string }).__initialSearch ?? '';
    if (new URLSearchParams(search).has('testRegister')) {
      this.mode.set('register');
      this.password = 'abc12345!';
      this.password2 = 'abc12345!';
    }
    // si ya hay sesión, directo al catálogo — salvo que venga a recuperar contraseña
    effect(() => {
      if (this.auth.user() && !this.auth.recovering()) {
        void this.router.navigateByUrl('/tabs/catalogo');
      }
    });
  }

  // ---------- validaciones (#5) ----------

  protected nameOk(v: string): boolean {
    return NAME_RE.test(v.trim());
  }

  protected get passRules(): PassRules {
    const p = this.password;
    return {
      len: p.length >= 8,
      letters: (p.match(/\p{L}/gu) ?? []).length >= 4,
      digits: (p.match(/\d/g) ?? []).length >= 2,
      special: /[^\p{L}\d\s]/u.test(p),
    };
  }

  protected get passOk(): boolean {
    const r = this.passRules;
    return r.len && r.letters && r.digits && r.special;
  }

  protected get formOk(): boolean {
    if (!this.email.trim() || !this.password) return false;
    if (this.mode() === 'login') return true;
    return (
      this.nameOk(this.firstName) &&
      this.nameOk(this.lastName) &&
      this.passOk &&
      this.password === this.password2
    );
  }

  // ---------- acciones ----------

  protected switchMode(m: Mode): void {
    this.mode.set(m);
    this.error.set(null);
    this.notice.set(null);
  }

  protected async submit(): Promise<void> {
    this.error.set(null);
    this.notice.set(null);

    if (this.mode() === 'register') {
      if (!this.nameOk(this.firstName)) return this.error.set('El nombre solo puede tener letras.');
      if (!this.nameOk(this.lastName)) return this.error.set('El apellido solo puede tener letras.');
      if (!this.passOk) return this.error.set('La contraseña no cumple todos los requisitos.');
      if (this.password !== this.password2) return this.error.set('Las contraseñas no coinciden.');
    }

    this.busy.set(true);
    const result = this.mode() === 'login'
      ? await this.auth.signIn(this.email.trim(), this.password)
      : await this.auth.signUp(this.email.trim(), this.password, {
          first_name: this.firstName.trim(),
          last_name: this.lastName.trim(),
        });
    this.busy.set(false);

    if (result === 'CONFIRM_EMAIL') {
      this.notice.set('¡Cuenta creada! Revisá tu correo y confirmá el email; después iniciá sesión acá.');
      this.mode.set('login');
    } else if (result) {
      this.error.set(result);
    } else {
      // bienvenida con nombre (#4) — el effect redirige; el toast es global y sobrevive
      const name = this.auth.firstName();
      await this.toast(name ? `¡Bienvenido, ${name}! 🎮` : '¡Bienvenido! 🎮');
    }
  }

  protected async provider(p: OAuthProvider): Promise<void> {
    this.busy.set(true);
    const result = await this.auth.signInWithProvider(p);
    this.busy.set(false);
    if (result) this.error.set(result);
  }

  protected async forgot(): Promise<void> {
    this.error.set(null);
    if (!this.email.trim()) {
      this.error.set('Escribí tu email arriba y volvé a tocar «¿Olvidaste tu contraseña?».');
      return;
    }
    this.busy.set(true);
    const result = await this.auth.resetPassword(this.email.trim());
    this.busy.set(false);
    if (result) this.error.set(result);
    else this.notice.set('Te mandamos un correo con el link para recuperar la contraseña.');
  }

  /** define la contraseña nueva al volver del link de recuperación (#2) */
  protected async saveNewPassword(): Promise<void> {
    this.error.set(null);
    if (!this.passOk) return this.error.set('La contraseña no cumple todos los requisitos.');
    if (this.password !== this.password2) return this.error.set('Las contraseñas no coinciden.');
    this.busy.set(true);
    const result = await this.auth.updatePassword(this.password);
    this.busy.set(false);
    if (result) this.error.set(result);
    else {
      await this.toast('Contraseña actualizada ✔');
      void this.router.navigateByUrl('/tabs/catalogo');
    }
  }

  // ---------- acceso rápido (#9) ----------

  protected async demo(): Promise<void> {
    this.fabOpen.set(false);
    this.busy.set(true);
    const result = await this.auth.signInAnonymously();
    this.busy.set(false);
    if (result) this.error.set(result);
    else await this.toast('Sesión de prueba iniciada: explorá tranquilo 🎮');
  }

  protected useRecent(u: RecentUser): void {
    this.fabOpen.set(false);
    this.mode.set('login');
    this.email = u.email;
    this.notice.set(u.name ? `Hola de nuevo, ${u.name} — solo falta tu contraseña.` : null);
  }

  protected initials(u: RecentUser): string {
    return (u.name?.[0] ?? u.email[0]).toUpperCase();
  }

  private async toast(message: string): Promise<void> {
    const t = await this.toastCtrl.create({ message, duration: 3000, position: 'top', color: 'success' });
    await t.present();
  }
}
