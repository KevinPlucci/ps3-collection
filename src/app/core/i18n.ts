import { Pipe, PipeTransform, signal } from '@angular/core';
import { EN } from './i18n.en';
import { guardarPreferencia, leerPreferencia } from './preferencias';

export type Idioma = 'es' | 'en';

const LS_IDIOMA = 'ps3_idioma_v1';

/**
 * Idioma de la interfaz. La app está escrita en español y el texto en
 * español es la clave: en inglés se busca en el diccionario (i18n.en.ts) y,
 * si falta una frase, queda en español (nunca una clave cruda en pantalla).
 * Vive fuera de la inyección de dependencias para que también lo usen los
 * servicios y las funciones sueltas (mensajes de error, validaciones).
 * Arranca en español salvo que se haya elegido inglés en Ajustes (en este dispositivo).
 */
export const idioma = signal<Idioma>(leerPreferencia(LS_IDIOMA) === 'en' ? 'en' : 'es');

if (typeof document !== 'undefined') document.documentElement.lang = idioma();

export function elegirIdioma(i: Idioma): void {
  idioma.set(i);
  document.documentElement.lang = i;
  guardarPreferencia(LS_IDIOMA, i);
}

/** Traduce `es` al idioma elegido; {0}, {1}… se reemplazan por `args`. */
export function t(es: string, ...args: (string | number)[]): string {
  const base = idioma() === 'en' ? EN[es] ?? es : es;
  return args.length ? base.replace(/\{(\d+)\}/g, (m, i) => (args[+i] !== undefined ? String(args[+i]) : m)) : base;
}

/**
 * {{ 'Texto en español' | t }} en las plantillas. Impuro a propósito: al
 * cambiar de idioma en Ajustes, todo se vuelve a pintar sin recargar.
 */
@Pipe({ name: 't', standalone: true, pure: false })
export class TPipe implements PipeTransform {
  transform(es: string | null | undefined, ...args: (string | number)[]): string {
    return es ? t(es, ...args) : '';
  }
}
