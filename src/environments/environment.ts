export const environment = {
  production: false,
  // API propia (carpeta server/): `npm run db:local` y `npm run dev` ahí adentro.
  // Vacío = sin nube: la colección queda solo en este dispositivo.
  apiUrl: 'http://localhost:3000',
  // sin proxy en desarrollo: la web habla directo con la API
  apiWeb: '',
  // Cuenta demo real y confirmada (#5): botón "Probar con cuenta demo" del login.
  demoEmail: 'kmplucci9911+demo@gmail.com',
  demoPassword: 'PS3demo!2026',
  /** Sentry (reporte de errores del front). Vacío = apagado. Es público: va en el JS. */
  sentryDsn: '',
};
