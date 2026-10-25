import { signal } from '@angular/core';
import { SupabaseService } from '../core/supabase.service';

/**
 * Supabase "sin configurar" para los tests: los servicios quedan en modo local
 * y nada sale a la red (con el real, crear la app pedía sesión, ajustes de
 * auth y precios al proyecto de producción).
 */
export const supabaseOffline: Partial<SupabaseService> = {
  client: null,
  isConfigured: false,
  enabledProviders: signal(new Set<string>()),
  anonymousEnabled: signal(false),
  authSettingsLoaded: signal(true),
};

export const provideSupabaseOffline = () => ({ provide: SupabaseService, useValue: supabaseOffline });
