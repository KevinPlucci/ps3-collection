import { computed, effect, untracked } from '@angular/core';
import { AuthService } from './auth.service';

/**
 * Aísla los datos locales por cuenta: si la cuenta actual no es la última que
 * vio este servicio en el dispositivo (login, logout o cambio de usuario), se
 * descarta el caché local para no mezclar ni filtrar datos entre usuarios.
 * Después avisa si hay sesión o no. Antes cada servicio repetía este effect.
 *
 * Hay que llamarlo desde un constructor (contexto de inyección).
 */
export function watchAccount(
  auth: AuthService,
  lastUidKey: string,
  on: { cambioDeCuenta: () => void; conUsuario: (uid: string) => void; sinUsuario?: () => void },
): void {
  // solo el id: la sesión cambia de objeto con cada renovación del token (cada
  // hora) y al guardar datos del perfil, y antes eso volvía a bajar todo de la
  // nube — en medio de una importación de PSN, pisaba lo recién importado.
  // undefined = la sesión inicial todavía no se resolvió: sin esperar, el
  // primer ciclo ve "sin usuario" y dispara una limpieza espuria.
  const uidActual = computed(() => (auth.ready() ? (auth.user()?.id ?? null) : undefined));
  effect(() => {
    const uid = uidActual();
    if (uid === undefined) return;
    // untracked: lo que lean los callbacks no debe volver a disparar el effect
    untracked(() => {
      if (localStorage.getItem(lastUidKey) !== uid) {
        on.cambioDeCuenta();
        localStorage.setItem(lastUidKey, uid ?? '');
      }
      if (uid) on.conUsuario(uid);
      else on.sinUsuario?.();
    });
  });
}
