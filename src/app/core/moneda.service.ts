import { Injectable, computed, signal } from '@angular/core';

export type Moneda = 'USD' | 'ARS';

const LS_MONEDA = 'ps3_moneda_v1';
const LS_COTIZACION = 'ps3_cotizacion_v1';

/**
 * En qué moneda se muestran los precios. Se guardan siempre en dólares (los
 * de mercado vienen en USD y el precio máximo de la wishlist se sube a la
 * nube en USD): acá solo se convierte para mostrar y para lo que se escribe.
 * La cotización la pone el usuario (el dólar que use él); es por dispositivo.
 */
@Injectable({ providedIn: 'root' })
export class MonedaService {
  readonly moneda = signal<Moneda>(leer(LS_MONEDA) === 'ARS' ? 'ARS' : 'USD');
  /** pesos por dólar; 0 = sin cargar (entonces se sigue mostrando en dólares) */
  readonly cotizacion = signal<number>(cotizacionValida(Number(leer(LS_COTIZACION))));

  /** la moneda que de verdad se usa: pesos solo si hay cotización */
  readonly activa = computed<Moneda>(() => (this.moneda() === 'ARS' && this.cotizacion() > 0 ? 'ARS' : 'USD'));

  elegir(m: Moneda): void {
    this.moneda.set(m);
    guardar(LS_MONEDA, m);
  }

  /** Devuelve un error para mostrar, o null si la guardó. */
  fijarCotizacion(texto: string): string | null {
    const n = Number(String(texto).replace(',', '.'));
    if (!cotizacionValida(n)) return 'Poné cuántos pesos vale un dólar (entre 1 y 1.000.000).';
    this.cotizacion.set(n);
    guardar(LS_COTIZACION, String(n));
    return null;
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
