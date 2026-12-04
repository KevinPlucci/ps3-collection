import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';

/** Lo que trae el JWT de acceso de cada pedido. */
export interface Sesion {
  /** id del usuario */
  uid: string;
  email: string;
  /** id de la sesión (refresh token) que emitió este JWT */
  sid: string;
}

export const ES_PUBLICO = 'esPublico';
/** La ruta no pide sesión (por defecto todas la piden). */
export const Publico = () => SetMetadata(ES_PUBLICO, true);

/** La sesión del pedido; solo en rutas con sesión. */
export const SesionActual = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): Sesion => ctx.switchToHttp().getRequest().sesion,
);
