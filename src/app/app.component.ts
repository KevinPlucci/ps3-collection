import { Component, effect, inject, ChangeDetectionStrategy } from '@angular/core';
import { Router } from '@angular/router';
import { SwUpdate } from '@angular/service-worker';
import { IonApp, IonRouterOutlet, ToastController } from '@ionic/angular';
import { t } from './core/i18n';
import { AuthService } from './core/auth.service';
import { BarcodeService } from './core/barcode.service';
import { ApkUpdateService } from './core/apk-update.service';
import { CatalogService } from './core/catalog.service';
import { ChecklistService } from './core/checklist.service';
import { CollectionService } from './core/collection.service';
import { DetallesCopiaService } from './core/detalles-copia.service';
import { HorasService } from './core/horas.service';
import { PreciosPagadosService } from './core/precios-pagados.service';
import { PsnService } from './core/psn.service';
import { WishlistService } from './core/wishlist.service';
import { XmbWaveComponent } from './shared/ps3/xmb-wave.component';

@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonApp, IonRouterOutlet, XmbWaveComponent],
})
export class AppComponent {
  constructor() {
    const catalog = inject(CatalogService);
    // app de Android: avisa si hay una APK más nueva publicada
    inject(ApkUpdateService).iniciar();

    // Instanciar acá (root) los servicios ligados a la cuenta, en vez de
    // dejar que cada uno se construya recién cuando una pantalla los inyecta:
    // si no, cambiar de cuenta y visitar solo "Míos" (que usa CollectionService)
    // nunca dispara la limpieza de WishlistService/BarcodeService, y sus datos
    // de la cuenta anterior quedan pegados hasta que el usuario visita esa
    // pantalla en particular. Con esto, el aislamiento por cuenta corre
    // siempre, apenas arranca la app.
    inject(CollectionService);
    inject(WishlistService);
    inject(BarcodeService);
    inject(ChecklistService);
    inject(PsnService);
    inject(PreciosPagadosService);
    inject(DetallesCopiaService);
    inject(HorasService);

    // la sesión se cerró sola (venció, o se cerró en otra pestaña): al login
    const auth = inject(AuthService);
    const router = inject(Router);
    let habiaSesion = false;
    effect(() => {
      const hay = !!auth.user();
      if (habiaSesion && !hay && router.url.startsWith('/tabs')) void router.navigateByUrl('/entrar');
      habiaSesion = hay;
    });


    // PWA: cuando hay versión nueva deployada — sin esto el service worker
    // sigue mostrando la app vieja hasta un doble refresh. Recién abierta, se
    // recarga sola (no hay nada que perder); con la app en uso se avisa y
    // actualiza el usuario: recargar en medio de un escaneo o de un precio
    // que estaba escribiendo le hacía perder lo que estaba haciendo.
    const swu = inject(SwUpdate);
    const toastCtrl = inject(ToastController);
    const arranque = Date.now();
    let avisada = false;
    if (swu.isEnabled) {
      swu.versionUpdates.subscribe((ev) => {
        if (ev.type !== 'VERSION_READY') return;
        if (Date.now() - arranque < 8000) {
          document.location.reload();
          return;
        }
        if (avisada) return;
        avisada = true;
        void toastCtrl.create({
          message: t('Hay una versión nueva de la app.'),
          position: 'bottom',
          buttons: [{ text: t('Actualizar'), handler: () => document.location.reload() }, { text: t('Después'), role: 'cancel' }],
        }).then((toast) => toast.present());
      });
      // el SW ya no puede servir archivos de la versión en uso (p. ej. un
      // chunk que el deploy borró y no estaba en caché): seguir así solo
      // produce pantallas rotas, recargar toma la versión nueva
      swu.unrecoverable.subscribe(() => document.location.reload());
      // Buscar versión nueva apenas arranca y al volver a la pestaña: si el
      // usuario deja la app abierta días, sus chunks quedan viejos y las
      // pantallas que todavía no abrió fallan al cargar.
      void swu.checkForUpdate();
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') void swu.checkForUpdate();
      });
    }

    // ganchos de testing headless:
    //   ?testTab=X navega directo a esa tab
    const search = (window as { __initialSearch?: string }).__initialSearch ?? '';
    const params = new URLSearchParams(search);
    const tab = params.get('testTab');
    if (tab) void router.navigateByUrl(`/tabs/${tab}`);
  }
}
