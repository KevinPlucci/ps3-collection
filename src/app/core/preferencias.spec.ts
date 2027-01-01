import { guardarPreferencia, leerPreferencia } from './preferencias';

describe('preferencias del dispositivo', () => {
  const CLAVE = 'ps3_prueba_v1';

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.removeItem(CLAVE);
  });

  it('guarda el texto tal cual y lo devuelve; sin guardar es null', () => {
    expect(leerPreferencia(CLAVE)).toBeNull();
    guardarPreferencia(CLAVE, 'claro');
    expect(localStorage.getItem(CLAVE)).toBe('claro');
    expect(leerPreferencia(CLAVE)).toBe('claro');
  });

  it('sin almacenamiento no falla: lee null y guardar no hace nada', () => {
    const bloqueado = vi.fn(() => {
      throw new DOMException('bloqueado', 'SecurityError');
    });
    vi.stubGlobal('localStorage', { getItem: bloqueado, setItem: bloqueado });
    expect(leerPreferencia(CLAVE)).toBeNull();
    expect(() => guardarPreferencia(CLAVE, 'claro')).not.toThrow();
    expect(bloqueado).toHaveBeenCalledTimes(2);
  });
});
