import { Injectable, computed, inject, signal } from '@angular/core';
import type { Session } from '@supabase/supabase-js';
import { environment } from '../../environments/environment';
import { SupabaseService } from './supabase.service';

const LS_RECENT = 'ps3_ultimos_usuarios_v1';

export type OAuthProvider = 'google' | 'github' | 'facebook';

/** Usuario recordado en ESTA PC (solo email y nombre; jamás la contraseña). */
export interface RecentUser {
  email: string;
  name?: string;
}

/** Traduce los códigos de error de Supabase Auth a mensajes en español. */
function friendly(message: string): string {
  const m = message.toLowerCase();
  if (m.includes('invalid login credentials')) return 'Email o contraseña incorrectos.';
  if (m.includes('already registered')) return 'Ese email ya tiene una cuenta.';
  if (m.includes('password should be')) return 'La contraseña no cumple los requisitos.';
  if (m.includes('email not confirmed')) return 'Confirmá tu email antes de iniciar sesión (revisá tu correo).';
  if (m.includes('rate limit')) return 'Demasiados intentos, esperá un momento.';
  // el backend no respondió: pasa si el proyecto de Supabase está pausado
  // (plan gratuito, se suspende solo tras ~7 días sin uso) o si no hay red.
  // Sin esto la pantalla mostraba el crudo "Failed to fetch".
  if (m.includes('failed to fetch') || m.includes('networkerror') || m.includes('load failed')) {
    return 'No pudimos conectar con el servidor. Revisá tu conexión y probá de nuevo en unos minutos.';
  }
  if (m.includes('provider is not enabled') || m.includes('unsupported provider')) {
    return 'Ese proveedor todavía no está habilitado en Supabase.';
  }
  return message;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly supabase = inject(SupabaseService);

  readonly session = signal<Session | null>(null);
  readonly user = computed(() => this.session()?.user ?? null);
  /** true cuando ya se resolvió la sesión inicial (evita parpadeo de UI). */
  readonly ready = signal(false);
  /** true mientras el usuario llegó desde un link de recuperación de contraseña. */
  readonly recovering = signal(false);

  /** Nombre de pila del usuario (metadata del registro), si existe. */
  readonly firstName = computed(() => {
    const meta = this.user()?.user_metadata as Record<string, unknown> | undefined;
    const name = meta?.['first_name'];
    return typeof name === 'string' && name.trim() ? name.trim() : null;
  });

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
    client.auth.onAuthStateChange((event, session) => {
      this.session.set(session);
      if (event === 'PASSWORD_RECOVERY') this.recovering.set(true);
      if (event === 'SIGNED_IN' && session?.user.email && !session.user.is_anonymous) {
        this.rememberRecent(session.user.email,
          (session.user.user_metadata as Record<string, unknown>)?.['first_name'] as string | undefined);
      }
    });
  }

  /** Devuelven un mensaje de error para mostrar, o null si salió bien. */
  async signIn(email: string, password: string): Promise<string | null> {
    if (!this.supabase.client) return 'Sincronización no configurada.';
    const { error } = await this.supabase.client.auth.signInWithPassword({ email, password });
    return error ? friendly(error.message) : null;
  }

  /** Token npsso de PSN guardado en el perfil (para importar trofeos, #24). */
  readonly psnToken = computed(() => {
    const meta = this.user()?.user_metadata as Record<string, unknown> | undefined;
    const t = meta?.['psn_npsso'];
    return typeof t === 'string' && t.trim() ? t.trim() : null;
  });

  /** Guarda/borra el token npsso en user_metadata y refresca la sesión local. */
  async updatePsnToken(npsso: string): Promise<string | null> {
    if (!this.supabase.client) return 'Sincronización no configurada.';
    const { error } = await this.supabase.client.auth.updateUser({
      data: { psn_npsso: npsso.trim() || null },
    });
    if (error) return friendly(error.message);
    // refrescar la sesión local para que psnToken() vea el metadata nuevo
    const { data } = await this.supabase.client.auth.getSession();
    this.session.set(data.session);
    return null;
  }

  async signUp(
    email: string,
    password: string,
    meta?: { first_name: string; last_name: string; psn_npsso?: string },
  ): Promise<string | null> {
    if (!this.supabase.client) return 'Sincronización no configurada.';
    const { data, error } = await this.supabase.client.auth.signUp({
      email,
      password,
      options: meta ? { data: meta } : undefined,
    });
    if (error) return friendly(error.message);
    // con confirmación de email activada, no hay sesión hasta confirmar
    if (!data.session) return 'CONFIRM_EMAIL';
    return null;
  }

  async signInWithProvider(provider: OAuthProvider): Promise<string | null> {
    if (!this.supabase.client) return 'Sincronización no configurada.';
    const { error } = await this.supabase.client.auth.signInWithOAuth({
      provider,
      options: { redirectTo: window.location.origin },
    });
    return error ? friendly(error.message) : null;
  }

  /** compat: usado por la vista Ajustes */
  async signInWithGoogle(): Promise<string | null> {
    return this.signInWithProvider('google');
  }

  /**
   * Cuenta demo real y confirmada (#5) — no usa signInAnonymously porque
   * requiere el toggle "Anonymous" en Supabase, deshabilitado por defecto;
   * una cuenta con contraseña fija funciona siempre, sin configuración extra.
   */
  async signInDemo(): Promise<string | null> {
    return this.signIn(environment.demoEmail, environment.demoPassword);
  }

  /** Envía el email de recuperación con vuelta a /entrar. */
  async resetPassword(email: string): Promise<string | null> {
    if (!this.supabase.client) return 'Sincronización no configurada.';
    const { error } = await this.supabase.client.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/entrar`,
    });
    return error ? friendly(error.message) : null;
  }

  /** Define la contraseña nueva (tras llegar del link de recuperación). */
  async updatePassword(password: string): Promise<string | null> {
    if (!this.supabase.client) return 'Sincronización no configurada.';
    const { error } = await this.supabase.client.auth.updateUser({ password });
    if (!error) this.recovering.set(false);
    return error ? friendly(error.message) : null;
  }

  async signOut(): Promise<void> {
    await this.supabase.client?.auth.signOut();
  }

  // ---------- la cuenta, desde Ajustes ----------

  /** La cuenta demo la comparte todo el que prueba la app: no se cambia ni se borra. */
  readonly esDemo = computed(() => this.user()?.email === environment.demoEmail);

  /** Nombre y apellido del perfil. */
  async updateName(nombre: string, apellido: string): Promise<string | null> {
    if (!this.supabase.client) return 'Sincronización no configurada.';
    if (this.esDemo()) return 'La cuenta demo no se puede modificar.';
    const { error } = await this.supabase.client.auth.updateUser({ data: { first_name: nombre, last_name: apellido } });
    if (error) return friendly(error.message);
    const { data } = await this.supabase.client.auth.getSession();
    this.session.set(data.session);
    return null;
  }

  /** Cambia la contraseña, confirmando antes la actual (una sesión abierta no alcanza). */
  async changePassword(actual: string, nueva: string): Promise<string | null> {
    const error = await this.confirmarPassword(actual);
    if (error) return error;
    return this.updatePassword(nueva);
  }

  /**
   * Borra la cuenta y todos sus datos (función borrar_mi_cuenta de la base),
   * confirmando antes la contraseña. Después cierra la sesión.
   */
  async deleteAccount(password: string): Promise<string | null> {
    const error = await this.confirmarPassword(password);
    if (error) return error;
    const { error: e2 } = await this.supabase.client!.rpc('borrar_mi_cuenta');
    if (e2) return friendly(e2.message);
    await this.signOut();
    return null;
  }

  private async confirmarPassword(password: string): Promise<string | null> {
    const email = this.user()?.email;
    if (!this.supabase.client || !email) return 'Iniciá sesión primero.';
    if (this.esDemo()) return 'La cuenta demo no se puede modificar.';
    const { error } = await this.supabase.client.auth.signInWithPassword({ email, password });
    return error ? 'La contraseña actual no es correcta.' : null;
  }

  // ---------- últimos usuarios de esta PC (#9) ----------

  /** Máx. 2, solo email+nombre, anclado a este dispositivo vía localStorage. */
  recentUsers(): RecentUser[] {
    try {
      const raw = JSON.parse(localStorage.getItem(LS_RECENT) ?? '[]');
      return Array.isArray(raw)
        ? raw.filter((u): u is RecentUser => typeof u?.email === 'string').slice(0, 2)
        : [];
    } catch {
      return [];
    }
  }

  private rememberRecent(email: string, name?: string): void {
    const rest = this.recentUsers().filter((u) => u.email !== email);
    localStorage.setItem(LS_RECENT, JSON.stringify([{ email, name }, ...rest].slice(0, 2)));
  }
}
