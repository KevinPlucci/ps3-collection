import { TestBed } from '@angular/core/testing';
import { FakeDb, hasta, provideFakeBackend } from '../testing/fake-supabase';
import { CollectionService } from './collection.service';

const UID = 'usuario-1';
const EDICIONES = ['BLUS30404', 'BLUS30127', 'BLUS30805', 'BLUS30610'];
const LS = ['ps3_coleccion_v1', 'ps3_coleccion_last_uid', 'ps3_coleccion_pendientes_v1'];

describe('CollectionService (sincronización)', () => {
  let db: FakeDb;

  /** Arranca el servicio como si la app abriera con este estado local y en la nube. */
  async function abrirApp(local: string[], nube: string[], pendientes?: [string, 'put' | 'del'][]) {
    localStorage.setItem('ps3_coleccion_v1', JSON.stringify(local));
    localStorage.setItem('ps3_coleccion_last_uid', UID);
    if (pendientes) localStorage.setItem('ps3_coleccion_pendientes_v1', JSON.stringify(pendientes));
    db = new FakeDb();
    db.tablas['editions'] = EDICIONES.map((serial_code, i) => ({ id: i + 1, serial_code }));
    db.tablas['collection_items'] = nube.map((s) => ({ user_id: UID, edition_id: EDICIONES.indexOf(s) + 1 }));
    TestBed.configureTestingModule({ providers: provideFakeBackend(db, UID) });
    const svc = TestBed.inject(CollectionService);
    TestBed.tick(); // corre el effect de cuenta → arranca la sync
    await hasta(() => svc.synced() && !svc.syncing());
    await hasta(() => true); // deja terminar el push encolado
    return svc;
  }
  const enNube = () => db.tablas['collection_items'].map((f) => EDICIONES[(f['edition_id'] as number) - 1]).sort();

  beforeEach(() => LS.forEach((k) => localStorage.removeItem(k)));
  afterEach(() => LS.forEach((k) => localStorage.removeItem(k)));

  it('regresión: un juego quitado en otro dispositivo no resucita desde el caché local', async () => {
    // la PC todavía tiene GTA IV (BLUS30127) en local; desde el celular se quitó
    const svc = await abrirApp(['BLUS30404', 'BLUS30127'], ['BLUS30404'], []);
    expect([...svc.owned()]).toEqual(['BLUS30404']);
    expect(enNube()).toEqual(['BLUS30404']);
  });

  it('lo marcado sin red en este dispositivo se sube en la próxima sync', async () => {
    const svc = await abrirApp(['BLUS30404', 'BLUS30610'], ['BLUS30404', 'BLUS30805'],
      [['BLUS30610', 'put'], ['BLUS30805', 'del']]);
    expect([...svc.owned()].sort()).toEqual(['BLUS30404', 'BLUS30610']);
    expect(enNube()).toEqual(['BLUS30404', 'BLUS30610']);
    expect(localStorage.getItem('ps3_coleccion_pendientes_v1')).toBe('[]');
  });

  it('migración desde la versión anterior (sin registro): une como antes', async () => {
    const svc = await abrirApp(['BLUS30404', 'BLUS30127'], ['BLUS30404']);
    expect([...svc.owned()].sort()).toEqual(['BLUS30127', 'BLUS30404']);
    expect(enNube()).toEqual(['BLUS30127', 'BLUS30404']);
  });

  it('respeta el orden de marcado local (Míos muestra lo último arriba)', async () => {
    const svc = await abrirApp(['BLUS30610', 'BLUS30404'], ['BLUS30404', 'BLUS30610', 'BLUS30805'], []);
    expect([...svc.owned()]).toEqual(['BLUS30610', 'BLUS30404', 'BLUS30805']);
  });

  it('un toggle ya sincronizado se sube; si falla queda pendiente para la próxima', async () => {
    const svc = await abrirApp([], [], []);
    svc.toggle('BLUS30805', true);
    await hasta(() => enNube().includes('BLUS30805'));

    db.sinRed = true;
    svc.toggle('BLUS30805', false);
    await hasta(() => svc.syncError() !== null);
    expect(enNube()).toEqual(['BLUS30805']); // no llegó
    expect(JSON.parse(localStorage.getItem('ps3_coleccion_pendientes_v1')!)).toEqual([['BLUS30805', 'del']]);
  });
});
