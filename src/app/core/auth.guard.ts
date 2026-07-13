import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';
import { SupabaseService } from './supabase.service';

/**
 * Exige sesión iniciada para entrar a las tabs. Sin Supabase configurado
 * (desarrollo sin credenciales) deja pasar en modo local.
 */
export const authGuard: CanActivateFn = async () => {
  const supabase = inject(SupabaseService);
  const auth = inject(AuthService);
  const router = inject(Router);

  if (!supabase.isConfigured) return true;

  // testing visual headless: solo en localhost, nunca en producción
  const search = (window as { __initialSearch?: string }).__initialSearch ?? '';
  if (location.hostname === 'localhost' && search.includes('testTab')) return true;

  // esperar a que se resuelva la sesión inicial (evita rebotar al login por carrera)
  if (!auth.ready()) {
    await new Promise<void>((resolve) => {
      const t = setInterval(() => {
        if (auth.ready()) {
          clearInterval(t);
          resolve();
        }
      }, 40);
    });
  }

  return auth.user() ? true : router.parseUrl('/entrar');
};
