import { Injectable, inject } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { normalize } from './models';
import { ApiService } from './api/api.service';

export type VideoKind = 'trailer' | 'gameplay';

const LS_PREFIX = 'ps3_yt_';

/**
 * Videos de YouTube embebibles para un juego.
 *
 * El embed por búsqueda de YouTube (listType=search) fue eliminado —tira
 * error 153— y la Data API pide key propia, así que el videoId lo resuelve
 * la API (/videos) leyendo la página pública de resultados de YouTube.
 * Los componentes piden "el tráiler de este juego" y no saben nada de eso.
 */
/** Los id de YouTube: 11 letras, números, - o _. Nada que pueda cambiar la URL del iframe. */
const ID_VIDEO = /^[\w-]{11}$/;

@Injectable({ providedIn: 'root' })
export class VideoService {
  private readonly api = inject(ApiService);
  private readonly sanitizer = inject(DomSanitizer);

  /** Busca el video y devuelve su id, o null si no se encontró. Cachea en localStorage. */
  async findVideoId(gameTitle: string, kind: VideoKind): Promise<string | null> {
    const cacheKey = `${LS_PREFIX}${normalize(gameTitle)}_${kind}`;
    const cached = localStorage.getItem(cacheKey);
    if (cached && ID_VIDEO.test(cached)) return cached;

    if (!this.api.configurada) return null;

    const q = `${gameTitle} PS3 ${kind === 'trailer' ? 'trailer oficial' : 'gameplay'}`;
    const id = await this.api.get<{ videoId: string | null }>(`/videos?q=${encodeURIComponent(q)}`)
      .then((r) => r.videoId)
      .catch(() => null);
    if (!id || !ID_VIDEO.test(id)) return null;

    localStorage.setItem(cacheKey, id);
    return id;
  }

  /** URL de embed lista para un iframe (ya marcada como confiable). */
  embedUrl(videoId: string): SafeResourceUrl {
    // se marca como confiable: solo si es un id de YouTube de verdad (11 caracteres)
    if (!ID_VIDEO.test(videoId)) throw new Error('id de video inválido');
    return this.sanitizer.bypassSecurityTrustResourceUrl(
      `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0`,
    );
  }
}
