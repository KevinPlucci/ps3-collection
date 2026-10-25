import { MatchableGame, PsnTitleIndex, findPsnName, normKey } from './psn-match';

const juego = (t: string, k = normKey(t), fts: string[] = []): MatchableGame =>
  ({ t, k, eds: fts.length ? fts.map((ft) => ({ ft })) : [{}] });

describe('normKey', () => {
  it('trata ® ™ © como separadores (regresión: "Gran Turismo®6")', () => {
    expect(normKey('Gran Turismo®6')).toBe('gran turismo 6');
    expect(normKey('Killzone™2')).toBe('killzone 2');
  });

  it('saca acentos y signos, y colapsa espacios', () => {
    expect(normKey('  Pokémon:  Edición — Ñandú ')).toBe('pokemon edicion nandu');
  });
});

describe('PsnTitleIndex', () => {
  const gt6 = juego('Gran Turismo 6');
  const gta4 = juego('Grand Theft Auto IV');
  const cod = juego('Call of Duty: Black Ops');
  const index = new PsnTitleIndex([gt6, gta4, cod]);

  it('cruza títulos que PSN escribe con símbolos pegados', () => {
    expect(index.find('Gran Turismo®6')).toBe(gt6);
  });

  it('expande las abreviaturas que usa PSN', () => {
    expect(index.find('GTA IV')).toBe(gta4);
    expect(index.find('COD: Black Ops')).toBe(cod);
  });

  it('tolera diferencias de espaciado', () => {
    expect(index.find('GranTurismo 6')).toBe(gt6);
  });

  it('no inventa coincidencias', () => {
    expect(index.find('Uncharted 2')).toBeUndefined();
  });

  it('descarta claves ambiguas en vez de elegir cualquiera', () => {
    const a = juego('Spider Man');
    const b = juego('Spiderman');
    const idx = new PsnTitleIndex([a, b]);
    expect(idx.find('Spider Man')).toBe(a);   // exacta: sin ambigüedad
    expect(idx.find('SPIDER-MAN')).toBe(a);   // normaliza igual que "spider man"
    expect(idx.find('Spi derman')).toBeUndefined(); // solo por la capa sin espacios: ambiguo
  });

  it('también conoce a un juego por el título completo de sus ediciones', () => {
    const g = juego('2010 FIFA World Cup South Africa', undefined, ['2010 FIFA World Cup: Minami Africa Taikai']);
    expect(new PsnTitleIndex([g]).find('2010 FIFA World Cup Minami Africa Taikai')).toBe(g);
  });
});

describe('findPsnName', () => {
  it('encuentra cómo llama PSN a un juego del catálogo', () => {
    const names = ['Uncharted 2: Among Thieves', 'Gran Turismo®6'];
    expect(findPsnName(juego('Gran Turismo 6'), names)).toBe('Gran Turismo®6');
  });

  it('devuelve undefined si la cuenta no lo jugó', () => {
    expect(findPsnName(juego('Gran Turismo 6'), ['Killzone 2'])).toBeUndefined();
  });
});
