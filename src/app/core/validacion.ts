/**
 * Reglas de todos los campos que escribe el usuario, en un solo lugar y con
 * tests. Las funciones `error*` devuelven el motivo para mostrar, o null si
 * el valor está bien.
 */
import { Region } from './models';
import type { Priority, WishItem } from './wishlist.service';
import { t as tr } from './i18n';

export const LIMITE = {
  email: 254,
  nombre: 40,
  passwordMin: 8,
  /** bcrypt (la API) no acepta contraseñas de más de 72 caracteres */
  passwordMax: 72,
  busqueda: 100,
  precioMax: 99_999,
  /** un respaldo de verdad pesa unos KB: más que esto no es un respaldo */
  respaldoBytes: 5 * 1024 * 1024,
} as const;

// ---------- email ----------

// usuario: letras, números y los símbolos que admite un email, sin puntos al
// principio, al final ni seguidos · dominio: etiquetas sin guion en los
// bordes, y un final de al menos dos letras (.com, .ar, .com.ar…)
const EMAIL_RE =
  /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,24}$/;

export function normalizarEmail(v: string): string {
  return v.trim().toLowerCase();
}

export function errorEmail(v: string): string | null {
  const e = v.trim();
  if (!e) return 'Escribí tu email.';
  if (e.length > LIMITE.email) return 'El email es demasiado largo.';
  if (/\s/.test(e)) return 'El email no puede tener espacios.';
  const partes = e.split('@');
  if (partes.length !== 2 || !partes[0] || !partes[1]) {
    return 'Falta la @ o lo que va antes o después (ej.: nombre@gmail.com).';
  }
  if (partes[0].length > 64) return 'La parte antes de la @ es demasiado larga.';
  if (!EMAIL_RE.test(e)) return 'Ese email no es válido (ej.: nombre@gmail.com).';
  return null;
}

// ---------- nombre y apellido ----------

