import { timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { Config } from '../config';

/** Headers que pone el proxy de Cloudflare (functions/api/[[ruta]].ts). */
export const HEADER_SECRETO = 'x-proxy-secreto';
export const HEADER_IP = 'x-cliente-ip';

declare module 'express' {
  interface Request {
    /** true si el pedido llegó por el proxy de la web (mismo sitio que el front) */
    viaProxy?: boolean;
  }
}

function igual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Reconoce los pedidos del proxy por su clave. Solo a esos se les cree la IP
 * del cliente que mandan (para los límites por IP); a cualquier otro, esos
 * headers se le borran, así nadie puede hacerse pasar por otra IP.
 */
export function reconocerProxy(config: Config) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const clave = req.headers[HEADER_SECRETO];
    const ip = req.headers[HEADER_IP];
    req.viaProxy = !!config.proxySecreto && typeof clave === 'string' && igual(clave, config.proxySecreto);
    if (req.viaProxy && typeof ip === 'string' && ip.length <= 45) {
      Object.defineProperty(req, 'ip', { value: ip, configurable: true });
    }
    delete req.headers[HEADER_SECRETO];
    delete req.headers[HEADER_IP];
    next();
  };
}
