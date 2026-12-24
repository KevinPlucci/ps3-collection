import { Injectable, inject } from '@angular/core';
import { ApiService } from './api/api.service';
import { Region } from './models';

export interface ResumenAdmin {
  usuarios: number; suspendidos: number; resenas: number; denunciadas: number; juegos: number; ediciones: number;
}
export interface UsuarioAdmin {
  id: string; email: string; nombre: string; alta: string; confirmado: boolean; suspendido: boolean; esDemo: boolean;
  rol: 'admin' | 'usuario';
  /** administrador por configuración del servidor: no se toca desde el panel */
  fijo: boolean;
  ediciones: number; publicaciones: number;
}
export type FiltroForo = 'reportadas' | 'ocultas' | 'todas';
export interface PublicacionAdmin {
  id: string; juego: string; esRespuesta: boolean; puntaje: number | null; texto: string; creada: string; oculta: boolean;
  autor: string; autorId: string; denuncias: string[];
}
export interface DatosEdicion { region: Region; anio: number | null; titulo: string | null; ean: string | null }
export interface EdicionAdmin extends DatosEdicion { id: number; serial: string; baja: boolean }
export interface JuegoAdmin { id: number; titulo: string; clave: string; ediciones: EdicionAdmin[] }
export interface AccionRegistrada { id: number; accion: string; sobre: string; detalle: unknown; fecha: string; admin: string | null }
interface Pagina { total: number; porPagina: number }

const consulta = (buscar: string, pagina: number) => `?buscar=${encodeURIComponent(buscar)}&pagina=${pagina}`;

/** Las rutas /admin de la API. Los permisos los decide la API en cada pedido, no esta pantalla. */
@Injectable({ providedIn: 'root' })
export class AdminService {
  private readonly api = inject(ApiService);

  resumen(): Promise<ResumenAdmin> { return this.api.get('/admin/resumen'); }
  registro(): Promise<AccionRegistrada[]> { return this.api.get('/admin/registro'); }

  usuarios(buscar: string, pagina: number): Promise<Pagina & { usuarios: UsuarioAdmin[] }> {
    return this.api.get('/admin/usuarios' + consulta(buscar, pagina));
  }
  cambiarUsuario(id: string, cambio: { rol?: 'admin' | 'usuario'; suspendido?: boolean }): Promise<void> {
    return this.api.patch(`/admin/usuarios/${id}`, cambio);
  }

  publicaciones(filtro: FiltroForo, pagina: number): Promise<Pagina & { publicaciones: PublicacionAdmin[] }> {
    return this.api.get(`/admin/publicaciones?filtro=${filtro}&pagina=${pagina}`);
  }
  moderar(id: string, oculta: boolean): Promise<void> { return this.api.patch(`/admin/publicaciones/${id}`, { oculta }); }

  juegos(buscar: string, pagina: number): Promise<Pagina & { juegos: JuegoAdmin[] }> {
    return this.api.get('/admin/juegos' + consulta(buscar, pagina));
  }
  crearJuego(titulo: string): Promise<{ id: number }> { return this.api.post('/admin/juegos', { titulo }); }
  editarJuego(id: number, titulo: string): Promise<void> { return this.api.patch(`/admin/juegos/${id}`, { titulo }); }
  crearEdicion(juegoId: number, serial: string, d: DatosEdicion): Promise<{ id: number }> {
    return this.api.post(`/admin/juegos/${juegoId}/ediciones`, { serial, ...d });
  }
  editarEdicion(id: number, d: DatosEdicion): Promise<void> { return this.api.patch(`/admin/ediciones/${id}`, d); }
  bajaEdicion(id: number, baja: boolean): Promise<void> { return this.api.patch(`/admin/ediciones/${id}/baja`, { baja }); }
}
