import { bootstrapApplication } from '@angular/platform-browser';
import { RouteReuseStrategy, provideRouter, withPreloading, PreloadAllModules } from '@angular/router';
import { IonicRouteStrategy, provideIonicAngular } from '@ionic/angular/standalone';

import { routes } from './app/app.routes';
import { AppComponent } from './app/app.component';
import { ChunkReloadErrorHandler } from './app/core/chunk-reload.handler';
import { ErrorHandler, isDevMode } from '@angular/core';
import { provideServiceWorker } from '@angular/service-worker';

// El redirect inicial del router pisa los query params: se preservan acá
// para ganchos de testing (?testModal=1) antes de arrancar.
(window as { __initialSearch?: string }).__initialSearch = window.location.search;

bootstrapApplication(AppComponent, {
  providers: [
    { provide: RouteReuseStrategy, useClass: IonicRouteStrategy },
    // recarga sola si un chunk lazy quedó viejo tras un deploy (ver el handler)
    { provide: ErrorHandler, useClass: ChunkReloadErrorHandler },
    provideIonicAngular(),
    provideRouter(routes, withPreloading(PreloadAllModules)), provideServiceWorker('ngsw-worker.js', {
            enabled: !isDevMode(),
            registrationStrategy: 'registerWhenStable:30000'
          }),
  ],
});
