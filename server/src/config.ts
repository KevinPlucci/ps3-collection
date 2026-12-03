// Configuración por variables de entorno (ver .env.example). Se valida al
// arrancar: si falta algo obligatorio la API no levanta, en vez de fallar en
// el primer pedido.

export interface Config {
  port: number;
  databaseUrl: string;
  /** firma de los JWT de acceso; mínimo 32 caracteres */
  jwtSecret: string;
  /** minutos de vida del JWT de acceso */
  accessTtlMin: number;
  /** días de vida de una sesión (refresh token) */
  refreshTtlDias: number;
  /** dónde vive el front: los links de los emails y la vuelta de Google van ahí */
  frontUrl: string;
  /** URL pública de esta API (para la vuelta de Google) */
  apiUrl: string;
  /** orígenes que pueden llamar a la API desde un navegador */
  corsOrigins: string[];
  /** false: las cuentas nuevas entran sin confirmar el email (solo para desarrollo) */
  confirmarEmail: boolean;
  /** cuenta demo compartida: no se modifica ni se borra */
  demoEmail: string | null;
  mail: { resendKey: string | null; from: string };
  google: { clientId: string; clientSecret: string } | null;
  /** pedidos por minuto y por IP (las rutas de login tienen su propio límite, más bajo) */
  limitePorMinuto: number;
  /** false apaga los límites por IP (solo para los tests) */
  limites: boolean;
}

function requerida(env: NodeJS.ProcessEnv, nombre: string): string {
  const v = env[nombre]?.trim();
  if (!v) throw new Error(`Falta la variable de entorno ${nombre}`);
  return v;
}

const opcional = (env: NodeJS.ProcessEnv, nombre: string) => env[nombre]?.trim() || null;
const sinBarraFinal = (url: string) => url.replace(/\/+$/, '');

export function cargarConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const jwtSecret = requerida(env, 'JWT_SECRET');
  if (jwtSecret.length < 32) throw new Error('JWT_SECRET tiene que tener al menos 32 caracteres');
  const frontUrl = sinBarraFinal(requerida(env, 'FRONT_URL'));
  const googleId = opcional(env, 'GOOGLE_CLIENT_ID');
  const googleSecret = opcional(env, 'GOOGLE_CLIENT_SECRET');
  return {
    port: Number(env.PORT ?? 3000),
    databaseUrl: requerida(env, 'DATABASE_URL'),
    jwtSecret,
    accessTtlMin: Number(env.ACCESS_TTL_MIN ?? 15),
    refreshTtlDias: Number(env.REFRESH_TTL_DIAS ?? 60),
    frontUrl,
    apiUrl: sinBarraFinal(env.API_URL?.trim() || `http://localhost:${env.PORT ?? 3000}`),
    corsOrigins: (env.CORS_ORIGINS ?? frontUrl).split(',').map((o) => sinBarraFinal(o.trim())).filter(Boolean),
    confirmarEmail: env.CONFIRMAR_EMAIL !== 'false',
    demoEmail: opcional(env, 'DEMO_EMAIL')?.toLowerCase() ?? null,
    mail: { resendKey: opcional(env, 'RESEND_API_KEY'), from: env.MAIL_FROM?.trim() || 'Mi Colección PS3 <onboarding@resend.dev>' },
    google: googleId && googleSecret ? { clientId: googleId, clientSecret: googleSecret } : null,
    limitePorMinuto: Number(env.LIMITE_POR_MINUTO ?? 300),
    limites: env.LIMITES !== 'false',
  };
}

export const CONFIG = Symbol('CONFIG');
