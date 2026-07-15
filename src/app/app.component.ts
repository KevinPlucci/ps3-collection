import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { SwUpdate } from '@angular/service-worker';
import { IonApp, IonRouterOutlet } from '@ionic/angular/standalone';
import { CatalogService } from './core/catalog.service';
import { PricesService } from './core/prices.service';

@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  imports: [IonApp, IonRouterOutlet],
})
export class AppComponent {
  constructor() {
    const catalog = inject(CatalogService);
    const prices = inject(PricesService);

    // carga de precios en segundo plano (no bloquea nada si no hay Supabase)
    void prices.load();

    // PWA: cuando hay versión nueva deployada, recargar solo — sin esto el
    // service worker sigue mostrando la app vieja hasta un doble refresh
    const swu = inject(SwUpdate);
    if (swu.isEnabled) {
      swu.versionUpdates.subscribe((ev) => {
        if (ev.type === 'VERSION_READY') document.location.reload();
      });
    }

    // ganchos de testing headless:
    //   ?testTab=X navega directo a esa tab · ?testPrices=1 siembra precios demo
    const search = (window as { __initialSearch?: string }).__initialSearch ?? '';
    const params = new URLSearchParams(search);
    const tab = params.get('testTab');
    if (tab) void inject(Router).navigateByUrl(`/tabs/${tab}`);
    if (params.has('testPrices')) {
      void catalog.load().then(() => prices.seedDemo(catalog.games()));
    }
  }
}
