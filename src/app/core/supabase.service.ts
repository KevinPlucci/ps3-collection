import { Injectable } from '@angular/core';
import { SupabaseClient, createClient } from '@supabase/supabase-js';
import { environment } from '../../environments/environment';

@Injectable({ providedIn: 'root' })
export class SupabaseService {
  /** null mientras environment.ts tenga los placeholders PENDIENTE_*. */
  readonly client: SupabaseClient | null;

  constructor() {
    const { supabaseUrl, supabaseAnonKey } = environment;
    this.client = supabaseUrl.startsWith('https://')
      ? createClient(supabaseUrl, supabaseAnonKey)
      : null;
  }

  get isConfigured(): boolean {
    return this.client !== null;
  }
}
