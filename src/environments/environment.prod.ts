export const environment = {
  production: true,
  apiUrl: 'https://ps3-collection-api.onrender.com',
  // la web llega a la API por functions/api (mismo sitio: sesión en cookie httpOnly)
  apiWeb: '/api',
  demoEmail: 'kmplucci9911+demo@gmail.com',
  demoPassword: 'PS3demo!2026',
  /** Sentry (reporte de errores del front). Vacío = apagado. Es público: va en el JS. */
  sentryDsn: 'https://f565c2a38931f875d80f8370ec2792e0@o4512573587128320.ingest.us.sentry.io/4512573593812992',
};
