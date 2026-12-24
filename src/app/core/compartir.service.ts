import { Injectable, inject } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { ApiService } from './api/api.service';

export interface ColeccionPublica {
  nombre: string | null;
  ediciones: { serial: string; condicion: string }[];
}

const SITIO = 'https://ps3-collection.pages.dev';

/** El link público de solo lectura a la colección. */
@Injectable({ providedIn: 'root' })
export class CompartirService {
  private readonly api = inject(ApiService);

  /** En la app de Android el origen es https://localhost: el link tiene que ser el del sitio. */
  url(token: string): string {
    // un solo nivel de ruta: los chunks del index usan rutas relativas (ver public/_redirects)
    return `${Capacitor.isNativePlatform() ? SITIO : location.origin}/compartida?c=${encodeURIComponent(token)}`;
  }

  async estado(): Promise<string | null> {
    return (await this.api.get<{ token: string | null }>('/compartir')).token;
  }

  async cambiar(activo: boolean, renovar = false): Promise<string | null> {
    return (await this.api.post<{ token: string | null }>('/compartir', { activo, renovar })).token;
  }

  publica(token: string): Promise<ColeccionPublica> {
    return this.api.get(`/publico/coleccion/${encodeURIComponent(token)}`, { sesion: false });
  }
}
