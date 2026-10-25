import { TestBed } from '@angular/core/testing';
import { FakeDb, hasta, provideFakeBackend } from '../testing/fake-supabase';
import { ChecklistService } from './checklist.service';

const UID = 'usuario-checklist';
const LS = ['ps3_checklists_v1', 'ps3_checklists_last_uid', 'ps3_checklists_pendientes_v1'];
const GK = 'demon s souls';

describe('ChecklistService', () => {
  let db: FakeDb;

  async function abrir(nube: Record<string, unknown>[] = [], local?: unknown[], pendientes?: unknown[]) {
    if (local) {
      localStorage.setItem('ps3_checklists_v1', JSON.stringify(local));
      localStorage.setItem('ps3_checklists_last_uid', UID);
    }
    if (pendientes) localStorage.setItem('ps3_checklists_pendientes_v1', JSON.stringify(pendientes));
    db = new FakeDb();
    db.tablas['checklist_items'] = nube.map((f) => ({ user_id: UID, ...f }));
    TestBed.configureTestingModule({ providers: provideFakeBackend(db, UID) });
    const svc = TestBed.inject(ChecklistService);
    TestBed.tick();
    await hasta(() => svc.synced());
    return svc;
  }
  const enNube = () => db.tablas['checklist_items'];

  beforeEach(() => LS.forEach((k) => localStorage.removeItem(k)));
  afterEach(() => LS.forEach((k) => localStorage.removeItem(k)));

  it('addMany agrega en orden, descarta títulos vacíos y sube todo en un pedido', async () => {
    const svc = await abrir();
    svc.add(GK, 'progress', 'Matar al dragón');
    const n = svc.addMany(GK, 'trophy', [
      { title: '  Uno  ', opts: { category: 'bronce' } },
      { title: '   ' },
      { title: 'Dos', opts: { category: 'oro', done: true, hidden: true } },
    ]);
    expect(n).toBe(2);
    const t = svc.forGame(GK, 'trophy');
    expect(t.map((i) => [i.title, i.position, i.done, i.hidden ?? false])).toEqual([['Uno', 0, false, false], ['Dos', 1, true, true]]);
    // el checklist de progreso es otra lista: no se mezcla
    expect(svc.forGame(GK, 'progress').map((i) => i.title)).toEqual(['Matar al dragón']);
    await hasta(() => enNube().length === 3);
    expect(db.escrituras.filter((e) => e.op === 'upsert').map((e) => e.filas)).toEqual([1, 2]);
  });

  it('toggle y updateMany cambian y suben; remove borra en la nube', async () => {
    const svc = await abrir();
    svc.addMany(GK, 'trophy', [{ title: 'Uno' }, { title: 'Dos' }]);
    const [uno, dos] = svc.forGame(GK, 'trophy');
    svc.toggle(uno.id);
    svc.updateMany([{ id: dos.id, patch: { iconUrl: 'https://psn/2.png' } }, { id: 'no-existe', patch: { done: true } }]);
    expect(svc.forGame(GK, 'trophy').map((i) => [i.done, i.iconUrl])).toEqual([[true, undefined], [false, 'https://psn/2.png']]);
    svc.remove(uno.id);
    await hasta(() => enNube().length === 1 && enNube()[0]['icon_url'] === 'https://psn/2.png');
    expect(enNube()[0]['title']).toBe('Dos');
  });

  it('regresión: un trofeo borrado en otro dispositivo no resucita al abrir', async () => {
    const local = [
      { id: 'a', gameKey: GK, kind: 'trophy', title: 'Queda', done: false, position: 0 },
      { id: 'b', gameKey: GK, kind: 'trophy', title: 'Borrado en el celular', done: false, position: 1 },
    ];
    const svc = await abrir([{ id: 'a', game_key: GK, kind: 'trophy', title: 'Queda', done: true, position: 0 }], local, []);
    expect(svc.forGame(GK, 'trophy').map((i) => [i.title, i.done])).toEqual([['Queda', true]]);
    expect(enNube().length).toBe(1);
  });

  it('lo tildado sin conexión se sube al volver a abrir', async () => {
    const local = [{ id: 'a', gameKey: GK, kind: 'trophy', title: 'Uno', done: true, position: 0 }];
    await abrir([{ id: 'a', game_key: GK, kind: 'trophy', title: 'Uno', done: false, position: 0 }], local, [['a', 'put']]);
    await hasta(() => enNube()[0]['done'] === true);
  });
});
