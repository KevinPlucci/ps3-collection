import { Controller, Get, Inject, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { invalido } from '../common/errores';
import { Fetch } from './psn';
import { FETCH } from './psn.controller';

/**
 * Primer video de YouTube para una búsqueda (era la Edge Function yt-search).
 * El embed por búsqueda ya no existe y la Data API pide key propia: se lee la
 * página pública de resultados y se saca el primer videoId. Pide sesión para
 * que la API no sirva de proxy de búsquedas a cualquiera.
 */
@Throttle({ default: { limit: 30, ttl: 60_000 } })
@Controller('videos')
export class VideosController {
  constructor(@Inject(FETCH) private readonly fetchFn: Fetch) {}

  @Get()
  async buscar(@Query('q') q?: string): Promise<{ videoId: string | null }> {
    const consulta = String(q ?? '').trim();
    if (!consulta || consulta.length > 200) throw invalido('q_requerido', 'Falta la búsqueda (hasta 200 caracteres).');
    // sp=EgIQAQ== filtra "solo videos" (sin canales ni playlists)
    const res = await this.fetchFn(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(consulta)}&sp=EgIQAQ%253D%253D&hl=es`,
      { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'Accept-Language': 'es' } },
    );
    const m = (await res.text()).match(/"videoId":"([\w-]{11})"/);
    return { videoId: m?.[1] ?? null };
  }
}
