import { Injectable, computed, inject, signal } from '@angular/core';
import type { Session } from '@supabase/supabase-js';
import { SupabaseService } from './supabase.service';

/** Traduce los códigos de error de Supabase Auth a mensajes en español. */
function friendly(message: string): string {
  const m = message.toLowerCase();
  if (m.includes('invalid login credentials')) return 'Email o contraseña incorrectos.';
  if (m.includes('already registered')) return 'Ese email ya tiene una cuenta.';
  if (m.includes('password should be')) return 'La contraseña debe tener al menos 6 caracteres.';
  if (m.includes('email not confirmed')) return 'Confirmá tu email antes de iniciar sesión (revisá tu correo).';
  if (m.includes('rate limit')) return 'Demasiados intentos, esperá un momento.';
  return message;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly supabase = inject(SupabaseService);

  readonly session = signal<Session | null>(null);
  readonly user = computed(() => this.session()?.user ?? null);
  /** true cuando ya se resolvió la sesión inicial (evita parpadeo de UI). */
  readonly ready = signal(false);

  constructor() {
    const client = this.supabase.client;
    if (!client) {
      this.ready.set(true);
      return;
    }
    client.auth.getSession().then(({ data }) => {
      this.session.set(data.session);
      this.ready.set(true);
    });
    client.auth.onAuthStateChange((_event, session) => this.session.set(session));
  }

  /** Devuelven un mensaje de error para mostrar, o null si salió bien. */
  async signIn(email: string, password: string): Promise<string | null> {
    if (!this.supabase.client) return 'Sincronización no configurada.';
    const { error } = await this.supabase.client.auth.signInWithPassword({ email, password });
    return error ? friendly(error.message) : null;
  }

  async signUp(email: string, password: string): Promise<string | null> {
    if (!this.supabase.client) return 'Sincronización no configurada.';
    const { data, error } = await this.supabase.client.auth.signUp({ email, password });
    if (error) return friendly(error.message);
    // con confirmación de email activada, no hay sesión hasta confirmar
    if (!data.session) return 'CONFIRM_EMAIL';
    return null;
  }

  async signInWithGoogle(): Promise<string | null> {
    if (!this.supabase.client) return 'Sincronización no configurada.';
    const { error } = await this.supabase.client.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    });
    return error ? friendly(error.message) : null;
  }

  async signOut(): Promise<void> {
    await this.supabase.client?.auth.signOut();
  }
}
