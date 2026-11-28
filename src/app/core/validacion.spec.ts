import {
  errorCodigo, errorEmail, errorNombre, errorNpsso, extraerNpsso, leerPrecio, normalizarEmail,
  normalizarNombre, passwordOk, reglasPassword, sanearWishItem, vinculoValido,
} from './validacion';

describe('validacion', () => {
  it('email: acepta los normales', () => {
    for (const e of ['nombre@gmail.com', 'a.b+ps3@mail.com.ar', 'x_y-z@sub.dominio.io', ' Kevin@Hotmail.com ']) {
      expect(errorEmail(e)).withContext(e).toBeNull();
    }
    expect(normalizarEmail(' Kevin@Hotmail.COM ')).toBe('kevin@hotmail.com');
  });

  it('email: rechaza cualquier cosa que no sea un email', () => {
    const malos = [
      '', '   ', 'hola', 'hola@', '@gmail.com', 'a@b', 'a@b.c', 'a@@b.com', 'a@b@c.com',
      'nombre @gmail.com', 'nombre@gmail .com', 'nombre@gmail,com', '.nombre@gmail.com',
      'nom..bre@gmail.com', 'nombre.@gmail.com', 'nombre@-gmail.com', 'nombre@gmail-.com',
      'nombre@gmail.c0m', '<script>@x.com', 'ñandú@gmail.com', 'a'.repeat(65) + '@gmail.com',
      'a@' + 'b'.repeat(250) + '.com',
    ];
    for (const e of malos) expect(errorEmail(e)).withContext(e).not.toBeNull();
  });

  it('nombre y apellido: letras, con tildes, apóstrofos y guiones entre palabras', () => {
    for (const n of ['Kevin', 'José María', "O'Connor", 'Pérez-Ñúñez', 'Zoë']) {
      expect(errorNombre(n, 'nombre')).withContext(n).toBeNull();
    }
    for (const n of ['', 'K', 'Kevin2', 'Kev!n', '-Kevin', 'Kevin-', "Ke''vin", '<b>', 'a'.repeat(41)]) {
      expect(errorNombre(n, 'nombre')).withContext(n).not.toBeNull();
    }
    expect(normalizarNombre('  José   María ')).toBe('José María');
  });

  it('contraseña: 8 a 72, 4 letras, 2 números, 1 especial, sin espacios en los bordes', () => {
    expect(passwordOk('abcd12!x')).toBeTrue();
    expect(passwordOk('abc12!x')).toBeFalse();
    expect(passwordOk('abcdefg!')).toBeFalse();
    expect(passwordOk('abcd1234')).toBeFalse();
    expect(passwordOk(' abcd12!x')).toBeFalse();
    expect(reglasPassword('ab!1' + 'x'.repeat(69)).len).toBeFalse();
  });

  it('npsso: 64 letras y números; acepta pegar la respuesta de Sony entera', () => {
    const t = 'Ab3'.repeat(21) + 'Z';
    expect(errorNpsso(t)).toBeNull();
    expect(extraerNpsso(`{"npsso":"${t}"}`)).toBe(t);
    expect(extraerNpsso(` "${t}" `)).toBe(t);
    expect(errorNpsso(`{"npsso":"${t}"}`)).toBeNull();
    expect(errorNpsso(t.slice(1))).toContain('63');
    expect(errorNpsso(t.slice(1) + '!')).not.toBeNull();
    expect(errorNpsso('')).not.toBeNull();
  });

  it('código de barras: solo números, largo de EAN/UPC y dígito verificador', () => {
    expect(errorCodigo('4006381333931')).toBeNull(); // EAN-13
    expect(errorCodigo('0360-0029 1452')).toBeNull(); // UPC-A con guion y espacio
    expect(errorCodigo('96385074')).toBeNull(); // EAN-8 / UPC-E: sin verificador
    expect(errorCodigo('4006381333932')).toContain('último dígito');
    expect(errorCodigo('40063813339')).toContain('8, 12 o 13');
    expect(errorCodigo('40063813339A1')).toContain('solo números');
    expect(errorCodigo('')).not.toBeNull();
  });

  it('precio: vacío es sin tope; positivo, con tope y con coma decimal', () => {
    expect(leerPrecio('')).toEqual({});
    expect(leerPrecio('25')).toEqual({ valor: 25 });
    expect(leerPrecio('19,999')).toEqual({ valor: 20 });
    expect(leerPrecio('0').error).toBeDefined();
    expect(leerPrecio('-5').error).toBeDefined();
    expect(leerPrecio('1e9').error).toBeDefined();
    expect(leerPrecio('', true).error).toBeDefined(); // texto que el input number no pudo leer
  });

  it('respaldo: sanea la wishlist y descarta vínculos inválidos', () => {
    expect(sanearWishItem({ k: 'demonssouls', priority: 9, region: 'MARTE', maxPrice: -3, extra: 'x' }))
      .toEqual(jasmine.objectContaining({ k: 'demonssouls', priority: 3 }));
    const w = sanearWishItem({ k: 'gt6', priority: 1, region: 'PAL', maxPrice: 30, added: '2026-01-02T10:00' });
    expect(w).toEqual({ k: 'gt6', priority: 1, region: 'PAL', maxPrice: 30, added: '2026-01-02' });
    expect(Object.keys(sanearWishItem({ k: 'a', extra: 1 })!)).not.toContain('extra');
    // la edición exacta que se busca: solo un serial de PS3
    expect(sanearWishItem({ k: 'gt6', serial: 'BCES01893', region: 'PAL' })?.serial).toBe('BCES01893');
    expect(sanearWishItem({ k: 'gt6', serial: "x'; drop table--" })?.serial).toBeUndefined();
    expect(sanearWishItem({ k: 5 })).toBeNull();
    expect(sanearWishItem('texto')).toBeNull();
    expect(vinculoValido('4006381333931', 'BLUS30490')).toBeTrue();
    expect(vinculoValido('abc', 'BLUS30490')).toBeFalse();
    expect(vinculoValido('4006381333931', '<img src=x>')).toBeFalse();
  });
});
