import { TestBed } from '@angular/core/testing';
import { FakeDb, hasta, provideFakeBackend } from '../testing/fake-supabase';
import { BarcodeService } from './barcode.service';
import { ChecklistService } from './checklist.service';
import { CollectionService } from './collection.service';
import { Edition, Game, Region } from './models';
import { normKey } from './psn-match';
import { ImportResult, PsnError, PsnService, TextoSyncPsn } from './psn.service';

const UID = 'usuario-psn';
const LS = [
  'ps3_coleccion_v1', 'ps3_coleccion_last_uid', 'ps3_coleccion_pendientes_v1',
  'ps3_checklists_v1', 'ps3_checklists_last_uid', 'ps3_checklists_pendientes_v1',
  'ps3_psn_progress_v1', 'ps3_psn_last_uid',
  'ps3_barcodes_v1', 'ps3_barcodes_covers_v1', 'ps3_barcodes_last_uid', 'ps3_barcodes_pendientes_v1',
];

function juego(t: string, ...eds: [string, Region][]): Game {
  const ediciones: Edition[] = eds.map(([id, r]) => ({ id, r, y: 2010 }));
  return { t, k: normKey(t), eds: ediciones, search: t.toLowerCase(), years: [2010], regions: eds.map((e) => e[1]), minYear: 2010 };
}
const GT6 = juego('Gran Turismo 6', ['BCUS99247', 'NTSC-U'], ['BCES01893', 'PAL']);
const GTA4 = juego('Grand Theft Auto IV', ['BLUS30127', 'NTSC-U']);
const NIER = juego('Nier', ['BLES00826', 'PAL']);
// juegos de OTRA cuenta PSN (la prueba con otro token del usuario)
const FIFA = juego('FIFA 14', ['BLUS31170', 'NTSC-U'], ['BLES01873', 'PAL']);
const WWE = juego('WWE 2K17', ['BLUS31570', 'NTSC-U']);
const CATALOGO = [GT6, GTA4, NIER, FIFA, WWE];

const LISTA = [
  { name: 'Gran Turismo®6', npCommId: 'NPWR_GT6', platform: 'PS3', progress: 12, earned: 5, total: 40, lastPlayed: '2026-08-01T10:00:00Z' },
  { name: 'GTA IV', npCommId: 'NPWR_GTA4', platform: 'PS3', progress: 29, earned: 20, total: 50, lastPlayed: null },
  { name: 'Juego Raro', npCommId: 'NPWR_X', platform: 'PS3', progress: 3, earned: 1, total: 30, lastPlayed: null },
];
const OTRA_CUENTA = [
  { name: 'FIFA 14', npCommId: 'NPWR_FIFA', platform: 'PS3', progress: 40, earned: 20, total: 50, lastPlayed: null },
  { name: 'WWE 2K17', npCommId: 'NPWR_WWE', platform: 'PS3', progress: 10, earned: 3, total: 30, lastPlayed: null },
  { name: 'Gran Turismo®6', npCommId: 'NPWR_GT6', platform: 'PS3', progress: 80, earned: 32, total: 40, lastPlayed: null },
];
const TROFEOS_GT6 = [
  { name: 'Leyenda de las pistas', detail: 'Todos los trofeos', type: 'platinum', earned: false, icon: 'https://psn/p.png', hidden: false },
  { name: 'Primera carrera', detail: 'Ganá una carrera', type: 'bronze', earned: true, icon: 'https://psn/b.png', hidden: false },
  { name: 'Secreto', detail: '', type: 'gold', earned: false, icon: null, hidden: true },
];

