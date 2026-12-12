import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { AuthService } from './auth.service';
import { PromocionalesService, esCodigoGenerico } from './promocionales.service';
import { errorCodigo } from './validacion';

describe('Copias promocionales (código genérico «Not for Resale»)', () => {
  beforeEach(() => {
    localStorage.removeItem('ps3_promocionales_v1');
    localStorage.removeItem('ps3_promocionales_last_uid');
    TestBed.configureTestingModule({
      providers: [{ provide: AuthService, useValue: { ready: signal(true), user: signal(null) } }],
    });
  });

  it('reconoce el código de ceros (UPC y EAN) y no uno común', () => {
    expect(esCodigoGenerico('000000000000')).toBe(true);
    expect(esCodigoGenerico('0000000000000')).toBe(true);
    expect(esCodigoGenerico('008888349075')).toBe(false);
    // el código de ceros es válido (dígito verificador 0): la cámara y la entrada manual lo aceptan
    expect(errorCodigo('0 00000 00000 0')).toBeNull();
  });

  it('guarda las copias, la última primero y sin repetir', () => {
    const svc = TestBed.inject(PromocionalesService);
    svc.agregar('BLUS30838');
    svc.agregar('BLES01432');
    svc.agregar('BLUS30838');
    expect(svc.serials()).toEqual(['BLUS30838', 'BLES01432']);
    expect(svc.es('BLES01432')).toBe(true);
    svc.quitar('BLES01432');
    expect(svc.es('BLES01432')).toBe(false);
    expect(JSON.parse(localStorage.getItem('ps3_promocionales_v1')!)).toEqual(['BLUS30838']);
  });
});
