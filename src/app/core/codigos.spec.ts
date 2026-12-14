import {
  edicionesDelProducto, juegoDeLosNombres, sugerenciaDelProducto, juegoDelProducto, limpiarTituloProducto, reedicionDelTitulo, reedicionesDe, regionesDelCodigo,
} from './codigos';
import { Edition, Game, Region } from './models';
import { normKey } from './psn-match';

function juego(t: string, ...eds: [string, Region][]): Game {
  const ediciones: Edition[] = eds.map(([id, r]) => ({ id, r, y: 2013 }));
  return { t, k: normKey(t), eds: ediciones, search: t.toLowerCase(), years: [2013], regions: eds.map((e) => e[1]), minYear: 2013 };
}
const FAR_CRY = juego('Far Cry Compilation', ['BLUS31393', 'NTSC-U']);
const FAR_CRY_3 = juego('Far Cry 3', ['BLUS30687', 'NTSC-U']);
const DEMONS = juego("Demon's Souls", ['BLUS30443', 'NTSC-U']);
const GTA4 = juego('Grand Theft Auto IV', ['BLUS30127', 'NTSC-U']);
const BO2 = juego('Call of Duty: Black Ops II', ['BLUS31011', 'NTSC-U']);
const CATALOGO = [FAR_CRY, FAR_CRY_3, DEMONS, GTA4, BO2];

