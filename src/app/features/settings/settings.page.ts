import { DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import {
  IonButton, IonContent, IonIcon, IonSpinner, NavController, ToastController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { documentTextOutline, downloadOutline, folderOpenOutline, gridOutline } from 'ionicons/icons';
import { ApiService } from '../../core/api/api.service';
import { AuthService } from '../../core/auth.service';
import { BackupService } from '../../core/backup.service';
import { BarcodeService } from '../../core/barcode.service';
import { CatalogService } from '../../core/catalog.service';
import { CollectionService } from '../../core/collection.service';
import { MonedaService, TIPOS_DOLAR } from '../../core/moneda.service';
import { ApkUpdateService } from '../../core/apk-update.service';
import { PsnService, TextoSyncPsn } from '../../core/psn.service';
import { ThemeService } from '../../core/theme.service';
import { LIMITE, errorNombre, errorNpsso, extraerNpsso, normalizarNombre, passwordOk } from '../../core/validacion';
import { VERSION } from '../../core/version';
import { WishlistService } from '../../core/wishlist.service';
import { XMB_AZUL, XMB_MESES, XmbColor, colorXmb } from '../../core/xmb-palette';
import { avisar } from '../../shared/ps3/aviso';
import { PsBtnComponent } from '../../shared/ps3/ps-btn.component';
import { XmbIconComponent } from '../../shared/ps3/xmb-icon.component';
import { RouterLink } from '@angular/router';
import { CompartirCardComponent } from './compartir-card.component';
import { TPipe, elegirIdioma, idioma, t } from '../../core/i18n';

/** Lo que es de este dispositivo y no de la cuenta: sobrevive a borrar la cuenta. */
const PREFERENCIAS = [
  'ps3_fondo_v1', 'ps3_onda_v1', 'ps3_moneda_v1', 'ps3_cotizacion_v1', 'ps3_dolar_tipo_v1', 'ps3_dolares_v1', 'ps3_modo_v1', 'ps3_idioma_v1',
  'ps3_escaner_modo_v1', 'ps3_mios_vista_v1',
];

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [TPipe, RouterLink, CompartirCardComponent, DecimalPipe, DatePipe, IonContent, IonButton, IonIcon, IonSpinner, PsBtnComponent, XmbIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './settings.page.html',
  styleUrls: ['./settings.page.scss'],
})
export class SettingsPage {
  protected readonly api = inject(ApiService);
  protected readonly auth = inject(AuthService);
  protected readonly collection = inject(CollectionService);
  protected readonly catalog = inject(CatalogService);
  protected readonly backup = inject(BackupService);
  protected readonly wishlist = inject(WishlistService);
  protected readonly theme = inject(ThemeService);
  protected readonly moneda = inject(MonedaService);
  protected readonly TIPOS_DOLAR = TIPOS_DOLAR;
  protected readonly apk = inject(ApkUpdateService);
  private readonly psn = inject(PsnService);
  protected readonly version = VERSION;
  protected readonly idioma = idioma;
  protected readonly elegirIdioma = elegirIdioma;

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

  protected readonly busy = signal(false);
  protected readonly psnMsg = signal<string | null>(null);
  protected readonly psnErr = signal<string | null>(null);
  protected readonly cuentaMsg = signal<string | null>(null);
  protected readonly cuentaErr = signal<string | null>(null);
  protected readonly cotizacionErr = signal<string | null>(null);

  protected guardarCotizacion(input: HTMLInputElement): void {
    this.cotizacionErr.set(this.moneda.fijarCotizacion(input.value));
  }

  protected async guardarNombre(nombreEl: HTMLInputElement, apellidoEl: HTMLInputElement): Promise<void> {
    this.cuentaMsg.set(null);
    const nombre = normalizarNombre(nombreEl.value);
    const apellido = normalizarNombre(apellidoEl.value);
    const error = errorNombre(nombre, 'nombre') ?? errorNombre(apellido, 'apellido');
    this.cuentaErr.set(error);
    if (error) return;
    this.busy.set(true);
    const err = await this.auth.updateName(nombre, apellido);
    this.busy.set(false);
    this.cuentaErr.set(err);
    if (!err) this.cuentaMsg.set('✓ Nombre actualizado.');
  }

  protected async cambiarPassword(actualEl: HTMLInputElement, nuevaEl: HTMLInputElement): Promise<void> {
    this.cuentaMsg.set(null);
    if (!passwordOk(nuevaEl.value)) {
      this.cuentaErr.set('La contraseña nueva: de 8 a 72 caracteres, con al menos 4 letras, 2 números y 1 símbolo.');
      return;
    }
    this.busy.set(true);
    const err = await this.auth.changePassword(actualEl.value, nuevaEl.value);
    this.busy.set(false);
    this.cuentaErr.set(err);
    if (!err) {
      actualEl.value = '';
      nuevaEl.value = '';
      this.cuentaMsg.set('✓ Contraseña cambiada.');
    }
  }

  protected async borrarCuenta(passEl: HTMLInputElement, confirmaEl: HTMLInputElement): Promise<void> {
    this.cuentaMsg.set(null);
    if (confirmaEl.value.trim().toUpperCase() !== 'BORRAR') {
      this.cuentaErr.set('Para confirmar, escribí BORRAR.');
      return;
    }
    this.busy.set(true);
    const err = await this.auth.deleteAccount(passEl.value);
    this.busy.set(false);
    if (err) {
      this.cuentaErr.set(err);
      return;
    }
    // la copia local era de esa cuenta: se va también (quedan tema, idioma y moneda)
    try {
      Object.keys(localStorage)
        .filter((k) => k.startsWith('ps3_') && !PREFERENCIAS.includes(k))
        .forEach((k) => localStorage.removeItem(k));
    } catch {
      // sin almacenamiento: no había copia
    }
    await this.dismissAllOverlays();
    await this.navCtrl.navigateRoot('/entrar', { animated: false });
    await this.toast('Tu cuenta y todos sus datos se borraron.');
  }

  constructor() {
    addIcons({ documentTextOutline, downloadOutline, folderOpenOutline, gridOutline });
    void this.catalog.load(); // para exportar CSV desde esta vista
  }

  /** sin sesión (por ejemplo, venció): a la portada, que tiene las validaciones */
  protected irAEntrar(): void {
    void this.navCtrl.navigateRoot('/entrar', { animated: false });
  }

  /** Guarda el token npsso de PSN en el perfil (#24). */
  protected async savePsn(input: HTMLInputElement): Promise<void> {
    this.psnMsg.set(null);
    this.psnErr.set(null);
    if (!input.value.trim()) {
      this.psnErr.set('Pegá el token primero (o usá «Desvincular»).');
      return;
    }
    const error = errorNpsso(input.value);
    if (error) {
      this.psnErr.set(error);
      return;
    }
    // se guarda solo el token, aunque se haya pegado la respuesta entera de Sony
    const token = extraerNpsso(input.value);
    this.busy.set(true);
    const err = await this.auth.updatePsnToken(token);
    if (err) {
      this.busy.set(false);
      this.psnErr.set(err);
      return;
    }
    // el token no se vuelve a mostrar: queda en el servidor
    input.value = '';
    // Token nuevo (puede ser otra cuenta PSN): se sincroniza ya, así solo
    // quedan los datos de la cuenta vinculada. No agrega juegos a Míos: eso
    // sigue siendo el botón «Importar juegos de mi PSN».
    this.psnMsg.set('Token guardado. Sincronizando con tu cuenta PSN…');
    try {
      await this.catalog.load();
      const r = await this.psn.importAll(this.catalog.games(), { agregarAMios: false });
      this.psnMsg.set(TextoSyncPsn.resumen(r));
    } catch (e) {
      this.psnMsg.set(null);
      this.psnErr.set(t('Token guardado, pero no se pudo sincronizar: {0}', t(e instanceof Error ? e.message : String(e))));
    } finally {
      this.busy.set(false);
    }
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

  protected importFile(ev: Event, kind: 'json' | 'csv'): void {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    // el selector filtra por extensión, pero se puede elegir «todos los
    // archivos»: uno ajeno o enorme colgaba la pestaña al leerlo
    const extension = kind === 'json' ? /\.json$/i : /\.csv$/i;
    if (!extension.test(file.name) || file.size > LIMITE.respaldoBytes) {
      input.value = '';
      void this.toast(
        file.size > LIMITE.respaldoBytes
          ? 'Ese archivo es demasiado grande para ser un respaldo (máx. 5 MB).'
          : t('Elegí un archivo .{0} exportado desde la app.', kind),
        true,
      );
      return;
    }
    file.text().then(async (text) => {
      try {
        if (kind === 'json') {
          const s = this.backup.import(text);
          await this.toast(
            t('Importado: {0} ediciones, {1} en wishlist, {2} códigos, {3} juegos con horas.', s.owned, s.wishlist, s.barcodes, s.horas),
          );
        } else {
          const n = this.collection.importCsv(text);
          await this.toast(t('Importado: tu colección quedó con {0} ediciones marcadas.', n));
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
    void this.collection.exportCsv(this.catalog.games());
  }

  private toast(message: string, error = false): Promise<void> {
    return avisar(this.toastCtrl, message, { duracion: 3500, error });
  }
}
