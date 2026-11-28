import { ChangeDetectionStrategy, Component, OnInit, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  IonButton, IonContent, IonIcon, IonInput, IonSpinner, ModalController, NavController,
  ToastController,
} from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import { logoFacebook, logoGithub, logoGoogle, personCircleOutline } from 'ionicons/icons';
import { AuthService, OAuthProvider, RecentUser } from '../../core/auth.service';
import { SupabaseService } from '../../core/supabase.service';
import {
  LIMITE, PassRules, errorEmail, errorNombre, errorNpsso, extraerNpsso, normalizarEmail, normalizarNombre,
  passwordOk, reglasPassword,
} from '../../core/validacion';
import { avisar } from '../../shared/ps3/aviso';
import { Ps3ConsoleComponent } from '../../shared/ps3/ps3-console.component';
import { PsBtnComponent } from '../../shared/ps3/ps-btn.component';
import { XmbIconComponent } from '../../shared/ps3/xmb-icon.component';
import { ForgotPasswordModalComponent } from './forgot-password-modal.component';
import { TPipe, t } from '../../core/i18n';

type Mode = 'login' | 'register';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [TPipe, 
    FormsModule, IonContent, IonInput, IonButton, IonSpinner, IonIcon,
    Ps3ConsoleComponent, PsBtnComponent, XmbIconComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './login.page.html',
  styleUrls: ['./login.page.scss'],
})
export class LoginPage implements OnInit {
  protected readonly auth = inject(AuthService);
  protected readonly supabase = inject(SupabaseService);
  private readonly navCtrl = inject(NavController);
  private readonly toastCtrl = inject(ToastController);
  private readonly modalCtrl = inject(ModalController);

