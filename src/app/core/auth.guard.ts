import { inject } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { CanActivateFn, Router } from '@angular/router';
import { filter, firstValueFrom } from 'rxjs';
import { ApiService } from './api/api.service';
import { AuthService } from './auth.service';

/**
 * Exige sesión iniciada para entrar a las tabs. Sin API configurada
 * (desarrollo sin servidor) deja pasar en modo local.
 */
export const authGuard: CanActivateFn = async () => {
  const api = inject(ApiService);
  const auth = inject(AuthService);
  const router = inject(Router);

  if (!api.configurada) return true;

  // testing visual headless: solo en localhost, nunca en producción
  const search = (window as { __initialSearch?: string }).__initialSearch ?? '';
  if (location.hostname === 'localhost' && search.includes('testTab')) return true;

  // esperar a que se resuelva la sesión inicial (evita rebotar al login por carrera)
  if (!auth.ready()) await firstValueFrom(toObservable(auth.ready).pipe(filter(Boolean)));

  return auth.user() ? true : router.parseUrl('/entrar');
};

/** El panel de Administración. Solo evita mostrar una pantalla inútil: los permisos los exige la API. */
export const adminGuard: CanActivateFn = () => inject(AuthService).esAdmin() || inject(Router).parseUrl('/tabs/ajustes');
