import { versionPublicada } from './apk-update.service';

describe('aviso de APK nueva', () => {
  const release = {
    tag_name: 'android-v57', name: 'App de Android 2.57',
    assets: [{ name: 'MiColeccionPS3.apk', browser_download_url: 'https://github.com/KevinPlucci/ps3-collection/releases/download/android-v57/MiColeccionPS3.apk' }],
  };

  it('lee el número de versión del tag y el link al .apk', () => {
    expect(versionPublicada(release)).toEqual({
      codigo: 57, nombre: 'App de Android 2.57',
      url: 'https://github.com/KevinPlucci/ps3-collection/releases/download/android-v57/MiColeccionPS3.apk',
    });
  });

  it('ignora otros releases, sin .apk o con un link fuera de GitHub', () => {
    expect(versionPublicada({ ...release, tag_name: 'v1.0' })).toBeNull();
    expect(versionPublicada({ ...release, assets: [] })).toBeNull();
    expect(versionPublicada({ ...release, assets: [{ name: 'x.apk', browser_download_url: 'https://malo.test/x.apk' }] })).toBeNull();
    expect(versionPublicada(null)).toBeNull();
  });
});
