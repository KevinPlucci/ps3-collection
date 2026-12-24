// Cuerpos de PATCH /<recurso>: { upsert: [...], remove: [...] }, que es lo que
// sube cada service del front (altas/cambios y bajas pendientes, en tandas).
// Los límites son los mismos de la base (CHECK) y de src/app/core/validacion.ts.
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsISO8601, IsNumber, IsOptional, IsString,
  IsUUID, Length, Matches, Max, MaxLength, Min, ValidateNested,
} from 'class-validator';
import { CONDICIONES, REGIONES, VARIANTES } from '../db/schema';

const MAX_SERIALS = 10_000; // una importación de respaldo puede traer el catálogo entero
const MAX_FILAS = 2_000;
/** forma de un serial; si existe o no lo decide el catálogo (los desconocidos se ignoran) */
const SERIAL = /^[A-Z0-9-]{4,20}$/;
const URL_HTTPS = /^https:\/\/[^\s"'<>]+$/;

const claves = (max: number, ...v: PropertyDecorator[]) => {
  const decs = [IsArray(), ArrayMaxSize(max), IsString({ each: true }), ...v];
  return (target: object, key: string) => decs.forEach((d) => d(target, key));
};

// ---------- colección ----------

export class ColeccionPatchDto {
  @IsOptional() @claves(MAX_SERIALS, Matches(SERIAL, { each: true }))
  upsert: string[] = [];

  @IsOptional() @claves(MAX_SERIALS, Matches(SERIAL, { each: true }))
  remove: string[] = [];
}

/** Lo que pagó el usuario por una edición que tiene, en dólares. */
export class PrecioPagadoDto {
  @Matches(SERIAL)
  serial: string;

  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(99999)
  precio: number;
}

export class PreciosPatchDto {
  @IsOptional() @IsArray() @ArrayMaxSize(MAX_FILAS) @ValidateNested({ each: true }) @Type(() => PrecioPagadoDto)
  upsert: PrecioPagadoDto[] = [];

  @IsOptional() @claves(MAX_FILAS, Matches(SERIAL, { each: true }))
  remove: string[] = [];
}

/** Los datos de una copia que el usuario tiene: estado, cuándo la compró y notas. */
export class DetalleCopiaDto {
  @Matches(SERIAL)
  serial: string;

  @IsIn(CONDICIONES)
  condicion: (typeof CONDICIONES)[number];

  /** día (AAAA-MM-DD), sin hora: con hora, cambiaba de día según la zona */
  @IsOptional() @Matches(/^(19|20)\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/) @IsISO8601({ strict: true })
  compradaEl?: string | null;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() || null : value))
  @IsOptional() @IsString() @MaxLength(500)
  notas?: string | null;
}

export class DetallesPatchDto {
  @IsOptional() @IsArray() @ArrayMaxSize(MAX_FILAS) @ValidateNested({ each: true }) @Type(() => DetalleCopiaDto)
  upsert: DetalleCopiaDto[] = [];

  @IsOptional() @claves(MAX_FILAS, Matches(SERIAL, { each: true }))
  remove: string[] = [];
}

// ---------- horas jugadas ----------

export class HorasDto {
  @IsString() @Length(1, 200)
  gameKey: string;

  /** hasta 10 años seguidos: el mismo tope que la base */
  @IsInt() @Min(1) @Max(5_256_000)
  minutos: number;
}

export class HorasPatchDto {
  @IsOptional() @IsArray() @ArrayMaxSize(MAX_FILAS) @ValidateNested({ each: true }) @Type(() => HorasDto)
  upsert: HorasDto[] = [];

  @IsOptional() @claves(MAX_FILAS, Length(1, 200, { each: true }))
  remove: string[] = [];
}

// ---------- compartir ----------

export class CompartirDto {
  @IsBoolean()
  activo: boolean;

  /** true: link nuevo; el anterior deja de andar */
  @IsOptional() @IsBoolean()
  renovar?: boolean;
}

