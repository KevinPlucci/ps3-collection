import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { IonApp, IonRouterOutlet } from '@ionic/angular/standalone';

@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  imports: [IonApp, IonRouterOutlet],
})
export class AppComponent {
  constructor() {
    // gancho de testing headless: ?testTab=ajustes navega directo a esa tab
    const search = (window as { __initialSearch?: string }).__initialSearch ?? '';
    const tab = new URLSearchParams(search).get('testTab');
    if (tab) void inject(Router).navigateByUrl(`/tabs/${tab}`);
  }
}
