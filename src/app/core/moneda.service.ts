import { Injectable, computed, signal } from '@angular/core';

export type Moneda = 'USD' | 'ARS';

/** De dónde sale la cotización: un dólar de DolarApi o la que escribe el usuario. */
export type TipoDolar = 'blue' | 'oficial' | 'tarjeta' | 'bolsa' | 'manual';

export const TIPOS_DOLAR: { id: TipoDolar; nombre: string }[] = [
  { id: 'blue', nombre: 'Blue' },
  { id: 'oficial', nombre: 'Oficial' },
  { id: 'tarjeta', nombre: 'Tarjeta' },
  { id: 'bolsa', nombre: 'MEP' },
  { id: 'manual', nombre: 'A mano' },
];

const LS_MONEDA = 'ps3_moneda_v1';
/** la cotización escrita a mano (tipo «manual») */
const LS_COTIZACION = 'ps3_cotizacion_v1';
const LS_TIPO = 'ps3_dolar_tipo_v1';
/** la última respuesta de DolarApi: sirve sin red y hasta que llegue la nueva */
const LS_DOLARES = 'ps3_dolares_v1';

/** Cotizaciones públicas del dólar en Argentina: gratis, sin clave y con CORS abierto. */
export const DOLAR_API = 'https://dolarapi.com/v1/dolares';
/** cada cuánto se vuelve a pedir con la app abierta */
const REFRESCO_MS = 30 * 60_000;

interface Dolares {
  /** venta, por casa (blue, oficial, tarjeta, bolsa…) */
  venta: Partial<Record<TipoDolar, number>>;
  /** cuándo la actualizó DolarApi (ISO) */
  fecha: string;
}

/**
 * En qué moneda se muestran los precios. Se guardan siempre en dólares (el
 * precio máximo de la wishlist se sube a la nube en USD): acá solo se convierte
 * para mostrar y para lo que se escribe. La cotización viene sola de DolarApi
 * (el dólar que elija el usuario) o la escribe él; es por dispositivo.
 */
@Injectable({ providedIn: 'root' })
export class MonedaService {
  readonly moneda = signal<Moneda>(leer(LS_MONEDA) === 'ARS' ? 'ARS' : 'USD');
  readonly tipo = signal<TipoDolar>(tipoValido(leer(LS_TIPO)));
  /** pesos por dólar escritos a mano; 0 = sin cargar */
  readonly manual = signal<number>(cotizacionValida(Number(leer(LS_COTIZACION))));
  readonly dolares = signal<Dolares | null>(leerDolares());
  /** la última consulta a DolarApi falló (sin red o caída): se usa la guardada */
  readonly sinActualizar = signal(false);

  /** pesos por dólar según el tipo elegido; 0 = sin cotización (se sigue mostrando en dólares) */
  readonly cotizacion = computed<number>(() => {
    const tipo = this.tipo();
    if (tipo === 'manual') return this.manual();
    return cotizacionValida(this.dolares()?.venta[tipo] ?? 0);
  });

  /** la moneda que de verdad se usa: pesos solo si hay cotización */
  readonly activa = computed<Moneda>(() => (this.moneda() === 'ARS' && this.cotizacion() > 0 ? 'ARS' : 'USD'));

  private ultimaConsulta = 0;
  private enCurso: Promise<void> | null = null;

