import { Transform } from 'class-transformer';
import { IsEmail, IsOptional, IsString, Length, Matches, MaxLength, ValidateIf } from 'class-validator';

// Mismos límites que src/app/core/validacion.ts del front.
const PASS_MIN = 8;
const PASS_MAX = 72; // bcrypt ignora lo que pasa de 72 bytes
export const NPSSO_RE = /^[A-Za-z0-9]{64}$/;

const recortar = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
const email = () => Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value));

export class RegistroDto {
  @email() @IsEmail({}, { message: 'El email no es válido.' }) @MaxLength(254)
  email: string;

  @IsString() @Length(PASS_MIN, PASS_MAX, { message: `La contraseña tiene que tener entre ${PASS_MIN} y ${PASS_MAX} caracteres.` })
  password: string;

  @recortar() @IsString() @Length(1, 60, { message: 'El nombre tiene que tener entre 1 y 60 caracteres.' })
  firstName: string;

  @recortar() @IsOptional() @IsString() @MaxLength(60)
  lastName?: string;

  @recortar() @IsOptional() @ValidateIf((_, v) => v !== '') @Matches(NPSSO_RE, { message: 'El token de PSN son 64 letras y números.' })
  psnNpsso?: string;
}

export class LoginDto {
  @email() @IsEmail({}, { message: 'El email no es válido.' })
  email: string;

  // sin mínimo: las cuentas que vienen de Supabase pueden tener contraseñas de 6
  @IsString() @Length(1, PASS_MAX)
  password: string;
}

export class EmailDto {
  @email() @IsEmail({}, { message: 'El email no es válido.' })
  email: string;
}

export class TokenDto {
  @IsString() @Length(20, 200)
  token: string;
}

/** Canje del login con Google; la app de Android suma su verificador PKCE (RFC 7636). */
export class CanjeDto extends TokenDto {
  @IsOptional() @IsString() @Matches(/^[A-Za-z0-9._~-]{43,128}$/)
  verificador?: string;
}

export class RefreshDto {
  /** La app de Android lo manda acá; la web lo tiene en una cookie httpOnly. */
  @IsOptional() @IsString() @Length(20, 200)
  refreshToken?: string;
}

export class NuevaPasswordDto extends TokenDto {
  @IsString() @Length(PASS_MIN, PASS_MAX, { message: `La contraseña tiene que tener entre ${PASS_MIN} y ${PASS_MAX} caracteres.` })
  password: string;
}

export class ActualizarCuentaDto {
  @recortar() @IsOptional() @IsString() @Length(1, 60)
  firstName?: string;

  @recortar() @IsOptional() @IsString() @MaxLength(60)
  lastName?: string;

  /** '' o null lo borra */
  @recortar() @IsOptional() @ValidateIf((_, v) => v !== '' && v !== null) @Matches(NPSSO_RE, { message: 'El token de PSN son 64 letras y números.' })
  psnNpsso?: string | null;
}

export class CambioPasswordDto {
  @IsString() @Length(1, PASS_MAX)
  actual: string;

  @IsString() @Length(PASS_MIN, PASS_MAX, { message: `La contraseña tiene que tener entre ${PASS_MIN} y ${PASS_MAX} caracteres.` })
  nueva: string;
}

export class BorrarCuentaDto {
  /** obligatoria salvo en cuentas que solo entran con Google */
  @IsOptional() @IsString() @Length(1, PASS_MAX)
  password?: string;
}
