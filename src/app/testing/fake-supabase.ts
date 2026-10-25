import { signal } from '@angular/core';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AuthService } from '../core/auth.service';
import { SupabaseService } from '../core/supabase.service';

type Fila = Record<string, unknown>;

/**
 * Base de datos en memoria con lo justo del query builder de supabase-js que
 * usan los servicios: select/eq/in/range, upsert y delete. Para probar la
 * sincronización sin tocar el proyecto real.
 */
export class FakeDb {
  readonly tablas: Record<string, Fila[]> = {};
  /** si se activa, toda escritura falla (simula estar sin red) */
  sinRed = false;

  from(tabla: string): FakeQuery {
    return new FakeQuery(this, (this.tablas[tabla] ??= []));
  }

  get client(): SupabaseClient {
    return this as unknown as SupabaseClient;
  }
}

class FakeQuery implements PromiseLike<{ data: Fila[] | null; error: unknown }> {
  private op: 'select' | 'upsert' | 'delete' = 'select';
  private filtros: ((f: Fila) => boolean)[] = [];
  private rango: [number, number] | null = null;
  private nuevas: Fila[] = [];
  private conflicto: string[] = [];

  constructor(private readonly db: FakeDb, private readonly filas: Fila[]) {}

  select(): this { return this; }
  eq(col: string, v: unknown): this { this.filtros.push((f) => f[col] === v); return this; }
  in(col: string, vs: unknown[]): this { this.filtros.push((f) => vs.includes(f[col])); return this; }
  range(a: number, b: number): this { this.rango = [a, b]; return this; }
  delete(): this { this.op = 'delete'; return this; }
  upsert(filas: Fila | Fila[], opts: { onConflict: string }): this {
    this.op = 'upsert';
    this.nuevas = ([] as Fila[]).concat(filas);
    this.conflicto = opts.onConflict.split(',');
    return this;
  }

  then<A = { data: Fila[] | null; error: unknown }, B = never>(
    ok?: ((v: { data: Fila[] | null; error: unknown }) => A | PromiseLike<A>) | null,
    mal?: ((e: unknown) => B | PromiseLike<B>) | null,
  ): PromiseLike<A | B> {
    return Promise.resolve(this.ejecutar()).then(ok, mal);
  }

  private ejecutar(): { data: Fila[] | null; error: unknown } {
    if (this.op !== 'select' && this.db.sinRed) return { data: null, error: new Error('Failed to fetch') };
    const pasa = (f: Fila) => this.filtros.every((fn) => fn(f));
    if (this.op === 'delete') {
      for (let i = this.filas.length - 1; i >= 0; i--) if (pasa(this.filas[i])) this.filas.splice(i, 1);
      return { data: null, error: null };
    }
    if (this.op === 'upsert') {
      for (const n of this.nuevas) {
        const i = this.filas.findIndex((f) => this.conflicto.every((c) => f[c] === n[c]));
        if (i >= 0) this.filas[i] = { ...this.filas[i], ...n };
        else this.filas.push({ ...n });
      }
      return { data: null, error: null };
    }
    const sel = this.filas.filter(pasa);
    return { data: this.rango ? sel.slice(this.rango[0], this.rango[1] + 1) : sel, error: null };
  }
}

export function provideFakeBackend(db: FakeDb, uid: string | null) {
  return [
    { provide: SupabaseService, useValue: { client: db.client, isConfigured: true } },
    { provide: AuthService, useValue: { ready: signal(true), user: signal(uid ? { id: uid } : null) } },
  ];
}

/** Espera a que se cumpla una condición que depende de trabajo asíncrono. */
export async function hasta(cond: () => boolean, intentos = 50): Promise<void> {
  for (let i = 0; i < intentos && !cond(); i++) await new Promise((r) => setTimeout(r));
  if (!cond()) throw new Error('la condición no se cumplió a tiempo');
}
