import { Injectable, inject, signal } from '@angular/core';
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';
import { ToastController } from '@ionic/angular/standalone';
import { t } from './i18n';

/** La última versión publicada por android.yml (GitHub Releases, repo público: sin clave). */
export const ULTIMA_APK = 'https://api.github.com/repos/KevinPlucci/ps3-collection/releases/latest';
/** el tag de cada release: android-v<versionCode> */
const TAG = /^android-v(\d+)$/;

export interface VersionApk {
  codigo: number;
  nombre: string;
  /** link directo al .apk */
  url: string;
}

/** De la respuesta de GitHub a la versión publicada; null si no es un release de la APK. */
export function versionPublicada(json: unknown): VersionApk | null {
  const r = json as { tag_name?: unknown; name?: unknown; assets?: { name?: unknown; browser_download_url?: unknown }[] } | null;
  const m = TAG.exec(String(r?.tag_name ?? ''));
  const apk = r?.assets?.find((a) => typeof a?.name === 'string' && a.name.endsWith('.apk'));
  if (!m || typeof apk?.browser_download_url !== 'string' || !apk.browser_download_url.startsWith('https://github.com/')) return null;
  return { codigo: Number(m[1]), nombre: String(r?.name ?? m[0]), url: apk.browser_download_url };
}

/**
 * Solo en la app de Android: avisa cuando hay una APK más nueva que la
 * instalada y la descarga con un toque (la web se actualiza sola).
 */
@Injectable({ providedIn: 'root' })
export class ApkUpdateService {
  private readonly toastCtrl = inject(ToastController);
  /** la versión publicada, si es más nueva que la instalada */
  readonly nueva = signal<VersionApk | null>(null);
  /** la versión instalada («2.2 (4)»), para Ajustes */
  readonly instalada = signal<string | null>(null);
  private avisada = false;

  iniciar(): void {
    if (!Capacitor.isNativePlatform()) return;
    void this.revisar();
    void App.addListener('resume', () => void this.revisar());
  }

  async revisar(): Promise<void> {
    try {
      const info = await App.getInfo();
      this.instalada.set(`${info.version} (${info.build})`);
      const res = await fetch(ULTIMA_APK, { headers: { Accept: 'application/vnd.github+json' } });
      if (!res.ok) return;
      const v = versionPublicada(await res.json());
      if (!v || v.codigo <= Number(info.build)) return;
      this.nueva.set(v);
      if (this.avisada) return;
      this.avisada = true;
      const toast = await this.toastCtrl.create({
        message: t('Hay una versión nueva de la app ({0}).', v.nombre),
        position: 'bottom',
        buttons: [{ text: t('Descargar'), handler: () => void this.descargar() }, { text: t('Después'), role: 'cancel' }],
      });
      await toast.present();
    } catch {
      // sin red o GitHub no contestó: se revisa la próxima vez que vuelva a la app
    }
  }

  /** Abre la descarga en el navegador; Android pregunta si instalarla encima. */
  async descargar(): Promise<void> {
    const v = this.nueva();
    if (v) await Browser.open({ url: v.url });
  }
}
