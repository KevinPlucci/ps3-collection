/** Cambio local sobre una clave: alta/modificación o baja. */
export type Op = 'put' | 'del';

/**
 * Cambios hechos en ESTE dispositivo que la nube todavía no confirmó.
 *
 * Antes, al abrir la app se unía local ∪ nube: un juego quitado en el celular
 * reaparecía en cuanto se abría la PC (que todavía lo tenía en su caché local)
 * y la PC lo volvía a subir. Las bajas nunca se propagaban entre dispositivos.
 * Ahora manda la nube, y encima se aplica solo lo que este dispositivo cambió
 * sin llegar a subir (sin red, sync en curso o error).
 */
export class PendingOps {
  /** null = nunca se registró nada: instalación previa a este mecanismo. */
  private ops: Map<string, Op> | null;

  constructor(private readonly lsKey: string) {
    this.ops = this.restore();
  }

  get iniciado(): boolean {
    return this.ops !== null;
  }

  marcar(k: string, op: Op): void {
    (this.ops ??= new Map()).set(k, op);
    this.persist();
  }

  /** La nube confirmó `op` sobre `k`: deja de estar pendiente, salvo que haya un cambio más nuevo. */
  confirmar(k: string, op: Op): void {
    if (this.ops?.get(k) !== op) return;
    this.ops.delete(k);
    this.persist();
  }

  entradas(): [string, Op][] {
    return [...(this.ops ?? [])];
  }

  /**
   * Tras reconciliar: lo que hay que subir queda anotado hasta que la nube lo
   * confirme. Con registro previo ya estaba; en la migración (primera vez con
   * esta versión) son las marcas locales que el merge por unión iba a subir,
   * y si ese push fallara sin anotarlas se perderían en la próxima sync.
   */
  anotar(r: { subir: string[]; borrar: string[] }): void {
    const ops = (this.ops ??= new Map());
    for (const k of r.subir) if (!ops.has(k)) ops.set(k, 'put');
    for (const k of r.borrar) if (!ops.has(k)) ops.set(k, 'del');
    this.persist();
  }

  /** Al cambiar de cuenta: lo pendiente era de la otra. */
  vaciar(): void {
    this.ops = new Map();
    this.persist();
  }

  private persist(): void {
    try {
      localStorage.setItem(this.lsKey, JSON.stringify([...(this.ops ?? [])]));
    } catch {
      // cuota llena: en el peor caso se vuelve al merge por unión
    }
  }

  private restore(): Map<string, Op> | null {
    try {
      const raw: unknown = JSON.parse(localStorage.getItem(this.lsKey) ?? 'null');
      if (!Array.isArray(raw)) return null;
      return new Map(raw.filter((e): e is [string, Op] =>
        Array.isArray(e) && typeof e[0] === 'string' && (e[1] === 'put' || e[1] === 'del')));
    } catch {
      return null;
    }
  }
}

export interface Reconciliado<V> {
  /** estado final: lo de la nube más lo pendiente de este dispositivo */
  estado: Map<string, V>;
  /** claves a subir y a borrar en la nube */
  subir: string[];
  borrar: string[];
}

/**
 * Estado tras un pull. Sin registro previo (primera vez con esta versión) se
 * une como antes, para no perder marcas locales que nunca llegaron a subir.
 */
export function reconciliar<V>(
  nube: ReadonlyMap<string, V>,
  local: ReadonlyMap<string, V>,
  pend: PendingOps,
): Reconciliado<V> {
  if (!pend.iniciado) {
    return {
      estado: new Map([...nube, ...local]),
      subir: [...local.keys()].filter((k) => !nube.has(k)),
      borrar: [],
    };
  }
  const estado = new Map(nube);
  const subir: string[] = [];
  const borrar: string[] = [];
  for (const [k, op] of pend.entradas()) {
    const v = local.get(k);
    if (op === 'put' && v !== undefined) {
      estado.set(k, v);
      subir.push(k);
    } else if (op === 'del') {
      estado.delete(k);
      borrar.push(k);
    }
  }
  return { estado, subir, borrar };
}

/**
 * Ejecuta tareas de a una, en orden. Sin esto, tildar y destildar rápido
 * mandaba un upsert y un delete en paralelo y la nube podía quedar con el
 * que llegara último, no con el último que hizo el usuario.
 */
export class SerialQueue {
  private cola: Promise<unknown> = Promise.resolve();

  run<T>(tarea: () => Promise<T>): Promise<T> {
    const r = this.cola.then(tarea);
    this.cola = r.catch(() => undefined);
    return r;
  }
}
