export const environment = {
  production: true,
  apiUrl: 'https://ps3-collection-api.onrender.com',
  // la web llega a la API por functions/api (mismo sitio: sesión en cookie httpOnly)
  apiWeb: '/api',
  demoEmail: 'kmplucci9911+demo@gmail.com',
  demoPassword: 'PS3demo!2026',
  /** Sentry (reporte de errores del front). Vacío = apagado. Es público: va en el JS. */
  sentryDsn: '',
};
