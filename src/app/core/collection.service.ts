import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { AuthService } from './auth.service';
import { Game, coverUrls } from './models';
import { SupabaseService } from './supabase.service';

const LS_KEY = 'ps3_coleccion_v1'; // misma clave que la página HTML original
const SERIAL_RE = /^B[CL][A-Z][SMD]\d{5}$/;
const PAGE = 1000; // límite de filas por request de Supabase

/**
 * Colección del usuario. Fuente de verdad local (signals + localStorage),
 * con sincronización a Supabase cuando hay sesión:
 *  - al iniciar sesión: merge por UNIÓN local∪nube (nunca se pierden marcas)
 *  - después: cada toggle se propaga a la nube
 */
@Injectable({ providedIn: 'root' })
export class CollectionService {
  private readonly supabase = inject(SupabaseService);
  private readonly auth = inject(AuthService);

  private readonly _owned = signal<ReadonlySet<string>>(this.restore());
  readonly owned = this._owned.asReadonly();
  readonly ownedCount = computed(() => this._owned().size);

  readonly syncing = signal(false);
  readonly synced = signal(false); // true tras el merge inicial de la sesión
  readonly syncError = signal<string | null>(null);

  /** serial ↔ id de edición en la base (se carga una vez por sesión). */
  private serialToEdition: Map<string, number> | null = null;

  constructor() {
    effect(() => {
      const user = this.auth.user();
      if (user) void this.syncOnLogin(user.id);
      else {
        this.synced.set(false);
        this.syncError.set(null);
      }
    });
  }

  isOwned(serial: string): boolean {
    return this._owned().has(serial);
  }

  /** Últimos serials marcados (el Set preserva orden de inserción). */
  lastAdded(n: number): string[] {
    return [...this._owned()].slice(-n).reverse();
  }

  /** Solo para testing visual (?testDemo=1): marcas en memoria, SIN persistir. */
  seedDemo(serials: string[]): void {
    this._owned.set(new Set(serials));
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
    this.persist(next);

    const user = this.auth.user();
    if (user && this.synced()) void this.pushToggle(user.id, serial, target);
  }

  // ---------- Respaldos ----------

  /** Respaldo compatible con el de la página HTML original. */
  exportBackup(): void {
    const d = new Date().toISOString().slice(0, 10);
    this.download(
      `coleccion-ps3-${d}.json`,
      JSON.stringify({ exported: d, owned: [...this._owned()] }, null, 2),
      'application/json',
    );
  }

  /** Acepta {owned:[...]} o un array pelado. Suma a lo existente (unión). */
  importBackup(text: string): number {
    const data = JSON.parse(text);
    const list: unknown = Array.isArray(data) ? data : data?.owned;
    if (!Array.isArray(list) || !list.every((x) => typeof x === 'string')) {
      throw new Error('formato inválido');
    }
    return this.mergeIn(list as string[]);
  }

  /** CSV exportado por la app o la página (columnas Serial y La/Lo tengo=SÍ). */
  importCsv(text: string): number {
    const serials: string[] = [];
    for (const line of text.split(/\r?\n/)) {
      const fields = line.split(';').map((f) => f.replace(/^"|"$/g, '').trim());
      const serial = fields.find((f) => SERIAL_RE.test(f));
      const owned = fields.some((f) => /^s[íi]$/i.test(f));
      if (serial && owned) serials.push(serial);
    }
    if (!serials.length) throw new Error('sin marcas');
    return this.mergeIn(serials);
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

  // ---------- Sincronización ----------

  private async syncOnLogin(uid: string): Promise<void> {
    const client = this.supabase.client;
    if (!client) return;
    this.syncing.set(true);
    this.syncError.set(null);
    try {
      await this.ensureEditionMap();
      const cloud = await this.fetchCloudSerials(uid);
      const local = this._owned();
      const missing = [...local].filter((s) => !cloud.has(s));
      if (missing.length) await this.pushSerials(uid, missing);
      this.persist(new Set([...local, ...cloud]));
      this.synced.set(true);
    } catch (e) {
      this.syncError.set('No se pudo sincronizar: ' + (e instanceof Error ? e.message : String(e)));
    } finally {
      this.syncing.set(false);
    }
  }

  private async pushToggle(uid: string, serial: string, owned: boolean): Promise<void> {
    const client = this.supabase.client;
    if (!client) return;
    try {
      await this.ensureEditionMap();
      const editionId = this.serialToEdition?.get(serial);
      if (!editionId) return; // serial fuera del catálogo de la base
      if (owned) {
        const { error } = await client.from('collection_items').upsert(
          { user_id: uid, edition_id: editionId },
          { onConflict: 'user_id,edition_id', ignoreDuplicates: true },
        );
        if (error) throw error;
      } else {
        const { error } = await client.from('collection_items')
          .delete().eq('user_id', uid).eq('edition_id', editionId);
        if (error) throw error;
      }
    } catch {
      this.syncError.set('El último cambio no llegó a la nube (se reintenta al reiniciar sesión).');
    }
  }

  private async pushSerials(uid: string, serials: string[]): Promise<void> {
    const client = this.supabase.client!;
    const rows = serials
      .map((s) => this.serialToEdition?.get(s))
      .filter((id): id is number => id !== undefined)
      .map((edition_id) => ({ user_id: uid, edition_id }));
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await client.from('collection_items').upsert(
        rows.slice(i, i + 500),
        { onConflict: 'user_id,edition_id', ignoreDuplicates: true },
      );
      if (error) throw error;
    }
  }

  private async fetchCloudSerials(uid: string): Promise<Set<string>> {
    const client = this.supabase.client!;
    const editionToSerial = new Map([...this.serialToEdition!].map(([s, id]) => [id, s]));
    const result = new Set<string>();
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await client.from('collection_items')
        .select('edition_id').eq('user_id', uid).range(from, from + PAGE - 1);
      if (error) throw error;
      for (const row of data) {
        const serial = editionToSerial.get(row.edition_id);
        if (serial) result.add(serial);
      }
      if (data.length < PAGE) break;
    }
    return result;
  }

  private async ensureEditionMap(): Promise<void> {
    if (this.serialToEdition) return;
    const client = this.supabase.client!;
    const map = new Map<string, number>();
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await client.from('editions')
        .select('id, serial_code').range(from, from + PAGE - 1);
      if (error) throw error;
      for (const row of data) map.set(row.serial_code, row.id);
      if (data.length < PAGE) break;
    }
    if (!map.size) throw new Error('la tabla editions está vacía (¿corriste el seed?)');
    this.serialToEdition = map;
  }

  // ---------- Internos ----------

  /** Une serials a la colección; si hay sesión re-sincroniza. Devuelve el total. */
  private mergeIn(serials: string[]): number {
    const next = new Set([...this._owned(), ...serials]);
    this.persist(next);
    const user = this.auth.user();
    if (user) void this.syncOnLogin(user.id);
    return next.size;
  }

  private persist(next: Set<string>): void {
    this._owned.set(next);
    localStorage.setItem(LS_KEY, JSON.stringify([...next]));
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
