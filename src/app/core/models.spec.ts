import { coincideBusqueda, coverUrl, coverUrls, normalize, textoBusqueda } from './models';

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

describe('coincideBusqueda', () => {
  const ac = textoBusqueda("Assassin's Creed BLES00158");
  it('encuentra el juego aunque se escriba sin apóstrofo o en otro orden', () => {
    expect(coincideBusqueda(ac, 'assassin creed')).toBeTrue();
    expect(coincideBusqueda(ac, 'Assassins creed')).toBeTrue();
    expect(coincideBusqueda(ac, 'creed assassin')).toBeTrue();
    expect(coincideBusqueda(ac, 'bles00158')).toBeTrue();
  });
  it('todas las palabras tienen que estar', () => {
    expect(coincideBusqueda(ac, 'assassin creed ii')).toBeFalse();
    expect(coincideBusqueda(ac, '   ')).toBeFalse();
  });
});
