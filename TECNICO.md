# Mi Colección PS3 — Técnico

Cómo está hecha, cómo se corre y cómo se publica. Qué hace cada pantalla está en
[FUNCIONAL.md](FUNCIONAL.md).

## 1. Stack

| Parte | Tecnología |
|---|---|
| Front | Angular 22 (standalone, signals, OnPush) + Ionic 8 |
| Android | Capacitor 9 (`android/`, versión 2.1; Android 8 o superior) |
| API y cuentas | NestJS 12 + PostgreSQL 18 + Drizzle, sesiones JWT con refresh rotativo ([server/README.md](server/README.md)) |
| Hosting | Cloudflare Pages (`www/`) + Pages Functions (`functions/`); API en Render, base en Neon |
| Emails | Brevo (confirmación y recuperación de contraseña) |
| Tests | Vitest + jsdom (unitarios; `src/test-setup.ts` hace fallar las imágenes como sin red), Jest + Postgres embebido (API), Playwright (punta a punta) |
| Lector de códigos | `BarcodeDetector` nativo o ZXing en WebAssembly (`barcode-detector`) |

Producción: <https://ps3-collection.pages.dev> (rama `main`).
API: <https://ps3-collection-api.onrender.com>.

## 2. Desarrollo

```bash
npm install          # dependencias
npx ionic serve      # dev server con recarga en vivo (/cover/* va al proxy de producción)
npx ng build         # build de producción (sale en www/)
npx ng lint
npx ng test --watch=false   # tests unitarios (Vitest + jsdom)
npx playwright test                                   # punta a punta: app (:8100) + API (:3000)
```

La app habla con la API de `environment.apiUrl` (`http://localhost:3000` en
desarrollo). Cómo levantar la API y su Postgres local: [server/README.md](server/README.md).
Con `apiUrl` vacía la app funciona sin nube (todo queda en el dispositivo).

La prueba de humo de una API publicada usa una cuenta de **prueba** (escribe y
deshace filas; nunca la personal):

```powershell
$env:API_URL="https://ps3-collection-api.onrender.com"
$env:E2E_EMAIL="prueba@..."; $env:E2E_PASSWORD="..."; node scripts/test_e2e.mjs
```

Plan de pruebas completo (niveles, UAT y manuales): [docs/QA.md](docs/QA.md).

## 3. Estructura

```
src/app/
  core/       servicios y lógica sin interfaz (un archivo por tema, con su .spec)
  core/api/   cliente de la API: ApiService, SesionStore y CanalSync
  features/   pantallas: auth, catalog, mine, dashboard, wishlist, scanner, settings,
              informes, comunidad, compartida (pública), admin
  shared/     componentes: carátula, ficha del juego (4 tarjetas), foro, ediciones, piezas PS3
  testing/    API falsa en memoria para los tests (fake-api.ts)
server/       la API (NestJS + Drizzle) con su catálogo, migraciones, tests y Docker
functions/    Pages Functions: cover/ (carátulas) y upc/ (base de códigos)
e2e/          pruebas punta a punta con Playwright y capturas del README
scripts/      generación del catálogo, carátulas, íconos y pruebas
```

Servicios principales de `core/`:

