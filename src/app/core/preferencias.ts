/**
 * Preferencias de este dispositivo (idioma, tema, moneda, la vista elegida…): un
 * texto suelto por clave en localStorage. Si no hay almacenamiento (modo privado,
 * bloqueado o lleno) no fallan: la elección vale mientras la app esté abierta.
 */
export function leerPreferencia(clave: string): string | null {
  try {
    return localStorage.getItem(clave);
  } catch {
    return null;
  }
}

export function guardarPreferencia(clave: string, valor: string): void {
  try {
    localStorage.setItem(clave, valor);
  } catch {
    // sin almacenamiento: vale para esta sesión
  }
}
