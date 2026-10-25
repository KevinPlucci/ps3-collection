import { coverUrl, coverUrls, normalize } from './models';

describe('coverUrls', () => {
  it('con el idioma resuelto en el build pide una sola URL', () => {
    expect(coverUrls('BLUS30610', 'US')).toEqual(['/cover/US/BLUS30610.jpg']);
  });

  it('con c = 0 (sin arte en GameTDB) no pide nada', () => {
    expect(coverUrls('BLJS93008', 0)).toEqual([]);
  });

  it('sin resolver prueba los idiomas según la región del serial', () => {
    expect(coverUrls('BLJS93008')).toEqual([
      coverUrl('BLJS93008', 'JA'), coverUrl('BLJS93008', 'EN'), coverUrl('BLJS93008', 'US'),
    ]);
    expect(coverUrls('BLES01038')[0]).toBe('/cover/EN/BLES01038.jpg');
  });

  it('una letra de región desconocida cae en la cadena por defecto', () => {
    expect(coverUrls('XCZZ00001').length).toBe(3);
  });
});

describe('normalize', () => {
  it('saca acentos y pasa a minúsculas', () => {
    expect(normalize('Pokémon ÉDICIÓN')).toBe('pokemon edicion');
  });
});