| Archivo | Qué hace |
|---|---|
| `api/api.service.ts` | Cliente HTTP: token, renovación (una a la vez, también entre pestañas) y errores `ErrorApi` en español |
| `api/sesion.store.ts` | Guarda la cuenta (y en Android el refresh token); el JWT de acceso solo en memoria |
| `api/canal-sync.ts` | Protocolo de sync de un recurso: `GET` todo, `PATCH {upsert, remove}` en tandas, pendientes y orden |
| `auth.service.ts` | Entrar, registrarse, links de los emails, Google y la cuenta (Ajustes) |
| `catalog.service.ts` | Carga `assets/catalog.json` y arma búsqueda, años y regiones |
| `collection.service.ts` | Colección (serials) local + sync con `/coleccion` |
| `precios-pagados.service.ts` | Lo pagado por cada edición (dólares) y el valor de la colección; sync con `/coleccion/precios`, en la misma cola que la colección |
| `mapa-sincronizado.ts` | Base común de «un valor por clave» con copia local y sync: la heredan precios, detalles y horas |
| `detalles-copia.service.ts`, `horas.service.ts` | Estado, fecha y notas de cada copia; minutos jugados por juego |
| `informes.ts` | Cálculos de Informes: funciones puras, sin Angular |
| `catalogo-cambios.ts` | Aplica las correcciones del ABM (`GET /catalogo/cambios`) sobre `catalog.json` |
| `foro.service.ts`, `admin.service.ts`, `compartir.service.ts` | Clientes de esas rutas; sin copia local |
| `barcode.service.ts` | Vínculos código → serial, foto y reedición; sync con `/codigos` |
| `psn.service.ts` | Importa juegos y trofeos de PSN; espeja la cuenta vinculada |
| `psn-match.ts` | Único lugar con el cruce de títulos PSN ↔ catálogo |
| `codigos.ts` | Nombre de tienda → juego, región por prefijo GS1, reedición |
| `pending-ops.ts` | Registro de cambios sin subir (reconciliación al abrir) |
| `validacion.ts` | Reglas de validación de todos los campos |
| `i18n.ts`, `i18n.en.ts` | Idioma: `t()` y el pipe `t`; la clave es el texto en español |
| `preferencias.ts` | Leer y guardar una preferencia del dispositivo (idioma, tema, moneda, vista de Míos, modo del Escáner) sin fallar si no hay almacenamiento |
| `theme.service.ts` | Tema: color del fondo, onda y modo claro/oscuro (`data-modo` en `<html>`) |
| `moneda.service.ts` | Moneda para mostrar (USD/ARS) con la cotización de DolarApi; los precios se guardan en USD |
| `sin-trofeos.service.ts` | Juegos de PS3 sin soporte de trofeos (`assets/sin-trofeos.json`, guía de PSU 2021, con alias de nombres del catálogo) |
| `wishlist.service.ts`, `checklist.service.ts` | Wishlist, checklist/trofeos |

## 4. Sincronización

Cada dispositivo guarda una copia local (la app responde al instante y funciona sin
red). Al abrir la app **manda la nube**, y encima se aplica lo que ese dispositivo
cambió sin llegar a subir (`core/pending-ops.ts`). Antes se unía local ∪ nube y las
bajas hechas en otro dispositivo reaparecían. Después, cada cambio se sube en orden.

`sync-utils.ts` (`watchAccount`) reacciona solo al cambio de usuario, no a cada
renovación de sesión, y limpia los datos locales cuando entra otra cuenta.

Cada servicio (colección, wishlist, códigos, checklist) usa un `CanalSync`: baja todo
con `GET /<recurso>` y sube con `PATCH /<recurso> { upsert, remove }` de a 1.000 filas,
de a un pedido por vez. La API identifica ediciones por **serial** y juegos por
**norm_key** (las mismas claves de `catalog.json`): el front ya no traduce a ids.
Si se cierra la sesión o cambia la cuenta con una subida en cola, esa subida se descarta.

Sesión: un JWT de acceso de 15 minutos y un refresh token opaco (60 días) que la API
rota en cada renovación. `ApiService` renueva antes de que venza o ante un 401, una
sola vez aunque haya pedidos en paralelo, y entre pestañas lo ordena con Web Locks.

Dónde vive cada token:

| | Web publicada | App de Android | Web en desarrollo |
|---|---|---|---|
| Camino a la API | `/api/*` → `functions/api/[[ruta]].ts` → Render | directo a Render | directo a `localhost:3000` |
| JWT de acceso | solo en memoria | solo en memoria | solo en memoria |
| Refresh token | cookie `ps3_rt` httpOnly, Secure, SameSite=Strict, Path=/api/auth | almacenamiento privado de la app | localStorage |
| localStorage `ps3_sesion_v1` | solo los datos de la cuenta | cuenta + refresh token | cuenta + refresh token |

