import { Injectable, computed, signal } from '@angular/core';
import { Game, coverUrls } from './models';

const LS_KEY = 'ps3_coleccion_v1'; // misma clave que la página HTML original

/**
 * Colección del usuario. Fase 1: localStorage (anónimo, como la página HTML).
 * Fase 2: al iniciar sesión, estas marcas se migran/mergean a Supabase.
 */
@Injectable({ providedIn: 'root' })
export class CollectionService {
  private readonly _owned = signal<ReadonlySet<string>>(this.restore());

  readonly owned = this._owned.asReadonly();
  readonly ownedCount = computed(() => this._owned().size);

  isOwned(serial: string): boolean {
    return this._owned().has(serial);
  }

  ownedInGroup(g: Game): number {
    const set = this._owned();
    return g.eds.reduce((n, e) => n + (set.has(e.id) ? 1 : 0), 0);
  }

  toggle(serial: string, value?: boolean): void {
    const next = new Set(this._owned());
    const target = value ?? !next.has(serial);
    if (target) next.add(serial);
    else next.delete(serial);
    this._owned.set(next);
    localStorage.setItem(LS_KEY, JSON.stringify([...next]));
  }

  /** Respaldo compatible con el de la página HTML original. */
  exportBackup(): void {
    const d = new Date().toISOString().slice(0, 10);
    this.download(
      `coleccion-ps3-${d}.json`,
      JSON.stringify({ exported: d, owned: [...this._owned()] }, null, 2),
      'application/json',
    );
  }

  /** Acepta tanto {owned:[...]} como un array pelado. Devuelve cuántas marcas quedaron. */
  importBackup(text: string): number {
    const data = JSON.parse(text);
    const list: unknown = Array.isArray(data) ? data : data?.owned;
    if (!Array.isArray(list) || !list.every((x) => typeof x === 'string')) {
      throw new Error('formato inválido');
    }
    const next = new Set(list as string[]);
    this._owned.set(next);
    localStorage.setItem(LS_KEY, JSON.stringify([...next]));
    return next.size;
  }

  exportCsv(games: Game[]): void {
    const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
    const rows = ['Juego;Edición;Serial;Región;Año;La tengo;URL Carátula'];
    for (const g of games) {
      for (const e of g.eds) {
        rows.push([
          esc(g.t), esc(e.ft ?? g.t), e.id, e.r, e.y || '',
          this.isOwned(e.id) ? 'SÍ' : 'NO', coverUrls(e.id)[0],
        ].join(';'));
      }
    }
    this.download('catalogo-ps3.csv', '﻿' + rows.join('\r\n'), 'text/csv;charset=utf-8');
  }

  private restore(): Set<string> {
    try {
      const raw = JSON.parse(localStorage.getItem(LS_KEY) ?? '[]');
      return new Set(Array.isArray(raw) ? raw : []);
    } catch {
      return new Set();
    }
  }

  private download(name: string, content: string, type: string): void {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type }));
    a.download = name;
    a.click();
    URL.revokeObjectURL(a.href);
  }
}
