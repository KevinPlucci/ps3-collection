import {
  Game, iconoTrofeo, coincideBusqueda, coverUrl, coverUrls, indicePorSerial, normalize, textoBusqueda, variantesBusqueda,
} from './models';

describe('indicePorSerial', () => {
  const juego = (t: string, ...ids: string[]): Game => ({
    t, k: t, eds: ids.map((id) => ({ id, r: 'PAL', y: 2010 })), search: '', years: [], regions: ['PAL'], minYear: 0,
  });

  it('cada serial lleva a su edición y a su juego', () => {
    const gt5 = juego('Gran Turismo 5', 'BCES00569', 'BCUS98114');
    const demons = juego("Demon's Souls", 'BLES00932');
    const indice = indicePorSerial([gt5, demons]);
    expect(indice.size).toBe(3);
    expect(indice.get('BCUS98114')).toEqual({ game: gt5, edition: gt5.eds[1] });
    expect(indice.get('BLES00932')?.game).toBe(demons);
  });

  it('un serial que no está en el catálogo no devuelve nada', () => {
    expect(indicePorSerial([]).get('BLES00932')).toBeUndefined();
  });
});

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
  it('acepta el serial como está impreso en el lomo de la caja', () => {
    const edi = textoBusqueda('Escape Dead Island BLUS31433');
    expect(coincideBusqueda(edi, 'BLUS 31433S')).toBe(true);
    expect(coincideBusqueda(edi, 'BLUS-31433')).toBe(true);
    expect(coincideBusqueda(edi, '31433S')).toBe(true);
    expect(coincideBusqueda(textoBusqueda('Call of Duty: Black Ops II BLUS31011'), 'BLUS 31011GY')).toBe(true);
    expect(coincideBusqueda(edi, 'BLUS 31434')).toBe(false);
  });
  it('todas las palabras tienen que estar', () => {
    expect(coincideBusqueda(ac, 'assassin creed ii')).toBe(false);
    expect(coincideBusqueda(ac, '   ')).toBe(false);
  });
});

describe('variantesBusqueda', () => {
  const texto = (t: string) => textoBusqueda(t + ' ' + variantesBusqueda(t));
  const bo3 = texto('Call of Duty: Black Ops III');
  it('el número se encuentra en romanos o en arábigos', () => {
    expect(coincideBusqueda(bo3, 'cod black ops 3')).toBe(true);
    expect(coincideBusqueda(texto('Final Fantasy 13'), 'final fantasy xiii')).toBe(true);
  });
  it('por las siglas de cada parte del título, con su número', () => {
    expect(coincideBusqueda(bo3, 'bo3')).toBe(true);
    expect(coincideBusqueda(bo3, 'cod bo3')).toBe(true);
    expect(coincideBusqueda(texto('Grand Theft Auto V'), 'gta5')).toBe(true);
    expect(coincideBusqueda(texto('Grand Theft Auto V'), 'gtav')).toBe(true);
    expect(coincideBusqueda(texto('The Last of Us'), 'tlou')).toBe(true);
    expect(coincideBusqueda(texto("Uncharted 3: Drake's Deception"), 'dd')).toBe(true);
  });
  it('no confunde entregas', () => {
    expect(coincideBusqueda(texto('Call of Duty: Black Ops II'), 'bo3')).toBe(false);
    // el 3 de un serial no cuenta como el número de la entrega
    expect(coincideBusqueda(textoBusqueda('Call of Duty: Black Ops II BLUS31011'), 'black ops 3')).toBe(false);
    expect(coincideBusqueda(textoBusqueda('Call of Duty: Black Ops II BLUS31011'), '31011')).toBe(true);
    expect(variantesBusqueda('Halo')).toBe('');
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
