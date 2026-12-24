// Configuración por variables de entorno (ver .env.example). Se valida al
// arrancar: si falta algo obligatorio la API no levanta, en vez de fallar en
// el primer pedido.

export type ProveedorMail = 'brevo' | 'resend' | 'ninguno';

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
  /** emails que siempre son administradores, tengan el rol o no (así nadie se queda afuera) */
  adminEmails: string[];
  /** ninguno: los mails quedan en memoria y el link sale en el log */
  mail: { proveedor: ProveedorMail; apiKey: string | null; from: string };
  google: { clientId: string; clientSecret: string } | null;
  /** pedidos por minuto y por IP (las rutas de login tienen su propio límite, más bajo) */
  limitePorMinuto: number;
  /** false apaga los límites por IP (solo para los tests) */
  limites: boolean;
  /**
   * Clave compartida con el proxy de Cloudflare (functions/api): con ella la API
   * confía en la IP del cliente que manda el proxy y entrega la sesión de la web
   * en una cookie httpOnly. Sin ella, todo pedido se trata como directo.
   */
  proxySecreto: string | null;
}

function requerida(env: NodeJS.ProcessEnv, nombre: string): string {
  const v = env[nombre]?.trim();
  if (!v) throw new Error(`Falta la variable de entorno ${nombre}`);
  return v;
}

const opcional = (env: NodeJS.ProcessEnv, nombre: string) => env[nombre]?.trim() || null;
const sinBarraFinal = (url: string) => url.replace(/\/+$/, '');

function configMail(env: NodeJS.ProcessEnv): Config['mail'] {
  const apiKey = opcional(env, 'MAIL_API_KEY');
  const proveedor = (opcional(env, 'MAIL_PROVEEDOR') ?? 'ninguno') as ProveedorMail;
  if (!['brevo', 'resend', 'ninguno'].includes(proveedor)) throw new Error('MAIL_PROVEEDOR: brevo, resend o ninguno');
  if (proveedor !== 'ninguno' && !apiKey) throw new Error(`Falta MAIL_API_KEY para ${proveedor}`);
  return { proveedor, apiKey, from: opcional(env, 'MAIL_FROM') ?? 'Mi Colección PS3 <no-responder@localhost>' };
}

export function cargarConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const jwtSecret = requerida(env, 'JWT_SECRET');
  if (jwtSecret.length < 32) throw new Error('JWT_SECRET tiene que tener al menos 32 caracteres');
  const frontUrl = sinBarraFinal(requerida(env, 'FRONT_URL'));
  const googleId = opcional(env, 'GOOGLE_CLIENT_ID');
  const googleSecret = opcional(env, 'GOOGLE_CLIENT_SECRET');
  const proxySecreto = opcional(env, 'PROXY_SECRETO');
  if (proxySecreto && proxySecreto.length < 32) throw new Error('PROXY_SECRETO tiene que tener al menos 32 caracteres');
  return {
    port: Number(env.PORT ?? 3000),
    databaseUrl: requerida(env, 'DATABASE_URL'),
    jwtSecret,
    accessTtlMin: Number(env.ACCESS_TTL_MIN ?? 15),
    refreshTtlDias: Number(env.REFRESH_TTL_DIAS ?? 60),
    frontUrl,
    apiUrl: sinBarraFinal(opcional(env, 'API_URL') ?? `http://localhost:${env.PORT ?? 3000}`),
    corsOrigins: (env.CORS_ORIGINS ?? frontUrl).split(',').map((o) => sinBarraFinal(o.trim())).filter(Boolean),
    confirmarEmail: env.CONFIRMAR_EMAIL !== 'false',
    demoEmail: opcional(env, 'DEMO_EMAIL')?.toLowerCase() ?? null,
    adminEmails: (env.ADMIN_EMAILS ?? '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean),
    mail: configMail(env),
    google: googleId && googleSecret ? { clientId: googleId, clientSecret: googleSecret } : null,
    limitePorMinuto: Number(env.LIMITE_POR_MINUTO ?? 300),
    limites: env.LIMITES !== 'false',
    proxySecreto,
  };
}

export const CONFIG = Symbol('CONFIG');
