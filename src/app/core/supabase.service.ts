import { Injectable, signal } from '@angular/core';
import { SupabaseClient, createClient } from '@supabase/supabase-js';
import { environment } from '../../environments/environment';

interface AuthSettings {
  external?: Record<string, boolean>; // incluye anonymous_users, email, y cada OAuth provider
  disable_signup?: boolean;
}

@Injectable({ providedIn: 'root' })
export class SupabaseService {
  /** null mientras environment.ts tenga los placeholders PENDIENTE_*. */
  readonly client: SupabaseClient | null;

  /**
   * Proveedores realmente habilitados en el panel de Supabase (Auth →
   * Providers). Sin esto, tocar "Entrar con Google" sin haberlo configurado
   * en el panel tira un error críptico recién al volver del redirect —
   * mejor deshabilitar el botón antes.
   */
  readonly enabledProviders = signal<Set<string>>(new Set());
  readonly anonymousEnabled = signal(false);
  readonly authSettingsLoaded = signal(false);

  constructor() {
    const { supabaseUrl, supabaseAnonKey } = environment;
    this.client = supabaseUrl.startsWith('https://')
      ? createClient(supabaseUrl, supabaseAnonKey)
      : null;

    if (this.client) void this.loadAuthSettings(supabaseUrl, supabaseAnonKey);
  }

  get isConfigured(): boolean {
    return this.client !== null;
  }

  private async loadAuthSettings(url: string, anonKey: string): Promise<void> {
    try {
      const res = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: anonKey } });
      if (!res.ok) return;
      const data = (await res.json()) as AuthSettings;
      const enabled = new Set(
        Object.entries(data.external ?? {}).filter(([, v]) => v).map(([k]) => k),
      );
      this.enabledProviders.set(enabled);
      this.anonymousEnabled.set(enabled.has('anonymous_users'));
    } catch {
      // sin esto, los botones sociales igual funcionan: solo se pierde la
      // deshabilitación preventiva y el aviso queda para cuando fallen
    } finally {
      this.authSettingsLoaded.set(true);
    }
  }
}