La web pasa por el proxy porque la API está en otro dominio y una cookie suya sería
de terceros (los navegadores la bloquean). La API entrega la sesión en cookie solo a
pedidos con `X-Proxy-Secreto` válido (`PROXY_SECRETO`, igual en Cloudflare Pages y en
Render), y solo a esos les cree la IP del visitante (`X-Cliente-IP`) para los límites
por IP. Un pedido directo con esos headers falsos se trata como cualquier otro.
Las sesiones guardadas por versiones anteriores (tokens en localStorage) pasan solas
a la cookie en la primera renovación.

Otras defensas: cerrar sesión, cambiar la contraseña o borrar la cuenta invalida en
el momento los JWT de esas sesiones (lista en memoria de la API, `Revocadas`); el
login con Google de la app usa PKCE (el código de un solo uso no sirve sin el
verificador que guardó la app); si alguien registró un email ajeno sin confirmarlo,
cuando el dueño entra con Google se anulan la contraseña y el token de PSN que había
(test en `server/test/auth.e2e-spec.ts`); el token de PSN se guarda pero nunca vuelve al front
(`psnVinculado: boolean`). Las demás pruebas están en
`server/test/seguridad.e2e-spec.ts`.

## 5. API y base de datos

Todo está en [server/README.md](server/README.md): endpoints, tablas, migraciones
(drizzle-kit, se aplican solas al arrancar), sesiones, emails, precios, Docker y deploy.

| Antes (Supabase) | Ahora (API propia) |
|---|---|
| Auth de Supabase | `/auth/*` y `/cuenta` (bcrypt, JWT, refresh rotativo, links de un solo uso) |
| Tablas con RLS | `/coleccion`, `/coleccion/precios`, `/wishlist`, `/codigos`, `/checklist`, `/psn/progreso` (el usuario sale del token) |
| Edge Function `psn-trophies` | `POST /psn/juegos` y `POST /psn/trofeos` |
| Edge Function `yt-search` | `GET /videos?q=` |
| Edge Function `refresh-prices` (nunca desplegada) | se quitó: PriceCharting es pago (queda el link gratuito «Precio» de cada edición) |
| `borrar_mi_cuenta()` | `POST /cuenta/borrar` |

## 6. Pages Functions

- **`/api/<ruta>`**: la API, del mismo sitio que la web (ver §4: sesión en cookie
  httpOnly). Pasa solo `Authorization`, `Content-Type`, `Accept` y la cookie
  `ps3_rt`; suma `X-Proxy-Secreto` y `X-Cliente-IP`. Rechaza con 403 los pedidos
  que cambian datos desde otro sitio (`Origin` o `Sec-Fetch-Site`). Variables de
  Cloudflare: `PROXY_SECRETO` (secreta, obligatoria) y `API_ORIGEN` (opcional).
- **`/cover/<idioma>/<serial>.jpg`**: proxy de carátulas de GameTDB con caché en
  Cloudflare. El idioma de cada carátula está resuelto de antemano en el campo `c`
  de `catalog.json` (una sola URL por edición, o ninguna si no tiene arte).
- **`/upc/<código>`**: consulta UPCitemdb (el navegador no puede por CORS) y
  devuelve `{ titulo, marca, imagen }`. Cachea 30 días lo encontrado y 1 día lo
  desconocido. Plan gratis: 100 consultas por día por IP; ante un 429 reintenta una
  vez y si sigue, responde 503. Solo acepta 8–14 dígitos.

En la app de Android la página corre en `https://localhost`, donde esas rutas no
existen: `ORIGEN_FUNCIONES` (en `models.ts`) las pide al sitio publicado.

## 7. Escáner y códigos de barras

