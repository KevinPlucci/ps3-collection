import { EN } from './i18n.en';
import { elegirIdioma, idioma, t } from './i18n';

describe('i18n (español / inglés)', () => {
  afterEach(() => {
    elegirIdioma('es');
    localStorage.removeItem('ps3_idioma_v1');
  });

  it('en español devuelve el texto tal cual, con los datos insertados', () => {
    elegirIdioma('es');
    expect(t('Agregado a Míos: {0}', 'Far Cry 3')).toBe('Agregado a Míos: Far Cry 3');
    expect(t('Importado: {0} ediciones, {1} en wishlist, {2} códigos, {3} juegos con horas.', 3, 1, 0, 2))
      .toBe('Importado: 3 ediciones, 1 en wishlist, 0 códigos, 2 juegos con horas.');
  });

  it('en inglés usa el diccionario y recuerda la elección', () => {
    elegirIdioma('en');
    expect(idioma()).toBe('en');
    expect(localStorage.getItem('ps3_idioma_v1')).toBe('en');
    expect(document.documentElement.lang).toBe('en');
    expect(t('Agregado a Míos: {0}', 'Far Cry 3')).toBe('Added to Mine: Far Cry 3');
    expect(t('Mi colección')).toBe('My collection');
  });

  it('una frase sin traducir queda en español (nunca una clave rara en pantalla)', () => {
    elegirIdioma('en');
    expect(t('Frase que nadie tradujo')).toBe('Frase que nadie tradujo');
  });

  it('cada traducción conserva los mismos datos {0}, {1}… que el original', () => {
    const rotas = Object.entries(EN).filter(([es, en]) => {
      const datos = (s: string) => (s.match(/\{\d+\}/g) ?? []).sort().join();
      return datos(es) !== datos(en);
    });
    expect(rotas).toEqual([]);
  });
});
