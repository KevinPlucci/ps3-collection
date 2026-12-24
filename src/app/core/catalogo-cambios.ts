import type { Edition, Region } from './models';

/** Un juego tal cual viene en assets/catalog.json. */
export interface JuegoCrudo { t: string; k: string; eds: Edition[] }

/** Respuesta de GET /catalogo/cambios: lo que un admin corrigió desde el ABM. */
export interface CambiosCatalogo {
  juegos: { k: string; t: string }[];
  ediciones: { k: string; id: string; r: Region; y: number; ft: string | null }[];
  bajas: string[];
}

export function cambiosValidos(x: unknown): x is CambiosCatalogo {
  const c = x as CambiosCatalogo | null;
  return !!c && Array.isArray(c.juegos) && Array.isArray(c.ediciones) && Array.isArray(c.bajas);
}

/** El catálogo publicado con las correcciones encima (sin modificar el original). */
export function aplicarCambios(base: readonly JuegoCrudo[], c: CambiosCatalogo): JuegoCrudo[] {
  if (!c.juegos.length && !c.ediciones.length && !c.bajas.length) return [...base];
  const titulos = new Map(c.juegos.map((j) => [j.k, j.t]));
  const bajas = new Set(c.bajas);
  const porJuego = new Map<string, CambiosCatalogo['ediciones']>();
  for (const e of c.ediciones) porJuego.set(e.k, [...(porJuego.get(e.k) ?? []), e]);

  const conCambios = (g: JuegoCrudo): JuegoCrudo => {
    const editadas = porJuego.get(g.k) ?? [];
    if (!editadas.length && !titulos.has(g.k) && !g.eds.some((e) => bajas.has(e.id))) return g;
    const eds = new Map(g.eds.map((e) => [e.id, e]));
    for (const { id, r, y, ft } of editadas) {
      // se conserva lo que solo sabe el catálogo publicado (reedición y carátula)
      const { ft: _anterior, ...resto } = eds.get(id) ?? { id, r, y };
      eds.set(id, { ...resto, r, y, ...(ft && { ft }) });
    }
    return { ...g, t: titulos.get(g.k) ?? g.t, eds: [...eds.values()].filter((e) => !bajas.has(e.id)) };
  };
  const conocidos = new Set(base.map((g) => g.k));
  const nuevos = c.juegos.filter((j) => !conocidos.has(j.k)).map((j) => ({ k: j.k, t: j.t, eds: [] as Edition[] }));
  const juegos = [...base, ...nuevos].map(conCambios).filter((g) => g.eds.length > 0);
  return nuevos.length || titulos.size ? juegos.sort((a, b) => a.t.localeCompare(b.t, 'es')) : juegos;
}
