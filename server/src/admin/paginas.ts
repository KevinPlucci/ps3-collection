export const POR_PAGINA = 25;
export const desde = (pagina: number) => (pagina - 1) * POR_PAGINA;
/** Patrón de ILIKE «contiene», con los comodines del texto buscado escapados. */
export const contiene = (texto: string) => `%${texto.replace(/[\\%_]/g, '\\$&')}%`;