- `LectorCamara` (`features/scanner/lector-camara.ts`) prende la cámara, analiza
  un cuadro cada 350 ms y avisa cada código válido; después queda en pausa hasta
  `seguir()`. La página solo decide qué hacer con el código.
- Detector nativo si el navegador lo trae (Chrome en Android y Mac). Si no (Chrome
  en Windows, Safari, Firefox), ZXing en WebAssembly, servido desde `assets/zxing/`
  y cargado recién al prender la cámara.
- Código desconocido → `/upc/` → `codigos.ts`: limpia el nombre de tienda, lo cruza
  con el catálogo (`PsnTitleIndex` y, si no, sin posesivos ni plurales), filtra
  ediciones por la región del prefijo GS1 y por las reediciones que nombra la tienda.
  Una sola posible → vínculo automático.
- «Escaneado» = la edición tiene un código en `barcode_links`. Lo que la
  importación de PSN puso en Míos sin caja escaneada (`PsnService.edicionPuestaPorPsn`)
  va a «Jugados» y nunca se saca una edición escaneada.
- Fuentes de datos de códigos evaluadas: UPCitemdb (en uso; da el nombre de tienda),
  PriceCharting (API paga, busca por UPC y separa variantes [Platinum]/[Essentials])
  y la «PAL Packaging Variant List» de la wiki de Redump (edición y código de cada
  caja PAL; sin API).

## 8. Idioma y tema

- **Idioma:** la app está escrita en español y ese texto es la clave. Las plantillas usan
  `{{ 'Texto' | t }}` y el código `t('Texto {0}', dato)`; `i18n.en.ts` tiene el inglés. Una
  frase sin traducir se ve en español. Para agregar textos: envolverlos así y sumar la
  traducción (el test de `i18n.spec.ts` verifica que los `{0}` coincidan).
- **Modo claro:** los colores de la interfaz usan `--tinta-rgb`, `--hundido-rgb` y
  `--texto-fuerte` (`global.scss`), que `[data-modo=claro]` invierte. Nada de blanco o
  negro fijo en estilos nuevos, salvo los brillos (glow), que son luz.

## 9. Carátulas y catálogo

```bash
node scripts/scan_covers.mjs   # resuelve el idioma de cada carátula (índice de los ZIP de GameTDB, ~1 min)
python scripts/build_seed.py   # descarga GameTDB + Redump y regenera el catálogo de la API (server/catalogo/catalogo.sql)
python scripts/build_assets.py # regenera src/assets/catalog.json (usa scripts/cache/covers.json)
python scripts/corregir_anios.py # corrige solo los años de catalog.json (sin tocar seriales)
python scripts/codigos_redump.py # src/assets/codigos.json: cajas PAL con su código (wiki de Redump)
```

`scan_covers.mjs` lee solo el índice de los paquetes por idioma (pedidos Range,
~3 MB) y confirma con HEAD, despacio, las ediciones asiáticas que no traen (~1 h,
reanudable). Conviene correrlo cuando se agregan ediciones.

El cache de descargas queda en `scripts/cache/` (borrarlo para forzar datos frescos).
`catalogo.sql` es la carga inicial (asume tablas vacías); actualizar una base ya poblada
con usuarios requiere el upsert por `serial_code`.

## 10. App de Android

Plataforma en `android/` con permiso de cámara (Capacitor 9: Android 8 o superior,
Gradle 9, pantalla de borde a borde). Alcanza con JDK 21 y el SDK de Android
(plataforma 37); Gradle baja solo lo que falte. El JDK que trae Android Studio sirve
(`C:\Program Files\Android\Android Studio\jbr`):

```bash
npm run build && npx cap sync android   # copia la web al proyecto nativo
cd android && ./gradlew assembleDebug   # con JAVA_HOME y ANDROID_HOME
# → android/app/build/outputs/apk/debug/app-debug.apk
```

Ese APK de debug va firmado con la clave de debug de la PC que lo compila: para
instalarlo sobre otro hay que desinstalar el anterior.

