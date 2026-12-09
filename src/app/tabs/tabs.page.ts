import { Component, EnvironmentInjector, inject, ChangeDetectionStrategy } from '@angular/core';
import { IonTabs, IonTabBar, IonTabButton, IonLabel } from '@ionic/angular/standalone';
import { XmbClockComponent } from '../shared/ps3/xmb-clock.component';
import { XmbIconComponent } from '../shared/ps3/xmb-icon.component';
import { TPipe } from '../core/i18n';

@Component({
  selector: 'app-tabs',
  templateUrl: 'tabs.page.html',
  styleUrls: ['tabs.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TPipe, IonTabs, IonTabBar, IonTabButton, IonLabel, XmbIconComponent, XmbClockComponent],
})
export class TabsPage {
  public environmentInjector = inject(EnvironmentInjector);
}
