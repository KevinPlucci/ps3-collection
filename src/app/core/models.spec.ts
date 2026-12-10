import { iconoTrofeo, coincideBusqueda, coverUrl, coverUrls, normalize, textoBusqueda } from './models';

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
    expect(coincideBusqueda(ac, 'assassin creed')).toBe(true);
    expect(coincideBusqueda(ac, 'Assassins creed')).toBe(true);
    expect(coincideBusqueda(ac, 'creed assassin')).toBe(true);
    expect(coincideBusqueda(ac, 'bles00158')).toBe(true);
  });
  it('todas las palabras tienen que estar', () => {
    expect(coincideBusqueda(ac, 'assassin creed ii')).toBe(false);
    expect(coincideBusqueda(ac, '   ')).toBe(false);
  });
});

describe('iconoTrofeo', () => {
  it('los íconos de trofeos de Sony van por nuestro proxy con caché', () => {
    expect(iconoTrofeo('https://image.api.playstation.com/trophy/np/NPWR01727_00_ABC123/DEF456.PNG'))
      .toBe('/trofeo/NPWR01727_00_ABC123/DEF456.PNG');
  });

  it('otra URL queda igual', () => {
    expect(iconoTrofeo('https://psn-rsc.prod.dl.playstation.net/trofeo.png')).toBe('https://psn-rsc.prod.dl.playstation.net/trofeo.png');
  });
});
