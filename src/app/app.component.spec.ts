import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideServiceWorker } from '@angular/service-worker';
import { AppComponent } from './app.component';
import { provideSupabaseOffline } from './testing/offline';

describe('AppComponent', () => {
  it('should create the app', async () => {
    await TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        provideRouter([]),
        // AppComponent escucha SwUpdate; deshabilitado alcanza para inyectarlo
        provideServiceWorker('ngsw-worker.js', { enabled: false }),
        provideSupabaseOffline(),
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });
});
