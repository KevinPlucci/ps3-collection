import { Injectable, inject } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { normalize } from './models';
import { SupabaseService } from './supabase.service';

export type VideoKind = 'trailer' | 'gameplay';

const LS_PREFIX = 'ps3_yt_';

/**
 * Videos de YouTube embebibles para un juego.
 *
 * El embed por búsqueda de YouTube (listType=search) fue eliminado —tira
 * error 153— y la Data API pide key propia, así que el videoId lo resuelve
 * la Edge Function yt-search leyendo la página pública de resultados.
 * Los componentes piden "el tráiler de este juego" y no saben nada de eso.
 */
@Injectable({ providedIn: 'root' })
export class VideoService {
  private readonly supabase = inject(SupabaseService);
  private readonly sanitizer = inject(DomSanitizer);

  /** Busca el video y devuelve su id, o null si no se encontró. Cachea en localStorage. */
  async findVideoId(gameTitle: string, kind: VideoKind): Promise<string | null> {
    const cacheKey = `${LS_PREFIX}${normalize(gameTitle)}_${kind}`;
    const cached = localStorage.getItem(cacheKey);
    if (cached) return cached;

    const client = this.supabase.client;
    if (!client) return null;

    const q = `${gameTitle} PS3 ${kind === 'trailer' ? 'trailer oficial' : 'gameplay'}`;
    const { data, error } = await client.functions.invoke('yt-search', { body: { q } });
    const id = (data as { videoId?: string } | null)?.videoId;
    if (error || !id) return null;

    localStorage.setItem(cacheKey, id);
    return id;
  }

  /** URL de embed lista para un iframe (ya marcada como confiable). */
  embedUrl(videoId: string): SafeResourceUrl {
    return this.sanitizer.bypassSecurityTrustResourceUrl(
      `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0`,
    );
  }
}
