import { juegoDelProducto, limpiarTituloProducto } from './codigos';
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
  });

  it('encuentra el juego del catálogo aunque la tienda lo escriba distinto', () => {
    expect(juegoDelProducto('FarCry Compilation (Sony PlayStation 3, 2013) PS3', CATALOGO)).toBe(FAR_CRY);
    expect(juegoDelProducto('Far Cry 3 - PlayStation 3', CATALOGO)).toBe(FAR_CRY_3);
    expect(juegoDelProducto('GTA IV (PS3)', CATALOGO)).toBe(GTA4);
    expect(juegoDelProducto('Call of Duty: Black Ops II -- Standard Edition (Sony Playstation 3, 2012)', CATALOGO)).toBe(BO2);
  });

  it('no sugiere nada si el producto es de otra consola o no está en el catálogo', () => {
    expect(juegoDelProducto('Far Cry 3 - Xbox 360', CATALOGO)).toBeUndefined();
    expect(juegoDelProducto('Auriculares inalámbricos', CATALOGO)).toBeUndefined();
    expect(juegoDelProducto('PS3', CATALOGO)).toBeUndefined();
  });
});