describe('codigos (código de barras → juego)', () => {
  it('limpia el nombre que da la tienda', () => {
    expect(limpiarTituloProducto('FarCry Compilation (Sony PlayStation 3, 2013) PS3')).toBe('FarCry Compilation');
    expect(limpiarTituloProducto('Far Cry 3 - PlayStation 3')).toBe('Far Cry 3');
    expect(limpiarTituloProducto('NEW Sealed Grand Theft Auto IV PS3 Game')).toBe('Grand Theft Auto IV');
    expect(limpiarTituloProducto("Demon's Souls Greatest Hits [PlayStation 3]")).toBe("Demon's Souls");
    expect(limpiarTituloProducto('Dirt 3 Video Game For Sony Ps3 Scratch Free Disc (playstation 3) Free Shipping')).toBe('Dirt 3');
    expect(limpiarTituloProducto('Far Cry 3 for PlayStation 3')).toBe('Far Cry 3');
    expect(limpiarTituloProducto('Need for Speed: Rivals PS3')).toBe('Need for Speed: Rivals');
  });

  it('encuentra el juego del catálogo aunque la tienda lo escriba distinto', () => {
    expect(juegoDelProducto('FarCry Compilation (Sony PlayStation 3, 2013) PS3', CATALOGO)).toBe(FAR_CRY);
    expect(juegoDelProducto('Far Cry 3 - PlayStation 3', CATALOGO)).toBe(FAR_CRY_3);
    expect(juegoDelProducto('GTA IV (PS3)', CATALOGO)).toBe(GTA4);
    const dirt3 = juego('DiRT 3', ['BLUS30724', 'NTSC-U']);
    expect(juegoDelProducto('Dirt 3 Video Game For Sony Ps3 Scratch Free Disc (playstation 3) Free Shipping', [...CATALOGO, dirt3])).toBe(dirt3);
    expect(juegoDelProducto('Call of Duty: Black Ops II -- Standard Edition (Sony Playstation 3, 2012)', CATALOGO)).toBe(BO2);
  });

  it('la secuela en la otra numeración: «2» en la tienda, «II» en el catálogo, y al revés', () => {
    const AC2 = juego("Assassin's Creed II", ['BLUS30364', 'NTSC-U']);
    const AC1 = juego("Assassin's Creed", ['BLUS30089', 'NTSC-U']);
    const KZ2 = juego('Killzone 2', ['BCUS98116', 'NTSC-U']);
    const conAc = [...CATALOGO, AC1, AC2, KZ2];
    expect(juegoDelProducto("Assassin's Creed 2 (PS3)", conAc)).toBe(AC2);
    expect(juegoDelProducto('Killzone II - PlayStation 3', conAc)).toBe(KZ2);
    expect(juegoDelProducto('Grand Theft Auto 4 PS3', conAc)).toBe(GTA4);
    // lo que ya calzaba tal cual no cambia
    expect(juegoDelProducto('Far Cry 3 - PlayStation 3', conAc)).toBe(FAR_CRY_3);
  });

  it('Assassin\'s Creed II Greatest Hits americano (UPC 008888345343): una sola edición, se vincula sola', () => {
    const AC2 = juego("Assassin's Creed II", ['BLUS30364', 'NTSC-U'], ['BLES00669', 'PAL']);
    const g = juegoDelProducto("Assassin's Creed 2 (PS3)", [AC2])!;
    const { ediciones, seguro } = edicionesDelProducto('008888345343', "Assassin's Creed 2 (PS3)", g);
    expect(ediciones.map((e) => e.id)).toEqual(['BLUS30364']);
    expect(seguro).toBe(true);
  });

  it('Assassin\'s Creed Rogue americano (UPC 887256000134): sin la editora ni el género, se vincula sola', () => {
    const ROGUE = juego("Assassin's Creed: Rogue", ['BLUS31465', 'NTSC-U'], ['BLES02061', 'PAL']);
    const AC4 = juego("Assassin's Creed IV: Black Flag + Assassin's Creed: Rogue", ['BLES02204', 'PAL']);
    const titulo = 'Ubisoft Assassins Creed Rogue - Action/Adventure Game - PlayStation 3';
    const g = juegoDelProducto(titulo, [...CATALOGO, AC4, ROGUE])!;
    expect(g).toBe(ROGUE);
    const { ediciones, seguro } = edicionesDelProducto('887256000134', titulo, g);
    expect(ediciones.map((e) => e.id)).toEqual(['BLUS31465']);
    expect(seguro).toBe(true);
    // un juego que empieza como una editora no pierde la primera palabra si ya calzaba
    expect(juegoDelProducto('Far Cry 3 - PlayStation 3', [...CATALOGO, ROGUE])).toBe(FAR_CRY_3);
  });

  describe('reediciones que el catálogo guarda como otro juego (Batman: Arkham City GOTY)', () => {
    const AC = juego('Batman: Arkham City', ['BLUS30538', 'NTSC-U'], ['BLKS20310', 'NTSC-U'], ['BLES00926', 'PAL']);
    const GOTY = juego('Batman: Arkham City: Game of the Year Edition', ['BLUS30978', 'NTSC-U'], ['BLES01587', 'PAL']);
    const ASYLUM = juego('Batman: Arkham Asylum', ['BLUS30359', 'NTSC-U']);
    const CAT = [...CATALOGO, AC, GOTY, ASYLUM];

    it('el título viene cortado y la edición está en las ofertas (UPC 883929240814): se vincula sola a la GOTY', () => {
      const titulo = 'Batman: Arkham City -';
      const ofertas = [
        'Batman Arkham City Game of the Year Edition PS3  by PS3',
        'Batman: Arkham City Game of the Year Edition for PlayStation 3',
        'Batman: Arkham City -',
      ];
      expect(juegoDelProducto(titulo, CAT)).toBe(AC);
      const g = juegoDeLosNombres(titulo, ofertas, CAT)!;
      expect(g).toBe(GOTY);
      const { ediciones, seguro } = edicionesDelProducto('883929240814', [titulo, ...ofertas].join(' | '), g);
      expect(ediciones.map((e) => e.id)).toEqual(['BLUS30978']);
      expect(seguro).toBe(true);
    });

    it('la sugerencia del escáner: con ofertas se vincula sola; sin ofertas pregunta, porque la GOTY es posible', () => {
      const conOfertas = sugerenciaDelProducto('883929240814', 'Batman: Arkham City -', ['Batman: Arkham City Game of the Year Edition'], CAT)!;
      expect(conOfertas.juego).toBe(GOTY);
      expect(conOfertas.seguro).toBe(true);
      const sinOfertas = sugerenciaDelProducto('883929240814', 'Batman: Arkham City -', [], CAT)!;
      expect(sinOfertas.juego).toBe(AC);
      expect(sinOfertas.seguro).toBe(false);
      expect(sinOfertas.reediciones.map((r) => r.eds.map((e) => e.id))).toEqual([['BLUS30978']]);
      expect(sugerenciaDelProducto('0', 'Auriculares', [], CAT)).toBeNull();
    });

    it('sin ofertas queda el juego común, y la GOTY se ofrece aparte', () => {
      expect(juegoDeLosNombres('Batman: Arkham City', [], CAT)).toBe(AC);
      expect(reedicionesDe(AC, CAT)).toEqual([{ juego: GOTY, marca: 'Game of the Year Edition' }]);
      // otro juego de la saga o una secuela no es una reedición
      expect(reedicionesDe(ASYLUM, CAT)).toEqual([]);
      expect(reedicionesDe(FAR_CRY, CAT)).toEqual([]);
    });
  });

  it('no sugiere nada si el producto es de otra consola o no está en el catálogo', () => {
    expect(juegoDelProducto('Far Cry 3 - Xbox 360', CATALOGO)).toBeUndefined();
    expect(juegoDelProducto('Auriculares inalámbricos', CATALOGO)).toBeUndefined();
    expect(juegoDelProducto('PS3', CATALOGO)).toBeUndefined();
  });

  it('la región de la caja sale del prefijo del código (Sony puede ser de las dos)', () => {
    expect(regionesDelCodigo('008888349075')).toEqual(['NTSC-U']); // UPC de Ubisoft EE. UU.
    expect(regionesDelCodigo('3307215665639')).toEqual(['PAL']); // Ubisoft Francia
    expect(regionesDelCodigo('5030930123456')).toEqual(['PAL']); // EA Reino Unido
    expect(regionesDelCodigo('711719117742')).toEqual(['NTSC-U', 'PAL']); // Sony: lo usa también en Europa
    expect(regionesDelCodigo('4976219123456')).toEqual(['NTSC-J', 'NTSC-A']);
    expect(regionesDelCodigo('8809123456789')).toEqual(['NTSC-K']);
    expect(regionesDelCodigo('7791234567898')).toEqual(['NTSC-U']); // Argentina: ediciones americanas
    expect(regionesDelCodigo('96385074')).toBeNull(); // EAN-8: no alcanza
  });

  describe('qué edición es la caja', () => {
    const FC3: Game = {
      ...juego('Far Cry 3'),
      eds: [
        { id: 'BLUS30687', r: 'NTSC-U', y: 0 },
        { id: 'BLES01138', r: 'PAL', y: 2012 },
        { id: 'BLES01137', r: 'PAL', y: 2019 },
        { id: 'BLJM60532', r: 'NTSC-J', y: 2013 },
        { id: 'BLJM61164', r: 'NTSC-J', y: 2014, ft: 'Far Cry 3 (UBI the Best)', v: 'The Best' },
      ],
    };
    const UC2: Game = {
      ...juego('Uncharted 2: Among Thieves'),
      eds: [
        { id: 'BCUS90641', r: 'NTSC-U', y: 2009, ft: 'Uncharted 2: Among Thieves (Game of the Year Edition) (Greatest Hits)', v: 'Greatest Hits' },
        { id: 'BCUS98123', r: 'NTSC-U', y: 2009 },
        { id: 'BCUS98257', r: 'NTSC-U', y: 2010, ft: 'Uncharted 2: Among Thieves (Game of the Year Edition)' },
      ],
    };
    const ids = (r: { ediciones: Edition[] }) => r.ediciones.map((e) => e.id);

    it('una sola posible en la región del código: se vincula sin preguntar', () => {
      const r = edicionesDelProducto('008888501234', 'Far Cry 3 - PlayStation 3', FC3);
      expect(ids(r)).toEqual(['BLUS30687']);
      expect(r.seguro).toBe(true);
      expect(edicionesDelProducto('008888349075', 'FarCry Compilation (Sony PlayStation 3, 2013) PS3', FAR_CRY).seguro).toBe(true);
    });

    it('varias de la misma región: se ofrecen solo esas, para elegir', () => {
      const r = edicionesDelProducto('3307215665639', 'Far Cry 3 PS3', FC3);
      expect(ids(r)).toEqual(['BLES01138', 'BLES01137']);
      expect(r.seguro).toBe(false);
    });

    it('la reedición que nombra la tienda, o la común si no nombra ninguna', () => {
      expect(ids(edicionesDelProducto('4949123456789', 'Far Cry 3 (UBI the Best)', FC3))).toEqual(['BLJM61164']);
      expect(ids(edicionesDelProducto('4949123456789', 'Far Cry 3', FC3))).toEqual(['BLJM60532']);
      expect(ids(edicionesDelProducto('711719123451', 'Uncharted 2: Among Thieves Game of the Year Edition', UC2))).toEqual(['BCUS98257']);
      expect(ids(edicionesDelProducto('711719123451', 'Uncharted 2 Among Thieves GOTY Edition Greatest Hits', UC2))).toEqual(['BCUS90641']);
      expect(ids(edicionesDelProducto('711719123451', 'Uncharted 2: Among Thieves', UC2))).toEqual(['BCUS98123']);
    });

    it('si el código es de otra región que la única edición del catálogo, pregunta', () => {
      const r = edicionesDelProducto('3307215665639', 'Far Cry Compilation PS3', FAR_CRY);
      expect(ids(r)).toEqual(['BLUS31393']);
      expect(r.seguro).toBe(false);
    });
  });

  describe('reediciones (Platinum y compañía)', () => {
    const AC: Game = {
      ...juego("Assassin's Creed"),
      eds: [
        { id: 'BLUS30089', r: 'NTSC-U', y: 2007 },
        { id: 'BLUS30096', r: 'NTSC-U', y: 2007, ft: "Assassin's Creed (Limited Edition)", v: 'Edición limitada' },
        { id: 'BLES00158', r: 'PAL', y: 2007 },
        { id: 'BLES00199', r: 'PAL', y: 2007 },
        { id: 'BLES00288', r: 'PAL', y: 2007 },
      ],
    };
    const AC2 = juego("Assassin's Creed II", ['BLES00669', 'PAL']);

    it('la tienda escribe «Assassin Creed» (sin el apóstrofo) y igual se reconoce', () => {
      expect(juegoDelProducto('Assassin Creed - Platinum - Ps3 - Sealed', [AC, AC2, ...CATALOGO])).toBe(AC);
      expect(juegoDelProducto('Assassins Creed II PS3', [AC, AC2])).toBe(AC2);
    });

    it('nombra la reedición que dice la tienda', () => {
      expect(reedicionDelTitulo('Assassin Creed - Platinum - Ps3 - Sealed')).toBe('Platinum');
      expect(reedicionDelTitulo('Uncharted 2 Greatest Hits')).toBe('Greatest Hits');
      expect(reedicionDelTitulo('Darksiders Favoritos PS3')).toBe('Favoritos');
      expect(limpiarTituloProducto('Darksiders Favoritos PS3')).toBe('Darksiders');
      expect(reedicionDelTitulo('Far Cry 3 (UBI the Best)')).toBe('The Best');
      expect(reedicionDelTitulo('Far Cry 3 - PlayStation 3')).toBeNull();
    });

    it('la Platinum europea no es otra edición del catálogo: se ofrecen las europeas y queda como variante', () => {
      const r = edicionesDelProducto('3307210450999', 'Assassin Creed - Platinum - Ps3 - Sealed', AC);
      expect(r.ediciones.map((e) => e.id)).toEqual(['BLES00158', 'BLES00199', 'BLES00288']);
      expect(r.variante).toBe('Platinum');
      expect(r.seguro).toBe(false);
    });

    it('si el catálogo sí la separa (The Best japonesa), es esa edición y no una variante', () => {
      const FC3J: Game = {
        ...juego('Far Cry 3'),
        eds: [
          { id: 'BLJM60532', r: 'NTSC-J', y: 2013 },
          { id: 'BLJM61164', r: 'NTSC-J', y: 2014, ft: 'Far Cry 3 (UBI the Best)', v: 'The Best' },
        ],
      };
      const r = edicionesDelProducto('4949123456789', 'Far Cry 3 UBI the Best', FC3J);
      expect(r.ediciones.map((e) => e.id)).toEqual(['BLJM61164']);
      expect(r.variante).toBeNull();
    });
  });
});
