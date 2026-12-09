import { Game } from './models';
import { normKey } from './psn-match';
import { wishlistCsv, wishlistTexto } from './wishlist-export';

const juego = (t: string): Game => ({
  t, k: normKey(t), eds: [{ id: 'BLUS30978', r: 'NTSC-U', y: 2012, ft: 'Batman: Arkham City GOTY' }],
  search: t.toLowerCase(), years: [2012], regions: ['NTSC-U'], minYear: 2012,
});
const BATMAN = juego('Batman: Arkham City: Game of the Year Edition');
const DEMONS = juego("Demon's Souls");
const filas = [
  { wish: { k: BATMAN.k, priority: 1 as const, serial: 'BLUS30978', region: 'NTSC-U' as const, maxPrice: 20.5, added: '2026-12-01T10:00:00Z' }, game: BATMAN, edicion: BATMAN.eds[0] },
  { wish: { k: DEMONS.k, priority: 5 as const, region: 'PAL' as const, added: '2026-12-02' }, game: DEMONS },
];
const usd = (n: number) => `US$ ${n}`;

describe('exportar la wishlist', () => {
  it('CSV con edición buscada, prioridad y tope (comillas escapadas, BOM para Excel)', () => {
    const csv = wishlistCsv(filas, usd);
    expect(csv.startsWith('﻿')).toBeTrue();
    const lineas = csv.slice(1).split('\r\n');
    expect(lineas[0]).toBe('Juego;Edición buscada;Prioridad;Precio máximo (US$);Precio máximo;Agregado');
    expect(lineas[1]).toBe('"Batman: Arkham City GOTY";"BLUS30978 (América)";Alta;20,5;"US$ 20.5";2026-12-01');
    expect(lineas[2]).toBe('"Demon\'s Souls";"cualquiera de Europa";Baja;;;2026-12-02');
  });

  it('texto para compartir, agrupado por prioridad', () => {
    expect(wishlistTexto(filas, usd)).toBe([
      '🎮 Juegos de PS3 que busco', '',
      'Prioridad alta (1):', '• Batman: Arkham City GOTY — BLUS30978 (América) · hasta US$ 20.5', '',
      'Prioridad baja (1):', "• Demon's Souls — cualquiera de Europa",
    ].join('\n'));
  });
});
