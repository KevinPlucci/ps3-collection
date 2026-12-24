# Mi Colección PS3

App para llevar una colección de juegos **físicos** de PS3: catálogo mundial de 5
regiones (2.142 juegos, 5.632 ediciones), escáner de códigos de barras, wishlist,
dashboard y trofeos de tu cuenta PSN. Con estética del menú de la PS3 (XMB).

| | |
|---|---|
| **Producción** | <https://ps3-collection.pages.dev> (rama `main`) |
| **API** | <https://ps3-collection-api.onrender.com> (carpeta [`server/`](server/README.md)) |
| **Android** | APK de debug, versión 2.1 (ver [TECNICO.md](TECNICO.md#10-app-de-android)) |
| **Stack** | Angular 22 + Ionic 9 + Capacitor 9 · NestJS 12 + PostgreSQL 18 + Drizzle · Cloudflare Pages, Render y Neon |

![Portada: iniciar sesión o crear cuenta](docs/capturas/entrar.png)

## Pantallas

| Catálogo | Míos |
|---|---|
| ![Catálogo con búsqueda, filtros y «Lo tengo»](docs/capturas/catalogo.png) | ![Míos: la colección con carátulas y regiones](docs/capturas/mios.png) |
| **Dashboard** | **Wishlist** |
| ![Dashboard: progreso por región y año](docs/capturas/dashboard.png) | ![Wishlist con prioridad y precio máximo](docs/capturas/wishlist.png) |
| **Escáner** | **Ajustes** |
| ![Escáner de códigos de barras](docs/capturas/escanear.png) | ![Ajustes: cuenta, sincronización, PSN y tema](docs/capturas/ajustes.png) |

Las capturas se regeneran solas con la app y la API corriendo:
`CAPTURAS=1 npx playwright test capturas` (ver [docs/QA.md](docs/QA.md)).

## Documentación

| Documento | Contenido |
|---|---|
| [FUNCIONAL.md](FUNCIONAL.md) | Qué hace la app: pantallas, escáner, cuenta PSN, reglas y criterios, historial |
| [TECNICO.md](TECNICO.md) | Cómo está hecha: desarrollo, estructura, sincronización, Android y configuración |
| [server/README.md](server/README.md) | La API: endpoints, base de datos, sesiones, deploy y respaldos |
| [docs/INFORME.md](docs/INFORME.md) | Qué entra, qué sale, qué toca y qué no cada parte, con sus diagramas |
| [docs/QA.md](docs/QA.md) | Plan de pruebas: niveles, casos de aceptación (UAT), automatizadas y manuales |

## Qué tiene

- **Catálogo** con búsqueda tolerante, filtros y las ediciones de cada juego.
- **Míos** en dos pestañas: *Mi colección* (tus cajas) y *Jugados en tu PS3* (tu cuenta PSN).
- **Escáner**: reconoce el juego por el código de barras y lo suma a tu colección,
  incluida la reedición de la caja (Platinum, Essentials…).
- **Trofeos** sincronizados con PSN, **wishlist**, **dashboard** y respaldos.
- **Comunidad**: reseñas y respuestas por juego, con moderación.
- **Informes**: para jugar, gastos (CSV y PDF), casi completo y horas; link público de la colección.
- **Administración**: usuarios, moderación y alta, baja y modificación del catálogo.
- Funciona **sin conexión** y se sincroniza entre dispositivos.
- En **español o inglés**, en **modo oscuro o claro**, con precios en **dólares o pesos**.

## Empezar

```bash
npm install
# la API y su base local (otra terminal, ver server/README.md)
cd server && npm install && npm run db:local      # Postgres embebido en :5433
cd server && npm run db:migrate && npm run db:seed && npm run dev   # API en :3000

npx ionic serve                                        # la app en :8100
npx ng test --watch=false    # tests unitarios (Vitest)
npx playwright test                                    # punta a punta (app + API)
npx ng build                                           # build (www/)
```

