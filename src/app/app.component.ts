import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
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
