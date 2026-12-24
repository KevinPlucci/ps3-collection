import { Injectable, inject } from '@angular/core';
import { ApiService } from './api/api.service';

export interface Publicacion {
  id: string;
  autor: string;
  mia: boolean;
  puntaje: number | null;
  texto: string;
  creada: string;
  editada: string | null;
}
export interface Resena extends Publicacion {
  juego: string;
  respuestas: Publicacion[];
}
export interface ForoJuego {
  cantidad: number;
  promedio: number | null;
  porPagina: number;
  /** tu reseña, esté en la página que esté */
  mia: { id: string; puntaje: number; texto: string; oculta: boolean } | null;
  resenas: Resena[];
}

export const TEXTO_MAX = 4000;
/** reseñas por página de /foro/recientes (POR_PAGINA de la API) */
export const RECIENTES_POR_PAGINA = 20;

/** El foro de cada juego. Sin copia local: se lee y se escribe con conexión. */
@Injectable({ providedIn: 'root' })
export class ForoService {
  private readonly api = inject(ApiService);

  delJuego(juego: string, pagina = 1): Promise<ForoJuego> {
    return this.api.get(`/foro?juego=${encodeURIComponent(juego)}&pagina=${pagina}`);
  }

  recientes(pagina = 1): Promise<Resena[]> {
    return this.api.get(`/foro/recientes?pagina=${pagina}`);
  }

  resenar(juego: string, puntaje: number, texto: string): Promise<{ id: string }> {
    return this.api.post('/foro/resenas', { juego, puntaje, texto });
  }

  responder(resenaId: string, texto: string): Promise<{ id: string }> {
    return this.api.post(`/foro/resenas/${resenaId}/respuestas`, { texto });
  }

  editar(id: string, texto: string, puntaje?: number): Promise<void> {
    return this.api.patch(`/foro/publicaciones/${id}`, { texto, ...(puntaje !== undefined && { puntaje }) });
  }

  borrar(id: string): Promise<void> {
    return this.api.post(`/foro/publicaciones/${id}/borrar`);
  }

  reportar(id: string, motivo: string): Promise<void> {
    return this.api.post(`/foro/publicaciones/${id}/reportar`, { motivo });
  }
}
