import { HttpException, HttpStatus } from '@nestjs/common';

/**
 * Error con un código estable para el front y un mensaje en español listo
 * para mostrar: { code, message }.
 */
export class ErrorApi extends HttpException {
  constructor(status: HttpStatus, code: string, message: string) {
    super({ code, message }, status);
  }
}

export const noAutorizado = (code: string, message: string) => new ErrorApi(HttpStatus.UNAUTHORIZED, code, message);
export const prohibido = (code: string, message: string) => new ErrorApi(HttpStatus.FORBIDDEN, code, message);
export const invalido = (code: string, message: string) => new ErrorApi(HttpStatus.BAD_REQUEST, code, message);
export const conflicto = (code: string, message: string) => new ErrorApi(HttpStatus.CONFLICT, code, message);
export const noEncontrado = (code: string, message: string) => new ErrorApi(HttpStatus.NOT_FOUND, code, message);
