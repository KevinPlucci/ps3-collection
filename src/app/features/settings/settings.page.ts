import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  IonButton, IonContent, IonIcon, IonInput, IonSpinner, NavController, ToastController,
} from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import { documentTextOutline, downloadOutline, folderOpenOutline, gridOutline } from 'ionicons/icons';
import { AuthService } from '../../core/auth.service';
import { BackupService } from '../../core/backup.service';
import { BarcodeService } from '../../core/barcode.service';
import { CatalogService } from '../../core/catalog.service';
import { CollectionService } from '../../core/collection.service';
import { SupabaseService } from '../../core/supabase.service';
import { ThemeService } from '../../core/theme.service';
import { WishlistService } from '../../core/wishlist.service';
import { XMB_AZUL, XMB_MESES, XmbColor, colorXmb } from '../../core/xmb-palette';
import { avisar } from '../../shared/ps3/aviso';
import { XmbIconComponent } from '../../shared/ps3/xmb-icon.component';

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [FormsModule, DecimalPipe, IonContent, IonInput, IonButton, IonIcon, IonSpinner, XmbIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './settings.page.html',
  styleUrls: ['./settings.page.scss'],
})
export class SettingsPage {
  protected readonly supabase = inject(SupabaseService);
  protected readonly auth = inject(AuthService);
  protected readonly collection = inject(CollectionService);
  protected readonly catalog = inject(CatalogService);
  protected readonly backup = inject(BackupService);
  protected readonly wishlist = inject(WishlistService);
  protected readonly theme = inject(ThemeService);

  // ---------- tema del XMB ----------
  protected readonly meses = XMB_MESES;
  protected readonly azul = XMB_AZUL;
  protected readonly mesActual = colorXmb('mes', new Date());
  protected readonly nombresMes = [
    'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
    'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
  ];

  protected muestra(c: XmbColor): string {
    return `radial-gradient(circle at 50% 28%, ${c.claro} 0%, ${c.oscuro} 100%)`;
  }
  protected readonly barcodes = inject(BarcodeService);
  private readonly toastCtrl = inject(ToastController);
  private readonly navCtrl = inject(NavController);

  protected email = '';
  protected password = '';
  protected readonly busy = signal(false);
  protected readonly authError = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);
  protected readonly psnMsg = signal<string | null>(null);
  protected readonly psnErr = signal<string | null>(null);

  constructor() {
    addIcons({ documentTextOutline, downloadOutline, folderOpenOutline, gridOutline });
    void this.catalog.load(); // para exportar CSV desde esta vista
  }

  protected async signIn(): Promise<void> {
    await this.runAuth(() => this.auth.signIn(this.email.trim(), this.password));
  }

  protected async signUp(): Promise<void> {
    await this.runAuth(() => this.auth.signUp(this.email.trim(), this.password));
  }

  protected async signInWithGoogle(): Promise<void> {
    await this.runAuth(() => this.auth.signInWithGoogle());
  }

  /** Guarda el token npsso de PSN en el perfil (#24). */
  protected async savePsn(input: HTMLInputElement): Promise<void> {
    const token = input.value.trim();
    this.psnMsg.set(null);
    this.psnErr.set(null);
    if (!token) {
      this.psnErr.set('Pegá el token primero (o usá «Desvincular»).');
      return;
    }
    this.busy.set(true);
    const err = await this.auth.updatePsnToken(token);
    this.busy.set(false);
    if (err) this.psnErr.set(err);
    else this.psnMsg.set('Token guardado. Ya podés importar trofeos desde Míos.');
  }

  protected async clearPsn(input: HTMLInputElement): Promise<void> {
    this.psnMsg.set(null);
    this.psnErr.set(null);
    this.busy.set(true);
    const err = await this.auth.updatePsnToken('');
    this.busy.set(false);
    if (err) this.psnErr.set(err);
    else {
      input.value = '';
      this.psnMsg.set('Cuenta PSN desvinculada.');
    }
  }

  protected async signOut(): Promise<void> {
    await this.dismissAllOverlays(); // evita que quede un modal fantasma tras salir
    await this.auth.signOut();
    // navigateRoot SIN animación: reemplaza toda la pila de páginas de una.
    // Con navegación animada, la página saliente y el login se superponen
    // durante la transición, y como los fondos son transparentes (estética
    // XMB) se veían las dos pantallas mezcladas ("pantalla fantasma").
    await this.navCtrl.navigateRoot('/entrar', { animated: false });
    // al salir se borra la copia local (aislamiento por cuenta): lo que queda es la nube
    await this.toast('Sesión cerrada. Tu colección queda guardada en tu cuenta.');
  }

  /**
   * Cierra cualquier modal/alert/popover abierto. Los overlays de Ionic se
   * "portan" fuera del árbol del router, así que navegar (p. ej. al cerrar
   * sesión) no los desmonta solo — quedaban como pantalla fantasma encima
   * del login.
   */
  private async dismissAllOverlays(): Promise<void> {
    const selector = 'ion-modal, ion-alert, ion-action-sheet, ion-popover, ion-loading, ion-picker';
    const overlays = Array.from(document.querySelectorAll<HTMLElement & { dismiss?: () => Promise<unknown> }>(selector));
    await Promise.all(overlays.map((el) => el.dismiss?.().catch(() => undefined)));
  }

  private async runAuth(fn: () => Promise<string | null>): Promise<void> {
    this.busy.set(true);
    this.authError.set(null);
    this.notice.set(null);
    const result = await fn();
    this.busy.set(false);
    if (result === 'CONFIRM_EMAIL') {
      this.notice.set('Cuenta creada. Revisá tu correo y confirmá el email para poder iniciar sesión.');
    } else if (result) {
      this.authError.set(result);
    } else {
      this.password = '';
    }
  }

  protected importFile(ev: Event, kind: 'json' | 'csv'): void {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    file.text().then(async (text) => {
      try {
        if (kind === 'json') {
          const s = this.backup.import(text);
          await this.toast(
            `Importado: ${s.owned} ediciones, ${s.wishlist} en wishlist, ${s.barcodes} códigos.`,
          );
        } else {
          const n = this.collection.importCsv(text);
          await this.toast(`Importado: tu colección quedó con ${n} ediciones marcadas.`);
        }
      } catch {
        await this.toast(
          kind === 'json' ? 'El archivo no es un respaldo válido.' : 'No se encontraron marcas en ese CSV.',
          true,
        );
      }
      input.value = '';
    });
  }

  protected exportCsv(): void {
    this.collection.exportCsv(this.catalog.games());
  }

  private toast(message: string, error = false): Promise<void> {
    return avisar(this.toastCtrl, message, { duracion: 3500, error });
  }
}
