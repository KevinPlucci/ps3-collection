import { Transform, Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';

const recortar = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

export class PaginaDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(10_000)
  pagina = 1;
}

export class ForoJuegoDto extends PaginaDto {
  @IsString() @Length(1, 200)
  juego: string;
}

export class TextoDto {
  @recortar() @IsString() @Length(1, 4000, { message: 'El texto tiene que tener entre 1 y 4000 caracteres.' })
  texto: string;
}

export class ResenaDto extends TextoDto {
  @IsString() @Length(1, 200)
  juego: string;

  @IsInt() @Min(1) @Max(10)
  puntaje: number;
}

export class EditarDto extends TextoDto {
  /** solo en reseñas */
  @IsOptional() @IsInt() @Min(1) @Max(10)
  puntaje?: number;
}

export class ReporteDto {
  @recortar() @IsString() @Length(3, 300, { message: 'Contá el motivo (de 3 a 300 caracteres).' })
  motivo: string;
}
