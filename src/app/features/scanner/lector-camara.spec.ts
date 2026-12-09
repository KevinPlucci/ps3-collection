import { mensajeErrorCamara } from './lector-camara';

describe('mensajeErrorCamara', () => {
  const error = (name: string) => new DOMException('x', name);

  it('dice por qué no se prendió la cámara', () => {
    expect(mensajeErrorCamara(error('NotAllowedError'))).toContain('No diste permiso');
    expect(mensajeErrorCamara(error('NotFoundError'))).toContain('No se encontró ninguna cámara');
    expect(mensajeErrorCamara(error('NotReadableError'))).toContain('en uso por otra aplicación');
    expect(mensajeErrorCamara(new Error('raro'))).toContain('No se pudo prender la cámara');
    expect(mensajeErrorCamara(undefined)).toContain('No se pudo prender la cámara');
  });
});
