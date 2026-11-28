import { ToastController } from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import { alertCircle, checkmarkCircle } from 'ionicons/icons';
import { t as traducir } from '../../core/i18n';

/**
 * Aviso breve al estilo de las notificaciones de la PS3: panel oscuro arriba
 * (a la derecha en pantallas anchas) con su ícono, sin tapar la pantalla.
 */
export async function avisar(
  toasts: ToastController,
  message: string,
  opciones: { duracion?: number; error?: boolean } = {},
): Promise<void> {
  addIcons({ alertCircle, checkmarkCircle });
  const t = await toasts.create({
    // un mensaje fijo se traduce acá; los que llevan datos ya llegan traducidos con t()
    message: traducir(message),
    duration: opciones.duracion ?? 3000,
    position: 'top',
    cssClass: opciones.error ? ['ps3-aviso', 'ps3-aviso-error'] : 'ps3-aviso',
    icon: opciones.error ? 'alert-circle' : 'checkmark-circle',
  });
  await t.present();
}
