import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { IonContent, IonHeader, IonTitle, IonToolbar } from '@ionic/angular/standalone';

/** Página provisoria para las tabs cuyas fases todavía no se construyeron. */
@Component({
  selector: 'app-placeholder',
  standalone: true,
  imports: [IonHeader, IonToolbar, IonTitle, IonContent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-header>
      <ion-toolbar><ion-title>{{ title }}</ion-title></ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      <div class="box">
        <p>🚧 Próximamente</p>
        <p class="detail">{{ phase }}</p>
      </div>
    </ion-content>
  `,
  styles: [`
    .box { text-align: center; padding: 60px 16px; color: var(--ion-color-medium); }
    .box p:first-child { font-size: 1.4rem; margin-bottom: 8px; }
    .detail { font-size: .85rem; max-width: 420px; margin: 0 auto; line-height: 1.5; }
  `],
})
export class PlaceholderPage {
  private readonly route = inject(ActivatedRoute);
  protected readonly title = this.route.snapshot.data['title'] ?? 'Próximamente';
  protected readonly phase = this.route.snapshot.data['phase'] ?? '';
}
