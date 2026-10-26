import { Component, EnvironmentInjector, inject } from '@angular/core';
import { IonTabs, IonTabBar, IonTabButton, IonLabel } from '@ionic/angular/standalone';
import { XmbClockComponent } from '../shared/ps3/xmb-clock.component';
import { XmbIconComponent } from '../shared/ps3/xmb-icon.component';

@Component({
  selector: 'app-tabs',
  templateUrl: 'tabs.page.html',
  styleUrls: ['tabs.page.scss'],
  imports: [IonTabs, IonTabBar, IonTabButton, IonLabel, XmbIconComponent, XmbClockComponent],
})
export class TabsPage {
  public environmentInjector = inject(EnvironmentInjector);
}