  protected readonly mode = signal<Mode>('login');
  protected email = '';
  protected password = '';
  protected password2 = '';
  protected firstName = '';
  protected lastName = '';
  /** token npsso de PSN, opcional en el registro (#24) */
  protected psnToken = '';
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);
  protected readonly fabOpen = signal(false);
  /** #8: últimos 2 usuarios de esta PC — signal para que se actualice si cambian
   *  sin depender de que Angular recree el componente. */
  protected readonly recent = signal<RecentUser[]>([]);

  constructor() {
    addIcons({ logoGoogle, logoGithub, logoFacebook, personCircleOutline });
    // gancho de testing visual: ?testRegister=1 abre en modo Crear cuenta
    const search = (window as { __initialSearch?: string }).__initialSearch ?? '';
    if (new URLSearchParams(search).has('testRegister')) {
      this.mode.set('register');
      this.password = 'abcd1234!';
      this.password2 = 'abcd1234!';
    }
    // si ya hay sesión, directo al catálogo — salvo que venga a recuperar contraseña
    effect(() => {
      if (this.auth.user() && !this.auth.recovering()) {
        // sin animación: evita la superposición de páginas transparentes (XMB)
        void this.navCtrl.navigateRoot('/tabs/catalogo', { animated: false });
      }
    });
  }

  ngOnInit(): void {
    this.recent.set(this.auth.recentUsers());
    // gancho de testing visual: ?testForgot=1 abre el modal de recuperación
    const search = (window as { __initialSearch?: string }).__initialSearch ?? '';
    if (new URLSearchParams(search).has('testForgot')) {
      void this.forgot();
    }
  }

  // ---------- validaciones (#5) ----------
  // Las reglas viven en core/validacion.ts (con tests). El error de un campo
  // aparece recién al salir de él o al intentar enviar: no mientras se escribe.

  protected readonly LIMITE = LIMITE;
  private readonly tocados = signal<ReadonlySet<string>>(new Set());

  protected tocar(...campos: string[]): void {
    this.tocados.update((s) => new Set([...s, ...campos]));
  }

  /** el error del campo, solo si ya se lo tocó */
  protected mostrar(campo: string, error: string | null): string | null {
    return this.tocados().has(campo) ? error : null;
  }

  protected get emailError(): string | null {
    return errorEmail(this.email);
  }

  protected get firstNameError(): string | null {
    return errorNombre(this.firstName, 'nombre');
  }

  protected get lastNameError(): string | null {
    return errorNombre(this.lastName, 'apellido');
  }

  /** el token es opcional: vacío está bien */
  protected get psnError(): string | null {
    return this.psnToken.trim() ? errorNpsso(this.psnToken) : null;
  }

  protected get passRules(): PassRules {
    return reglasPassword(this.password);
  }

  protected get passOk(): boolean {
    return passwordOk(this.password);
  }

  protected get formOk(): boolean {
    return !this.primerError();
  }

  /** primer problema del formulario, para mostrarlo arriba del botón */
  private primerError(): string | null {
    if (this.emailError) return this.emailError;
    if (this.mode() === 'login') {
      if (!this.password) return 'Escribí tu contraseña.';
      if (this.password.length > LIMITE.passwordMax) return 'Esa contraseña es demasiado larga.';
      return null;
    }
    if (this.firstNameError) return 'Nombre: ' + this.firstNameError;
    if (this.lastNameError) return 'Apellido: ' + this.lastNameError;
    if (!this.passOk) return 'La contraseña no cumple todos los requisitos.';
    if (this.password !== this.password2) return 'Las contraseñas no coinciden.';
    if (this.psnError) return 'Token PSN: ' + this.psnError;
    return null;
  }

  // ---------- acciones ----------

  protected switchMode(m: Mode): void {
    this.mode.set(m);
    this.error.set(null);
    this.notice.set(null);
    this.tocados.set(new Set());
  }

  protected async submit(): Promise<void> {
    this.error.set(null);
    this.notice.set(null);
    this.tocar('email', 'nombre', 'apellido', 'psn');
    const problema = this.primerError();
    if (problema) return this.error.set(problema);

    // lo que viaja a Supabase va normalizado: email en minúsculas y sin
    // espacios, nombres sin espacios de más y el token solo (sin comillas)
    const email = normalizarEmail(this.email);
    this.busy.set(true);
    const result = this.mode() === 'login'
      ? await this.auth.signIn(email, this.password)
      : await this.auth.signUp(email, this.password, {
          first_name: normalizarNombre(this.firstName),
          last_name: normalizarNombre(this.lastName),
          ...(this.psnToken.trim() ? { psn_npsso: extraerNpsso(this.psnToken) } : {}),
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
      await this.toast(name ? t('¡Bienvenido, {0}!', name) : '¡Bienvenido!');
    }
  }

  private static readonly PROVIDER_LABEL: Record<OAuthProvider, string> = {
    google: 'Google', github: 'GitHub', facebook: 'Facebook',
  };

  /** false hasta confirmar con Supabase que el proveedor está habilitado. */
  protected providerReady(p: OAuthProvider): boolean {
    return this.supabase.enabledProviders().has(p);
  }

  protected async provider(p: OAuthProvider): Promise<void> {
    this.error.set(null);
    if (this.supabase.authSettingsLoaded() && !this.providerReady(p)) {
      this.error.set(
        t('El acceso con {0} todavía no está habilitado (falta configurarlo en Supabase → Authentication → Providers).', LoginPage.PROVIDER_LABEL[p]),
      );
      return;
    }
    this.busy.set(true);
    const result = await this.auth.signInWithProvider(p);
    this.busy.set(false);
    if (result) this.error.set(result);
  }

  /** #2: modal dedicado, ya no un flujo inline dentro del propio formulario */
  protected async forgot(): Promise<void> {
    const modal = await this.modalCtrl.create({
      component: ForgotPasswordModalComponent, cssClass: 'ps3-dialogo-chico',
    });
    await modal.present();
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
      await this.toast('Contraseña actualizada');
      void this.navCtrl.navigateRoot('/tabs/catalogo', { animated: false });
    }
  }

  // ---------- acceso rápido (#9) ----------

  protected async demo(): Promise<void> {
    this.fabOpen.set(false);
    this.error.set(null);
    this.busy.set(true);
    const result = await this.auth.signInDemo();
    this.busy.set(false);
    if (result) this.error.set(result);
    else await this.toast('Sesión de prueba iniciada: explorá tranquilo');
  }

  protected useRecent(u: RecentUser): void {
    this.fabOpen.set(false);
    this.mode.set('login');
    this.email = u.email;
    this.notice.set(u.name ? t('Hola de nuevo, {0} — solo falta tu contraseña.', u.name) : null);
  }

  protected initials(u: RecentUser): string {
    return (u.name?.[0] ?? u.email[0]).toUpperCase();
  }

  private toast(message: string): Promise<void> {
    return avisar(this.toastCtrl, message);
  }
}