// palabras de letras (con tildes y ñ), separadas por un espacio, apóstrofo o guion
const NOMBRE_RE = /^\p{L}+(?:[ '’-]\p{L}+)*$/u;

export function normalizarNombre(v: string): string {
  return v.trim().replace(/\s+/g, ' ');
}

export function errorNombre(v: string, campo: 'nombre' | 'apellido'): string | null {
  const n = normalizarNombre(v);
  if (!n) return campo === 'nombre' ? 'Escribí tu nombre.' : 'Escribí tu apellido.';
  if (n.length < 2) return 'Tiene que tener al menos 2 letras.';
  if (n.length > LIMITE.nombre) return tr('Máximo {0} caracteres.', LIMITE.nombre);
  if (!NOMBRE_RE.test(n)) return 'Solo letras (espacios, apóstrofos y guiones entre palabras).';
  return null;
}

// ---------- contraseña ----------

/** Reglas del ticket #5: 8 a 72 caracteres, 4+ letras, 2+ números, 1+ especial. */
export interface PassRules {
  len: boolean;
  letters: boolean;
  digits: boolean;
  special: boolean;
}

export function reglasPassword(p: string): PassRules {
  return {
    len: p.length >= LIMITE.passwordMin && p.length <= LIMITE.passwordMax,
    letters: (p.match(/\p{L}/gu) ?? []).length >= 4,
    digits: (p.match(/\d/g) ?? []).length >= 2,
    special: /[^\p{L}\d\s]/u.test(p),
  };
}

export function passwordOk(p: string): boolean {
  const r = reglasPassword(p);
  return r.len && r.letters && r.digits && r.special && !/^\s|\s$/.test(p);
}

// ---------- token npsso de PSN ----------

const NPSSO_RE = /^[A-Za-z0-9]{64}$/;

/**
 * El token tal como lo pegue el usuario: solo, entre comillas o la respuesta
 * entera de la página de Sony ({"npsso":"…"}). Devuelve los 64 caracteres.
 */
export function extraerNpsso(v: string): string {
  const t = v.trim();
  const enJson = t.match(/"npsso"\s*:\s*"([^"]*)"/);
  if (enJson) return enJson[1].trim();
  return t.replace(/^npsso=/, '').replace(/^["']|["']$/g, '').trim();
}

export function errorNpsso(v: string): string | null {
  const t = extraerNpsso(v);
  if (!t) return 'Pegá el token primero.';
  if (!NPSSO_RE.test(t)) {
    return tr('El token npsso tiene 64 letras y números (este tiene {0} caracteres). Copialo completo de la página de Sony, sin espacios.', t.length);
  }
  return null;
}

// ---------- código de barras (EAN/UPC) escrito a mano ----------

export function normalizarCodigo(v: string): string {
  return v.replace(/[\s-]/g, '');
}

/** Dígito verificador GTIN (EAN-13, UPC-A, GTIN-14): suma ponderada 3-1 módulo 10. */
function digitoGtinOk(c: string): boolean {
  let suma = 0;
  for (let i = c.length - 2, peso = 3; i >= 0; i--, peso = 4 - peso) suma += Number(c[i]) * peso;
  return (10 - (suma % 10)) % 10 === Number(c[c.length - 1]);
}

export function errorCodigo(v: string): string | null {
  const c = normalizarCodigo(v);
  if (!c) return 'Escribí el código de barras.';
  if (!/^\d+$/.test(c)) return 'El código de barras lleva solo números.';
  if (![8, 12, 13, 14].includes(c.length)) {
    return 'Un código de barras tiene 8, 12 o 13 dígitos (EAN/UPC).';
  }
  // los de 8 pueden ser EAN-8 o UPC-E, que calculan distinto el verificador
  if (c.length !== 8 && !digitoGtinOk(c)) {
    return 'El último dígito no coincide: revisá que esté bien copiado.';
  }
  return null;
}

/**
 * Foto de producto que llega de una base externa (UPCitemdb): se usa como
 * carátula y se guarda en la nube, así que solo se acepta una URL https
 * común y de largo razonable.
 */
export function urlImagenSegura(u: unknown): string | null {
  if (typeof u !== 'string' || u.length > 500) return null;
  return /^https:\/\/[^\s"'<>\\]+$/.test(u) ? u : null;
}

// ---------- precio máximo de la wishlist ----------

/** '' = sin tope. Con error, el campo vuelve a su valor anterior. */
export function leerPrecio(
  raw: string,
  invalido = false,
  errorCero = 'El precio tiene que ser mayor que 0 (vacío = sin tope).',
): { valor?: number; error?: string } {
  const t = raw.trim().replace(',', '.');
  if (!t && !invalido) return {};
  const p = Number(t);
  if (invalido || !t || !Number.isFinite(p)) return { error: 'El precio tiene que ser un número.' };
  if (p <= 0) return { error: errorCero };
  if (p > LIMITE.precioMax) return { error: tr('Como máximo $ {0}.', LIMITE.precioMax.toLocaleString('es-AR')) };
  return { valor: Math.round(p * 100) / 100 };
}

// ---------- datos que llegan de un respaldo importado ----------

/** Serial de una edición física de PS3: BLUS30490, BCES01234, BLJM60180… */
export const SERIAL_RE = /^B[CL][A-Z][SMD]\d{5}$/;

const REGIONES: readonly Region[] = ['NTSC-U', 'PAL', 'NTSC-J', 'NTSC-A', 'NTSC-K'];
const PRIORIDADES: readonly Priority[] = [1, 3, 5];

/**
 * Un item de wishlist de un respaldo, con cada campo revisado: lo inválido
 * vuelve al valor por defecto y los campos de más se descartan (antes se
 * copiaban tal cual y viajaban a la nube). null si no se puede rescatar.
 */
export function sanearWishItem(x: unknown): WishItem | null {
  if (!x || typeof x !== 'object') return null;
  const w = x as Record<string, unknown>;
  if (typeof w['k'] !== 'string' || !w['k'].trim() || w['k'].length > 200) return null;
  const priority = PRIORIDADES.includes(w['priority'] as Priority) ? (w['priority'] as Priority) : 3;
  const region = REGIONES.includes(w['region'] as Region) ? (w['region'] as Region) : undefined;
  const serial = typeof w['serial'] === 'string' && SERIAL_RE.test(w['serial']) ? w['serial'] : undefined;
  const precio = typeof w['maxPrice'] === 'number' ? leerPrecio(String(w['maxPrice'])).valor : undefined;
  const added = typeof w['added'] === 'string' && /^\d{4}-\d{2}-\d{2}/.test(w['added'])
    ? w['added'].slice(0, 10)
    : new Date().toISOString().slice(0, 10);
  return {
    k: w['k'],
    priority,
    added,
    ...(region ? { region } : {}),
    ...(serial ? { serial } : {}),
    ...(precio !== undefined ? { maxPrice: precio } : {}),
  };
}

/** Vínculo código → serial de un respaldo: código numérico y serial de PS3. */
export function vinculoValido(ean: string, serial: unknown): serial is string {
  return /^\d{8,14}$/.test(ean) && typeof serial === 'string' && SERIAL_RE.test(serial);
}