describe('PsnService (importar de PSN)', () => {
  let db: FakeDb;
  let psn: PsnService;
  let collection: CollectionService;
  let checklist: ChecklistService;
  let barcodes: BarcodeService;
  let trofeos: typeof TROFEOS_GT6;
  /** la lista que devuelve PSN: cambia al «vincular otro token» */
  let lista: typeof LISTA;

  /** `preparar` carga la nube antes de que arranquen los servicios */
  async function arrancar(psnToken: string | null = 'npsso-valido', preparar?: (db: FakeDb) => void) {
    lista = LISTA;
    db = new FakeDb();
    db.tablas['editions'] = CATALOGO.flatMap((g) => g.eds).map((e, i) => ({ id: i + 1, serial_code: e.id }));
    preparar?.(db);
    trofeos = TROFEOS_GT6.map((t) => ({ ...t }));
    db.funciones = (_nombre, body) => {
      const b = body as { list?: boolean; npCommId?: string };
      if (b.list) return { data: { games: lista, totalTitles: lista.length }, error: null };
      if (b.npCommId === 'NPWR_GT6') return { data: { npCommId: 'NPWR_GT6', platform: 'PS3', trophies: trofeos }, error: null };
      return { data: { error: 'sin_trofeos', message: 'PSN no tiene trofeos cargados para ese juego.' }, error: null };
    };
    TestBed.configureTestingModule({ providers: provideFakeBackend(db, UID, { psnToken: psnToken ?? undefined }) });
    psn = TestBed.inject(PsnService);
    collection = TestBed.inject(CollectionService);
    checklist = TestBed.inject(ChecklistService);
    barcodes = TestBed.inject(BarcodeService);
    TestBed.tick();
    await hasta(() => collection.synced() && checklist.synced() && barcodes.synced());
  }
  const listas = () => db.invocaciones.filter((i) => (i.body as { list?: boolean }).list).length;
  const idDe = (serial: string) => CATALOGO.flatMap((g) => g.eds).findIndex((e) => e.id === serial) + 1;
  const trofeosDe = (g: Game) => checklist.forGame(g.k, 'trophy');

  beforeEach(() => LS.forEach((k) => localStorage.removeItem(k)));
  afterEach(() => LS.forEach((k) => localStorage.removeItem(k)));

  // ---------- importar la lista de juegos ----------

  it('cruza los títulos de PSN con el catálogo y agrega a Míos los que no estaban', async () => {
    await arrancar();
    const r = await psn.importAll(CATALOGO);
    expect(r).toEqual({
      matched: 2, added: 2, psnGames: 3, unmatched: ['Juego Raro'], ajenos: [], quitadosDeMios: [], trofeosSincronizados: 0,
    });
    expect([...collection.owned()].sort()).toEqual(['BCUS99247', 'BLUS30127']);
    expect(psn.forGame(GT6.k)?.progress).toBe(12);
    expect(psn.forGame(GTA4.k)?.npCommId).toBe('NPWR_GTA4');
    await hasta(() => (db.tablas['psn_progress'] ?? []).length === 2);
    expect(db.tablas['psn_progress'].find((f) => f['game_key'] === GT6.k)?.['last_trophy_at']).toBe('2026-08-01T10:00:00Z');
  });

  it('no vuelve a agregar un juego que ya tenés en otra edición', async () => {
    await arrancar();
    collection.toggle('BCES01893', true); // GT6 europeo
    const r = await psn.importAll(CATALOGO);
    expect(r.added).toBe(1); // solo GTA IV
    expect(collection.isOwned('BCUS99247')).toBeFalse();
  });

  it('regresión: «Actualizar» de la ficha solo refresca el progreso y no vuelve a poner juegos en Míos', async () => {
    await arrancar();
    const r = await psn.importAll(CATALOGO, { agregarAMios: false });
    expect(r.added).toBe(0);
    expect(collection.ownedCount()).toBe(0);
    expect(psn.forGame(GT6.k)?.progress).toBe(12);
  });

  it('sin token de PSN avisa dónde cargarlo, sin llamar a la función', async () => {
    await arrancar(null);
    await expectAsync(psn.importAll(CATALOGO)).toBeRejectedWithError(PsnError, /Ajustes → Cuenta PSN/);
    await expectAsync(psn.importTrophies(GT6)).toBeRejectedWithError(PsnError, /Ajustes → Cuenta PSN/);
    expect(db.invocaciones.length).toBe(0);
  });

  it('traduce las fallas de la función a mensajes legibles', async () => {
    await arrancar();
    db.funciones = () => ({ data: null, error: { message: 'Edge Function returned a non-2xx status code' } });
    await expectAsync(psn.importAll(CATALOGO)).toBeRejectedWithError(PsnError, /no respondió bien/);
    db.funciones = () => ({ data: null, error: { message: 'Request failed with status 504' } });
    await expectAsync(psn.importAll(CATALOGO)).toBeRejectedWithError(PsnError, /tardó demasiado/);
    db.funciones = () => ({ data: { error: 'psn', message: 'Tu token de PSN venció' }, error: null });
    await expectAsync(psn.importAll(CATALOGO)).toBeRejectedWithError(PsnError, 'Tu token de PSN venció');
    expect(psn.importing()).toBeFalse(); // el spinner no queda colgado
  });

  // ---------- cambiar de cuenta PSN (otro token) ----------

  it('con el token de otra cuenta y después el tuyo: solo queda lo de tu cuenta', async () => {
    await arrancar();
    lista = OTRA_CUENTA; // probó con otro npsso
    await psn.importAll(CATALOGO);
    expect([...collection.owned()].sort()).toEqual(['BCUS99247', 'BLUS31170', 'BLUS31570']); // GT6, FIFA, WWE
    checklist.add(FIFA.k, 'trophy', 'Golazo'); // trofeos importados con esa cuenta
    await hasta(() => (db.tablas['psn_progress'] ?? []).length === 3);

    lista = LISTA; // vuelve a su propio token
    const r = await psn.importAll(CATALOGO);
    expect(r.ajenos).toEqual(['FIFA 14', 'WWE 2K17']);
    expect(r.quitadosDeMios).toEqual(['FIFA 14', 'WWE 2K17']);
    expect([...collection.owned()].sort()).toEqual(['BCUS99247', 'BLUS30127']); // GT6 y GTA IV, los suyos
    expect(psn.forGame(FIFA.k)).toBeUndefined();
    expect(psn.forGame(WWE.k)).toBeUndefined();
    expect(psn.forGame(GT6.k)?.progress).toBe(12); // el de SU cuenta, no el 80 % de la otra
    expect(checklist.forGame(FIFA.k, 'trophy')).toEqual([]);
    await hasta(() => !(db.tablas['psn_progress'] ?? []).some((f) => f['game_key'] === FIFA.k || f['game_key'] === WWE.k));
    const fuera = [idDe('BLUS31170'), idDe('BLUS31570')];
    await hasta(() => !(db.tablas['collection_items'] ?? []).some((f) => fuera.includes(f['edition_id'] as number)));
  });

  it('lo que agregaste a mano no se toca aunque la otra cuenta lo haya tenido', async () => {
    await arrancar();
    collection.toggle('BLUS31570', true); // WWE: lo tenía de antes, a mano
    lista = OTRA_CUENTA;
    await psn.importAll(CATALOGO); // pone FIFA (primera edición)
    collection.toggle('BLES01873', true); // y él suma FIFA europeo a mano
    lista = LISTA;
    const r = await psn.importAll(CATALOGO);
    expect(r.ajenos).toEqual(['FIFA 14', 'WWE 2K17']);
    expect(r.quitadosDeMios).toEqual(['FIFA 14']); // solo el FIFA que había puesto PSN
    expect(collection.isOwned('BLUS31170')).toBeFalse();
    expect(collection.isOwned('BLES01873')).toBeTrue(); // el europeo, a mano, queda
    expect(collection.isOwned('BLUS31570')).toBeTrue(); // WWE era suyo de antes
  });

  it('datos importados antes de esta versión (sin saber qué puso PSN): sale la única edición puesta', async () => {
    // lo que dejó la prueba con el otro token, guardado por la versión anterior
    // (sin registrar qué puso PSN): el progreso y los juegos, en la nube
    await arrancar('npsso-valido', (nube) => {
      nube.tablas['psn_progress'] = [FIFA, WWE].map((g) => ({
        user_id: UID, game_key: g.k, progress: 40, earned: 20, total: 50, psn_title: g.t,
      }));
      nube.tablas['collection_items'] = ['BLUS31170', 'BLUS31570'].map((serial) => ({ user_id: UID, edition_id: idDe(serial) }));
    });
    await hasta(() => psn.forGame(FIFA.k) !== undefined && collection.isOwned('BLUS31570'));
    const r = await psn.importAll(CATALOGO);
    expect(r.quitadosDeMios).toEqual(['FIFA 14', 'WWE 2K17']);
    expect([...collection.owned()].sort()).toEqual(['BCUS99247', 'BLUS30127']);
    await hasta(() => (db.tablas['psn_progress'] ?? []).every((f) => f['game_key'] !== FIFA.k && f['game_key'] !== WWE.k));
  });

  it('un juego escaneado no se saca al cambiar de cuenta PSN, aunque lo haya puesto la importación', async () => {
    await arrancar();
    lista = OTRA_CUENTA;
    await psn.importAll(CATALOGO); // pone FIFA y WWE (primera edición)
    barcodes.link('0014633730340', 'BLUS31170'); // pero la caja de FIFA la tiene: la escaneó
    lista = LISTA;
    const r = await psn.importAll(CATALOGO);
    expect(r.ajenos).toEqual(['FIFA 14', 'WWE 2K17']); // el progreso de la otra cuenta igual se borra
    expect(r.quitadosDeMios).toEqual(['WWE 2K17']);
    expect(collection.isOwned('BLUS31170')).toBeTrue();
    expect(collection.isOwned('BLUS31570')).toBeFalse();
  });

  it('distingue la edición que supuso PSN de la escaneada o la agregada a mano', async () => {
    await arrancar();
    collection.toggle('BLUS30127', true); // GTA IV: suyo, a mano
    await psn.importAll(CATALOGO); // pone GT6 americano (PSN no sabe la región)
    expect(psn.edicionPuestaPorPsn(GT6)).toBe('BCUS99247');
    expect(psn.edicionPuestaPorPsn(GTA4)).toBeNull();
    expect(psn.edicionPuestaPorPsn(NIER)).toBeNull(); // no lo jugó
    barcodes.link('0711719123456', 'BCUS99247'); // escaneó la caja: ya no es una suposición
    expect(psn.edicionPuestaPorPsn(GT6)).toBeNull();
  });

  it('un juego que está en las dos cuentas queda, con los trofeos de la tuya', async () => {
    await arrancar();
    lista = OTRA_CUENTA;
    await psn.importAll(CATALOGO);
    await psn.importTrophies(GT6);
    trofeos[0].earned = true; // en la otra cuenta tenía el platino…
    await psn.importTrophies(GT6);
    trofeos[0].earned = false; // …en la suya no
    lista = LISTA;
    const r = await psn.importAll(CATALOGO);
    expect(r.ajenos).not.toContain('Gran Turismo 6');
    expect(r.trofeosSincronizados).toBe(1);
    expect(trofeosDe(GT6).find((t) => t.category === 'platino')?.done).toBeFalse();
  });

  it('«Actualizar» también limpia lo de otra cuenta, sin volver a bajar trofeos ni agregar', async () => {
    await arrancar();
    lista = OTRA_CUENTA;
    await psn.importAll(CATALOGO);
    lista = LISTA;
    const antes = db.invocaciones.length;
    const r = await psn.importAll(CATALOGO, { agregarAMios: false, trofeos: false });
    expect(r.ajenos.length).toBe(2);
    expect(r.added).toBe(0);
    expect(db.invocaciones.length - antes).toBe(1); // solo la lista
  });

  it('al abrir la app manda la nube: el progreso borrado en otro dispositivo no vuelve', async () => {
    localStorage.setItem('ps3_psn_last_uid', UID);
    localStorage.setItem('ps3_psn_progress_v1', JSON.stringify([
      { gameKey: FIFA.k, progress: 40, earned: 20, total: 50, psnTitle: 'FIFA 14' },
      { gameKey: GT6.k, progress: 12, earned: 5, total: 40, psnTitle: 'Gran Turismo®6', npCommId: 'NPWR_GT6', platform: 'PS3' },
    ]));
    db = new FakeDb();
    db.tablas['psn_progress'] = [{ user_id: UID, game_key: GT6.k, progress: 12, earned: 5, total: 40, psn_title: 'Gran Turismo®6' }];
    TestBed.configureTestingModule({ providers: provideFakeBackend(db, UID, { psnToken: 'npsso-valido' }) });
    psn = TestBed.inject(PsnService);
    TestBed.tick();
    await hasta(() => psn.forGame(FIFA.k) === undefined);
    expect(psn.forGame(GT6.k)?.npCommId).toBe('NPWR_GT6'); // lo que la nube no guarda se conserva
  });

  it('el aviso de Ajustes cuenta qué se borró de la otra cuenta', () => {
    const base: ImportResult = { matched: 2, added: 0, psnGames: 3, unmatched: [], ajenos: [], quitadosDeMios: [], trofeosSincronizados: 0 };
    expect(TextoSyncPsn.resumen(base)).toContain('No había datos de otra cuenta');
    expect(TextoSyncPsn.resumen({ ...base, ajenos: ['FIFA 14', 'WWE 2K17'], quitadosDeMios: ['FIFA 14'] }))
      .toContain('Se borraron los datos de 2 juegos de otra cuenta PSN y se quitó 1 de Míos: FIFA 14.');
  });

  // ---------- importar los trofeos de un juego ----------

  it('primera importación: todos los trofeos con tipo, estado, ícono y ocultos, en UNA sola subida', async () => {
    await arrancar();
    await psn.importAll(CATALOGO);
    const antes = listas();
    const escriturasAntes = db.escrituras.length;

    const r = await psn.importTrophies(GT6);
    expect(r).toEqual({ added: 3, updated: 0, removed: 0, total: 3 });
    expect(listas()).toBe(antes); // ya conocía el npCommId: no pidió la lista otra vez

    const t = trofeosDe(GT6);
    expect(t.map((x) => [x.title, x.category, x.done, x.hidden ?? false])).toEqual([
      ['Leyenda de las pistas', 'platino', false, false],
      ['Primera carrera', 'bronce', true, false],
      ['Secreto', 'oro', false, true],
    ]);
    expect(t[1].iconUrl).toBe('https://psn/b.png');
    expect(t[1].detail).toBe('Ganá una carrera');
    expect(t[2].iconUrl).toBeUndefined();

    await hasta(() => (db.tablas['checklist_items'] ?? []).length === 3);
    const subidas = db.escrituras.slice(escriturasAntes).filter((e) => e.tabla === 'checklist_items');
    expect(subidas).toEqual([{ tabla: 'checklist_items', op: 'upsert', filas: 3 }]);
  });

  it('regresión: re-importar marca los trofeos ganados desde la última vez', async () => {
    await arrancar();
    await psn.importAll(CATALOGO);
    await psn.importTrophies(GT6);
    trofeos[0].earned = true; // sacó el platino
    trofeos[0].icon = 'https://psn/p2.png';

    const r = await psn.importTrophies(GT6);
    expect(r).toEqual({ added: 0, updated: 1, removed: 0, total: 3 });
    const plat = trofeosDe(GT6).find((x) => x.category === 'platino')!;
    expect(plat.done).toBeTrue();
    expect(plat.iconUrl).toBe('https://psn/p2.png');
    expect(trofeosDe(GT6).length).toBe(3); // sin duplicados
  });

  it('PSN manda en los dos sentidos: lo que la cuenta no tiene ganado vuelve a bloqueado', async () => {
    await arrancar();
    await psn.importAll(CATALOGO);
    await psn.importTrophies(GT6);
    const secreto = trofeosDe(GT6).find((x) => x.title === 'Secreto')!;
    checklist.toggle(secreto.id); // un estado viejo marcado a mano

    const r = await psn.importTrophies(GT6);
    expect(r.updated).toBe(1);
    expect(trofeosDe(GT6).find((x) => x.title === 'Secreto')!.done).toBeFalse();
  });

  it('se quitan los trofeos que PSN no tiene para el juego y los repetidos', async () => {
    await arrancar();
    await psn.importAll(CATALOGO);
    await psn.importTrophies(GT6);
    checklist.add(GT6.k, 'trophy', 'Inventado a mano');
    checklist.add(GT6.k, 'trophy', 'Primera carrera'); // duplicado
    expect(trofeosDe(GT6).length).toBe(5);

    const r = await psn.importTrophies(GT6);
    expect(r).toEqual({ added: 0, updated: 0, removed: 2, total: 3 });
    expect(trofeosDe(GT6).map((x) => x.title)).toEqual(['Leyenda de las pistas', 'Primera carrera', 'Secreto']);
  });

  it('un trofeo borrado por error vuelve al re-importar', async () => {
    await arrancar();
    await psn.importAll(CATALOGO);
    await psn.importTrophies(GT6);
    checklist.remove(trofeosDe(GT6)[0].id);
    const r = await psn.importTrophies(GT6);
    expect(r.added).toBe(1);
    expect(trofeosDe(GT6).length).toBe(3);
  });

  it('sin haber importado la lista, la busca una vez y recuerda el npCommId', async () => {
    await arrancar();
    await psn.importTrophies(GT6);
    expect(listas()).toBe(1);
    await psn.importTrophies(GT6);
    expect(listas()).toBe(1);
    expect(psn.forGame(GT6.k)?.npCommId).toBe('NPWR_GT6');
  });

  it('un juego que la cuenta no jugó explica por qué no hay trofeos', async () => {
    await arrancar();
    await expectAsync(psn.importTrophies(NIER)).toBeRejectedWithError(PsnError, /no aparece entre los títulos/);
  });

  it('si PSN no tiene trofeos para ese juego, muestra el mensaje de la función', async () => {
    await arrancar();
    await psn.importAll(CATALOGO);
    await expectAsync(psn.importTrophies(GTA4)).toBeRejectedWithError(PsnError, /no tiene trofeos cargados/);
  });
});
