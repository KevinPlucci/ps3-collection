import { AlertController } from '@ionic/angular';
import { t } from '../core/i18n';

/** «¿Seguro?» Devuelve si se confirmó. */
export async function confirmar(alertas: AlertController, titulo: string, mensaje: string, accion: string): Promise<boolean> {
  const a = await alertas.create({
    header: titulo, message: mensaje,
    buttons: [{ text: t('Cancelar'), role: 'cancel' }, { text: accion, role: 'confirm' }],
  });
  await a.present();
  return (await a.onDidDismiss()).role === 'confirm';
}

/** Pide un texto corto; null si se canceló o quedó vacío. */
export async function pedirTexto(
  alertas: AlertController,
  op: { titulo: string; mensaje?: string; valor?: string; placeholder?: string; max?: number; accion: string },
): Promise<string | null> {
  const a = await alertas.create({
    header: op.titulo, message: op.mensaje,
    inputs: [{ name: 'texto', type: 'text', value: op.valor ?? '', placeholder: op.placeholder, attributes: { maxlength: op.max ?? 300 } }],
    buttons: [{ text: t('Cancelar'), role: 'cancel' }, { text: op.accion, role: 'confirm' }],
  });
  await a.present();
  const { role, data } = await a.onDidDismiss<{ values?: { texto?: string } }>();
  return (role === 'confirm' && data?.values?.texto?.trim()) || null;
}