// ---------- wishlist ----------

export class WishlistItemDto {
  @IsString() @Length(1, 200)
  gameKey: string;

  @IsInt() @Min(1) @Max(5)
  priority: number;

  @IsOptional() @IsIn(REGIONES)
  preferredRegion?: string | null;

  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(99999)
  maxPrice?: number | null;

  /** edición exacta buscada; vacía = cualquiera */
  @IsOptional() @Matches(SERIAL)
  editionSerial?: string | null;
}

export class WishlistPatchDto {
  @IsOptional() @IsArray() @ArrayMaxSize(MAX_FILAS) @ValidateNested({ each: true }) @Type(() => WishlistItemDto)
  upsert: WishlistItemDto[] = [];

  @IsOptional() @claves(MAX_FILAS, Length(1, 200, { each: true }))
  remove: string[] = [];
}

// ---------- códigos de barras ----------

export class CodigoDto {
  @Matches(/^[0-9]{8,14}$/)
  ean: string;

  @Matches(SERIAL)
  serial: string;

  @IsOptional() @MaxLength(500) @Matches(URL_HTTPS)
  coverUrl?: string | null;

  @IsOptional() @IsIn(VARIANTES)
  variante?: string | null;
}

export class CodigosPatchDto {
  @IsOptional() @IsArray() @ArrayMaxSize(MAX_FILAS) @ValidateNested({ each: true }) @Type(() => CodigoDto)
  upsert: CodigoDto[] = [];

  @IsOptional() @claves(MAX_FILAS, Matches(/^[0-9]{8,14}$/, { each: true }))
  remove: string[] = [];
}

export class EanDto {
  @Matches(/^[0-9]{8,14}$/)
  ean: string;
}

// ---------- checklist ----------

export class ChecklistItemDto {
  @IsUUID()
  id: string;

  @IsString() @Length(1, 200)
  gameKey: string;

  @IsIn(['trophy', 'progress'])
  kind: string;

  @IsString() @Length(1, 300)
  title: string;

  @IsOptional() @IsString() @MaxLength(30)
  category?: string | null;

  @IsOptional() @IsBoolean()
  done?: boolean;

  @IsOptional() @IsInt() @Min(-1_000_000) @Max(1_000_000)
  position?: number;

  @IsOptional() @IsString() @MaxLength(1000)
  detail?: string | null;

  @IsOptional() @MaxLength(1000) @Matches(URL_HTTPS)
  iconUrl?: string | null;

  @IsOptional() @IsBoolean()
  hidden?: boolean;
}

export class ChecklistPatchDto {
  @IsOptional() @IsArray() @ArrayMaxSize(MAX_FILAS) @ValidateNested({ each: true }) @Type(() => ChecklistItemDto)
  upsert: ChecklistItemDto[] = [];

  @IsOptional() @claves(MAX_FILAS, IsUUID('all', { each: true }))
  remove: string[] = [];
}

// ---------- progreso de PSN ----------

export class PsnProgresoDto {
  @IsString() @Length(1, 200)
  gameKey: string;

  @IsInt() @Min(0) @Max(100)
  progress: number;

  @IsOptional() @IsInt() @Min(0) @Max(32767)
  earned?: number | null;

  @IsOptional() @IsInt() @Min(0) @Max(32767)
  total?: number | null;

  @IsOptional() @IsString() @MaxLength(300)
  psnTitle?: string | null;

  @IsOptional() @IsISO8601()
  lastTrophyAt?: string | null;
}

export class PsnProgresoPatchDto {
  @IsOptional() @IsArray() @ArrayMaxSize(MAX_FILAS) @ValidateNested({ each: true }) @Type(() => PsnProgresoDto)
  upsert: PsnProgresoDto[] = [];

  @IsOptional() @claves(MAX_FILAS, Length(1, 200, { each: true }))
  remove: string[] = [];
}
