import { TestBed } from '@angular/core/testing';
import { FakeDb, hasta, provideFakeBackend } from '../testing/fake-supabase';
import { BarcodeService } from './barcode.service';

const UID = 'usuario-codigos';
const EDICIONES = ['BLES00158', 'BLUS30089', 'BLUS31393'];
const LS = [
  'ps3_barcodes_v1', 'ps3_barcodes_covers_v1', 'ps3_barcodes_variantes_v1',
  'ps3_barcodes_last_uid', 'ps3_barcodes_pendientes_v1',
];
const AC_PLATINUM = '3307210450999';
const AC_ORIGINAL = '3307210263490';

describe('BarcodeService (reedición de la caja)', () => {
  let db: FakeDb;

  async function abrirApp(nube: Record<string, unknown>[] = []) {
    localStorage.setItem('ps3_barcodes_last_uid', UID);
    db = new FakeDb();
    db.tablas['editions'] = EDICIONES.map((serial_code, i) => ({ id: i + 1, serial_code }));
    db.tablas['barcode_links'] = nube;
    TestBed.configureTestingModule({ providers: provideFakeBackend(db, UID) });
    const svc = TestBed.inject(BarcodeService);
    TestBed.tick();
    await hasta(() => svc.synced());
    return svc;
  }
  const idDe = (serial: string) => EDICIONES.indexOf(serial) + 1;
  const filaDe = (ean: string) => db.tablas['barcode_links'].find((f) => f['ean'] === ean);

  beforeEach(() => LS.forEach((k) => localStorage.removeItem(k)));
  afterEach(() => LS.forEach((k) => localStorage.removeItem(k)));

  it('la Platinum queda anotada en el vínculo y sube a la nube', async () => {
    const svc = await abrirApp();
    svc.link(AC_PLATINUM, 'BLES00158', undefined, 'Platinum');
    expect(svc.varianteDe(AC_PLATINUM)).toBe('Platinum');
    expect(svc.varianteFor('BLES00158')).toBe('Platinum');
    await hasta(() => filaDe(AC_PLATINUM) !== undefined);
    expect(filaDe(AC_PLATINUM)?.['variante']).toBe('Platinum');
    expect(filaDe(AC_PLATINUM)?.['edition_id']).toBe(idDe('BLES00158'));
  });

  it('la caja original de la misma edición no tiene reedición', async () => {
    const svc = await abrirApp();
    svc.link(AC_ORIGINAL, 'BLES00158');
    expect(svc.varianteDe(AC_ORIGINAL)).toBeUndefined();
    expect(svc.varianteFor('BLES00158')).toBeUndefined();
    await hasta(() => filaDe(AC_ORIGINAL) !== undefined);
    expect(filaDe(AC_ORIGINAL)?.['variante']).toBeNull();
  });

  it('volver a vincular sin reedición la borra, y desvincular también', async () => {
    const svc = await abrirApp();
    svc.link(AC_PLATINUM, 'BLES00158', undefined, 'Platinum');
    svc.link(AC_PLATINUM, 'BLES00158');
    expect(svc.varianteDe(AC_PLATINUM)).toBeUndefined();
    svc.link(AC_PLATINUM, 'BLES00158', undefined, 'Platinum');
    svc.unlink(AC_PLATINUM);
    expect(svc.varianteDe(AC_PLATINUM)).toBeUndefined();
    expect(localStorage.getItem('ps3_barcodes_variantes_v1')).toBe('{}');
  });

  it('en otro dispositivo, la reedición llega con el vínculo desde la nube', async () => {
    const svc = await abrirApp([
      { user_id: UID, ean: AC_PLATINUM, edition_id: idDe('BLES00158'), cover_url: null, variante: 'Platinum' },
      { user_id: UID, ean: '008888349075', edition_id: idDe('BLUS31393'), cover_url: null, variante: null },
    ]);
    expect(svc.lookup(AC_PLATINUM)).toBe('BLES00158');
    expect(svc.varianteFor('BLES00158')).toBe('Platinum');
    expect(svc.varianteFor('BLUS31393')).toBeUndefined();
  });
});
