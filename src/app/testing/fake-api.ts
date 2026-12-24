import { signal } from '@angular/core';
import { ApiService, ErrorApi } from '../core/api/api.service';
import { AuthService } from '../core/auth.service';

type Fila = unknown;

/** Cómo se identifica una fila en cada recurso de datos (lo que va en `remove`). */
const CLAVE: Record<string, (f: never) => string> = {
  '/coleccion': (s: string) => s,
  '/coleccion/precios': (f: { serial: string }) => f.serial,
  '/coleccion/detalles': (f: { serial: string }) => f.serial,
  '/horas': (f: { gameKey: string }) => f.gameKey,
  '/wishlist': (f: { gameKey: string }) => f.gameKey,
  '/codigos': (f: { ean: string }) => f.ean,
  '/checklist': (f: { id: string }) => f.id,
  '/psn/progreso': (f: { gameKey: string }) => f.gameKey,
};

/**
 * La API en memoria, con el mismo contrato que server/: GET de un recurso
 * devuelve sus filas y PATCH { upsert, remove } las cambia. Los POST (PSN)
 * los responde `posts`. Para probar la sincronización sin servidor.
 */
export class FakeApi {
  readonly configurada = true;
  /** filas de cada recurso, por ruta (`/coleccion`, `/wishlist`…) */
  readonly datos: Record<string, Fila[]> = {};
  /** si se activa, toda escritura falla como sin red */
  sinRed = false;
  /** cada PATCH recibido, para verificar cuántos pedidos se hicieron */
  readonly escrituras: { ruta: string; upsert: number; remove: number }[] = [];
  /** cada POST recibido */
  readonly pedidos: { ruta: string; cuerpo: unknown }[] = [];
  /** respuesta de los POST; por defecto, error */
  posts: (ruta: string, cuerpo: unknown) => unknown = (ruta) => {
    throw new ErrorApi(404, 'no_previsto', `POST ${ruta} no previsto en el test`);
  };

  url(ruta: string): string {
    return ruta;
  }

  async get<T>(ruta: string): Promise<T> {
    return structuredClone(this.datos[ruta] ?? []) as T;
  }

  async post<T>(ruta: string, cuerpo?: unknown): Promise<T> {
    this.pedidos.push({ ruta, cuerpo });
    return this.posts(ruta, cuerpo) as T;
  }

  async patch<T>(ruta: string, { upsert = [], remove = [] }: { upsert?: Fila[]; remove?: string[] }): Promise<T> {
    if (this.sinRed) throw new ErrorApi(0, 'sin_red', 'Failed to fetch');
    this.escrituras.push({ ruta, upsert: upsert.length, remove: remove.length });
    const clave = CLAVE[ruta] as (f: Fila) => string;
    const filas = (this.datos[ruta] ??= []);
    // como la API: los datos de una copia solo entran si la edición ya está en la colección
    const ignorados = ruta.startsWith('/coleccion/')
      ? upsert.filter((f) => !((this.datos['/coleccion'] ?? []) as string[]).includes(clave(f))).map(clave)
      : [];
    for (const nueva of upsert) {
      if (ignorados.includes(clave(nueva))) continue;
      const i = filas.findIndex((f) => clave(f) === clave(nueva));
      if (i >= 0) filas[i] = structuredClone(nueva);
      else filas.push(structuredClone(nueva));
    }
    this.datos[ruta] = filas.filter((f) => !remove.includes(clave(f)));
    return { ignorados } as T;
  }
}

/** La API real sin URL: los servicios quedan en modo local y nada sale a la red. */
export const provideApiOffline = () => ({
  provide: ApiService,
  useValue: { configurada: false } satisfies Partial<ApiService>,
});

/** FakeApi más una sesión iniciada (o no) para `uid`. */
export function provideFakeBackend(api: FakeApi, uid: string | null, opts: { psnToken?: string } = {}) {
  return [
    { provide: ApiService, useValue: api },
    {
      provide: AuthService,
      useValue: {
        ready: signal(true),
        user: signal(uid ? { id: uid } : null),
        psnVinculado: signal(!!opts.psnToken),
      },
    },
  ];
}

/** Espera a que se cumpla una condición que depende de trabajo asíncrono. */
export async function hasta(cond: () => boolean, intentos = 50): Promise<void> {
  for (let i = 0; i < intentos && !cond(); i++) await new Promise((r) => setTimeout(r));
  if (!cond()) throw new Error('la condición no se cumplió a tiempo');
}
