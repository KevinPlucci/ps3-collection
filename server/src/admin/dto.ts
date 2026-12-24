import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Length, Matches, Max, MaxLength, Min } from 'class-validator';
import { REGIONES, ROLES } from '../db/schema';
import { PaginaDto } from '../foro/dto';

const recortar = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
const vacioEsNull = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() || null : value));

export class BuscarDto extends PaginaDto {
  @recortar() @IsOptional() @IsString() @MaxLength(100)
  buscar = '';
}

export class CambiarUsuarioDto {
  @IsOptional() @IsIn(ROLES)
  rol?: (typeof ROLES)[number];

  @IsOptional() @IsBoolean()
  suspendido?: boolean;
}

export const FILTROS_FORO = ['reportadas', 'ocultas', 'todas'] as const;

export class FiltroForoDto extends PaginaDto {
  @IsOptional() @IsIn(FILTROS_FORO)
  filtro: (typeof FILTROS_FORO)[number] = 'reportadas';
}

export class ModerarDto {
  @IsBoolean()
  oculta: boolean;
}

export class JuegoDto {
  @recortar() @IsString() @Length(1, 200)
  titulo: string;
}

/** Los datos corregibles de una edición; el serial no cambia: es su identidad. */
export class EdicionDto {
  @IsIn(REGIONES)
  region: (typeof REGIONES)[number];

  /** null = sin fecha confiable */
  @IsOptional() @IsInt() @Min(2006) @Max(2030)
  anio?: number | null;

  /** título de la edición si difiere del juego */
  @vacioEsNull() @IsOptional() @IsString() @MaxLength(300)
  titulo?: string | null;

  /** código de barras verificado */
  @vacioEsNull() @IsOptional() @Matches(/^[0-9]{8,14}$/, { message: 'El código de barras tiene de 8 a 14 números.' })
  ean?: string | null;
}

export class EdicionNuevaDto extends EdicionDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.toUpperCase().replace(/[\s-]/g, '') : value))
  @Matches(/^B[CL][A-Z][SMD]\d{5}$/, { message: 'Ese no es un serial de una caja de PS3 (ej.: BLUS30443).' })
  serial: string;
}

export class BajaDto {
  @IsBoolean()
  baja: boolean;
}

export class IdDto {
  @Type(() => Number) @IsInt() @Min(1)
  id: number;
}
