import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

/**
 * Guarda un archivo generado por la app (respaldo, CSV).
 * En la web lo descarga; en Android el WebView no hace descargas, así que se
 * escribe en el caché y se abre el menú de compartir (Drive, WhatsApp, mail…).
 */
export async function downloadFile(name: string, content: string, type: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    const { uri } = await Filesystem.writeFile({ path: name, data: content, directory: Directory.Cache, encoding: Encoding.UTF8 });
    await Share.share({ title: name, files: [uri] });
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  a.click();
  // revocar en el mismo tick puede cancelar la descarga en Firefox/Safari
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/**
 * Comparte un texto (la lista de buscados por WhatsApp, por ejemplo). Devuelve
 * 'copiado' si no hay menú de compartir y quedó en el portapapeles, 'cancelado'
 * si el usuario cerró el menú.
 */
export async function compartirTexto(titulo: string, texto: string): Promise<'compartido' | 'copiado' | 'cancelado'> {
  try {
    if (Capacitor.isNativePlatform()) {
      await Share.share({ title: titulo, text: texto });
      return 'compartido';
    }
    if (typeof navigator.share === 'function') {
      await navigator.share({ title: titulo, text: texto });
      return 'compartido';
    }
  } catch (e) {
    // cerrar el menú de compartir no es un error
    if ((e as Error)?.name === 'AbortError' || /cancel/i.test(String((e as Error)?.message))) return 'cancelado';
  }
  await navigator.clipboard.writeText(texto);
  return 'copiado';
}
