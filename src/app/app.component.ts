import { Component, effect, inject, ChangeDetectionStrategy } from '@angular/core';
import { Router } from '@angular/router';
import { SwUpdate } from '@angular/service-worker';
import { IonApp, IonRouterOutlet } from '@ionic/angular/standalone';
import { AuthService } from './core/auth.service';
import { BarcodeService } from './core/barcode.service';
import { CatalogService } from './core/catalog.service';
import { ChecklistService } from './core/checklist.service';
import { CollectionService } from './core/collection.service';
import { PricesService } from './core/prices.service';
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
    const prices = inject(PricesService);

    // Instanciar acá (root) los tres servicios ligados a la cuenta, en vez de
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

    // la sesión se cerró sola (venció, o se cerró en otra pestaña): al login
    const auth = inject(AuthService);
    const router = inject(Router);
    let habiaSesion = false;
    effect(() => {
      const hay = !!auth.user();
      if (habiaSesion && !hay && router.url.startsWith('/tabs')) void router.navigateByUrl('/entrar');
      habiaSesion = hay;
    });

    // carga de precios en segundo plano (sin servidor, simplemente no hay precios)
    void prices.load();

    // PWA: cuando hay versión nueva deployada, recargar solo — sin esto el
    // service worker sigue mostrando la app vieja hasta un doble refresh
    const swu = inject(SwUpdate);
    if (swu.isEnabled) {
      swu.versionUpdates.subscribe((ev) => {
        if (ev.type === 'VERSION_READY') document.location.reload();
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
    //   ?testTab=X navega directo a esa tab · ?testPrices=1 siembra precios demo
    const search = (window as { __initialSearch?: string }).__initialSearch ?? '';
    const params = new URLSearchParams(search);
    const tab = params.get('testTab');
    if (tab) void router.navigateByUrl(`/tabs/${tab}`);
    if (params.has('testPrices')) {
      void catalog.load().then(() => prices.seedDemo(catalog.games()));
    }
  }
}