  constructor() {
    if (typeof document === 'undefined') return;
    void this.actualizar();
    // al volver a la app (o a la pestaña) después de un rato, cotización nueva
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && Date.now() - this.ultimaConsulta > REFRESCO_MS) void this.actualizar();
    });
  }

  elegir(m: Moneda): void {
    this.moneda.set(m);
    guardar(LS_MONEDA, m);
    if (m === 'ARS') void this.actualizar();
  }

  elegirTipo(t: TipoDolar): void {
    this.tipo.set(t);
    guardar(LS_TIPO, t);
  }

  /** Devuelve un error para mostrar, o null si la guardó. */
  fijarCotizacion(texto: string): string | null {
    const n = Number(String(texto).replace(',', '.'));
    if (!cotizacionValida(n)) return 'Poné cuántos pesos vale un dólar (entre 1 y 1.000.000).';
    this.manual.set(n);
    guardar(LS_COTIZACION, String(n));
    return null;
  }

  /** Pide las cotizaciones a DolarApi; si falla, queda la última guardada. */
  actualizar(fetchFn: typeof fetch = fetch): Promise<void> {
    this.enCurso ??= (async () => {
      this.ultimaConsulta = Date.now();
      try {
        const ctrl = new AbortController();
        const corte = setTimeout(() => ctrl.abort(), 8000);
        const res = await fetchFn(DOLAR_API, { signal: ctrl.signal }).finally(() => clearTimeout(corte));
        if (!res.ok) throw new Error(String(res.status));
        const d = aDolares(await res.json());
        if (!d) throw new Error('respuesta inesperada');
        this.dolares.set(d);
        guardar(LS_DOLARES, JSON.stringify(d));
        this.sinActualizar.set(false);
      } catch {
        this.sinActualizar.set(true);
      } finally {
        this.enCurso = null;
      }
    })();
    return this.enCurso;
  }

  /** De dólares a la moneda activa (para mostrar). */
  desdeUsd(usd: number): number {
    return this.activa() === 'ARS' ? usd * this.cotizacion() : usd;
  }

  /** De la moneda activa a dólares (lo que se escribe), redondeado a centavos. */
  aUsd(valor: number): number {
    const usd = this.activa() === 'ARS' ? valor / this.cotizacion() : valor;
    return Math.round(usd * 100) / 100;
  }

  /** «US$ 25» o «$ 30.000» (en pesos, sin decimales). */
  formato(usd: number): string {
    const ars = this.activa() === 'ARS';
    const valor = this.desdeUsd(usd);
    const num = valor.toLocaleString('es-AR', { maximumFractionDigits: ars || valor >= 100 ? 0 : 2 });
    return ars ? `$ ${num}` : `US$ ${num}`;
  }

  /** símbolo para los campos donde se escribe un precio */
  readonly simbolo = computed(() => (this.activa() === 'ARS' ? '$' : 'US$'));
}

/** La respuesta de DolarApi (lista de { casa, venta, fechaActualizacion }) a lo que se guarda. */
export function aDolares(json: unknown): Dolares | null {
  if (!Array.isArray(json)) return null;
  const venta: Dolares['venta'] = {};
  let fecha = '';
  for (const d of json as { casa?: unknown; venta?: unknown; fechaActualizacion?: unknown }[]) {
    const casa = String(d?.casa ?? '');
    const v = cotizacionValida(Number(d?.venta));
    if (!v || !TIPOS_DOLAR.some((t) => t.id === casa)) continue;
    venta[casa as TipoDolar] = v;
    const f = String(d?.fechaActualizacion ?? '');
    if (f > fecha) fecha = f;
  }
  return Object.keys(venta).length ? { venta, fecha } : null;
}

function tipoValido(t: string | null): TipoDolar {
  return TIPOS_DOLAR.some((x) => x.id === t) ? (t as TipoDolar) : 'blue';
}

function leerDolares(): Dolares | null {
  try {
    const d = JSON.parse(leer(LS_DOLARES) ?? 'null') as Dolares | null;
    return d && typeof d.venta === 'object' ? d : null;
  } catch {
    return null;
  }
}

function cotizacionValida(n: number): number {
  return Number.isFinite(n) && n >= 1 && n <= 1_000_000 ? n : 0;
}

function leer(clave: string): string | null {
  try {
    return localStorage.getItem(clave);
  } catch {
    return null;
  }
}

function guardar(clave: string, valor: string): void {
  try {
    localStorage.setItem(clave, valor);
  } catch {
    // sin almacenamiento: vale para esta sesión
  }
}
