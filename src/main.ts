import { bootstrapApplication } from '@angular/platform-browser';
import { RouteReuseStrategy, provideRouter } from '@angular/router';
import { IonicRouteStrategy, provideIonicAngular } from '@ionic/angular';

import { routes } from './app/app.routes';
import { AppComponent } from './app/app.component';
import { ChunkReloadErrorHandler } from './app/core/chunk-reload.handler';
import { iniciarMonitoreo } from './app/core/monitoreo';
import { ErrorHandler, LOCALE_ID, isDevMode, provideZoneChangeDetection } from '@angular/core';
import { registerLocaleData } from '@angular/common';
import localeEsAr from '@angular/common/locales/es-AR';
import { provideServiceWorker } from '@angular/service-worker';

// números en formato argentino en toda la app (DecimalPipe): «0,2» y «2.142»,
// no «0.2» y «2142»
registerLocaleData(localeEsAr);

// El redirect inicial del router pisa los query params: se preservan acá
// para ganchos de testing (?testModal=1) antes de arrancar.
(window as { __initialSearch?: string }).__initialSearch = window.location.search;

bootstrapApplication(AppComponent, {
  providers: [
    // Angular 21 es zoneless por defecto; la app (e Ionic) sigue con zone.js
    provideZoneChangeDetection(),
    { provide: RouteReuseStrategy, useClass: IonicRouteStrategy },
    { provide: LOCALE_ID, useValue: 'es-AR' },
    // recarga sola si un chunk lazy quedó viejo tras un deploy (ver el handler)
    { provide: ErrorHandler, useClass: ChunkReloadErrorHandler },
    provideIonicAngular(),
    // Sin PreloadAllModules a propósito: precargaba las 10 pantallas al arrancar,
    // así que cuando un deploy dejaba viejos los chunks del index cacheado
    // fallaban TODAS juntas (15+ errores de MIME en consola de una). Cargando
    // bajo demanda, como mucho falla la pantalla que se abre y el
    // ChunkReloadErrorHandler la recupera.
    provideRouter(routes), provideServiceWorker('ngsw-worker.js', {
            enabled: !isDevMode(),
            // Inmediato y no a los 30 s: hasta que el SW no toma el control,
            // cada chunk se le pide a Cloudflare, que de a ratos responde el
            // index.html en vez del .js (falla de su caché de borde; el archivo
            // existe y al pedirlo de nuevo llega bien). Con el SW activo los
            // chunks salen de su caché y ese camino ni se usa.
            registrationStrategy: 'registerImmediately'
          }),
  ],
}).then(() => {
  // reporte de errores (Sentry): solo si hay DSN, y después del arranque
  void iniciarMonitoreo();
});