**Versiones publicadas** (`.github/workflows/android.yml`): en cada cambio de la app
que llega a `main`, GitHub Actions compila el APK *release*, lo firma con la clave del
proyecto y lo publica como GitHub Release `android-v<versionCode>` (versionCode = número
de corrida + 3). La app instalada consulta el último release al abrir y al volver a ella
(`ApkUpdateService`) y ofrece bajarlo; en Ajustes → Acerca de se ve la versión.

- Clave: `Documents\ps3-collection-firma\ps3-release.jks` (alias `ps3coleccion`); su
  contraseña está en `server/.env.produccion` (`ANDROID_KEYSTORE_PASSWORD`). En GitHub:
  secretos `ANDROID_KEYSTORE_BASE64` y `ANDROID_KEYSTORE_PASSWORD`, variable
  `ANDROID_KEY_ALIAS`. **Guardá una copia de la clave y la contraseña fuera de la PC**:
  sin ellas, las APK nuevas no se instalan encima de las viejas.
- Release firmado a mano: las mismas variables (`ANDROID_KEYSTORE_PATH`,
  `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`) y `./gradlew assembleRelease`.

## 11. Configuración de servicios (una vez)

0. **Administradores**: `ADMIN_EMAILS` en Render, con emails separados por coma (la cuenta tiene
   que estar confirmada).

1. **API**: los pasos para Neon, Render, Brevo y Google están en
   [server/README.md](server/README.md#deploy). La URL pública va en
   `src/environments/environment.prod.ts` (`apiUrl`).
2. **Cloudflare Pages**: conectar el repo. Build `npm run build`, salida `www`.
3. **CORS**: el dominio de la app (y `https://localhost` para Android) en
   `CORS_ORIGINS` de la API; `FRONT_URL` es a donde llevan los links de los emails.
4. **Cuenta demo**: `DEMO_EMAIL` en la API y `node scripts/setup_demo.mjs` con `API_URL`.
5. **Cotización del dólar**: DolarApi (`https://dolarapi.com/v1/dolares`), sin clave.

## 12. Automatización

| Workflow | Cuándo | Qué hace |
|---|---|---|
| `app.yml`, `api.yml` | cada PR y push a `main` | lint, traducciones, tests, build, e2e, Docker; en `main` publica la API |
| `mejora-diaria.yml` | lunes a viernes 8:20 | un agente propone una mejora chica, se prueba y queda en `dev` con un PR a `main` |
| `vigilancia.yml`, `despertar.yml` | varias veces por día | avisa si se cae; mantiene despierta la API |
| `respaldo.yml` | programado | respaldo cifrado de la base |
| `dependabot.yml` | semanal | actualizaciones de dependencias |

**Agentes** (`.claude/agents/`): `qa-pruebas`, `seguridad`, `diseno-accesibilidad` y `codigo-limpio`.
Se usan desde Claude Code en este repo («usá el agente seguridad») y rotan en la mejora diaria.

**Prender la mejora diaria** (consume del plan de Claude de quien pone el token):
1. En una terminal: `claude setup-token`. Guardar el resultado como secreto `CLAUDE_CODE_OAUTH_TOKEN`.
2. Crear la variable de Actions `MEJORA_DIARIA` = `true` (con `false` se apaga).
3. Settings → Actions → General → permitir que Actions cree pull requests.

**De dev a producción:** la mejora pasa por lint, tests, build y API antes de entrar a `dev`; ahí corre
la CI completa y Cloudflare arma `dev.ps3-collection.pages.dev`. Unir el PR «Mejoras de dev para
publicar» es lo único que publica, y lo hace una persona. La propuesta no puede tocar workflows,
migraciones, dependencias, Functions ni el catálogo.

La vista previa de `dev` usa la API **de producción**. Para separarlas hace falta otro servicio en
Render con una rama de Neon, y `API_ORIGEN` apuntando ahí en las vistas previas de Cloudflare.
