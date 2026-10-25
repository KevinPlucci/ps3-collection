import { PendingOps, SerialQueue, reconciliar } from './pending-ops';

const KEY = 'test_pending_ops';
const m = (...ks: string[]) => new Map(ks.map((k) => [k, true]));

describe('PendingOps + reconciliar', () => {
  beforeEach(() => localStorage.removeItem(KEY));
  afterAll(() => localStorage.removeItem(KEY));

  it('regresión: una baja hecha en otro dispositivo no resucita desde el caché local', () => {
    const p = new PendingOps(KEY);
    p.vaciar(); // registro iniciado y vacío
    // la PC todavía tiene GTA IV en local; desde el celular se quitó (ya no está en la nube)
    const r = reconciliar(m('BLUS30404'), m('BLUS30404', 'BLUS30127'), p);
    expect([...r.estado.keys()]).toEqual(['BLUS30404']);
    expect(r.subir).toEqual([]);
  });

  it('lo que este dispositivo cambió sin llegar a subir se aplica sobre la nube', () => {
    const p = new PendingOps(KEY);
    p.vaciar(); // registro iniciado y vacío
    p.marcar('BLUS30610', 'put'); // marcado sin red
    p.marcar('BLUS30404', 'del'); // quitado sin red
    const r = reconciliar(m('BLUS30404', 'BLUS30127'), m('BLUS30127', 'BLUS30610'), p);
    expect([...r.estado.keys()].sort()).toEqual(['BLUS30127', 'BLUS30610']);
    expect(r.subir).toEqual(['BLUS30610']);
    expect(r.borrar).toEqual(['BLUS30404']);
  });

  it('sin registro previo (versión anterior) une como antes, sin perder marcas locales', () => {
    const p = new PendingOps(KEY);
    expect(p.iniciado).toBeFalse();
    const r = reconciliar(m('A'), m('A', 'B'), p);
    expect([...r.estado.keys()].sort()).toEqual(['A', 'B']);
    expect(r.subir).toEqual(['B']);
    // si ese push fallara, B tiene que seguir pendiente para la próxima sync
    p.anotar(r);
    expect(p.iniciado).toBeTrue();
    expect(p.entradas()).toEqual([['B', 'put']]);
  });

  it('confirmar no borra un cambio más nuevo sobre la misma clave', () => {
    const p = new PendingOps(KEY);
    p.marcar('X', 'put');
    p.marcar('X', 'del');     // el usuario destildó antes de que llegara el put
    p.confirmar('X', 'put');  // llega la confirmación vieja
    expect(p.entradas()).toEqual([['X', 'del']]);
    p.confirmar('X', 'del');
    expect(p.entradas()).toEqual([]);
  });

  it('persiste entre recargas y vaciar() lo limpia (cambio de cuenta)', () => {
    new PendingOps(KEY).marcar('X', 'del');
    const p = new PendingOps(KEY);
    expect(p.entradas()).toEqual([['X', 'del']]);
    p.vaciar();
    expect(new PendingOps(KEY).entradas()).toEqual([]);
    expect(new PendingOps(KEY).iniciado).toBeTrue();
  });

  it('ignora un registro corrupto', () => {
    localStorage.setItem(KEY, '{"no":"es un array"}');
    expect(new PendingOps(KEY).iniciado).toBeFalse();
  });
});

describe('SerialQueue', () => {
  it('ejecuta en orden aunque la primera tarea tarde más', async () => {
    const q = new SerialQueue();
    const orden: string[] = [];
    const lenta = q.run(() => new Promise<void>((r) => setTimeout(() => { orden.push('put'); r(); }, 20)));
    const rapida = q.run(async () => { orden.push('del'); });
    await Promise.all([lenta, rapida]);
    expect(orden).toEqual(['put', 'del']);
  });

  it('un error no corta la cola', async () => {
    const q = new SerialQueue();
    await expectAsync(q.run(() => Promise.reject(new Error('sin red')))).toBeRejected();
    await expectAsync(q.run(async () => 'ok')).toBeResolvedTo('ok');
  });
});
