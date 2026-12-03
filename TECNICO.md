# Mi Colección PS3 — Técnico

Cómo está hecha, cómo se corre y cómo se publica. Qué hace cada pantalla está en
[FUNCIONAL.md](FUNCIONAL.md).

## 1. Stack

| Parte | Tecnología |
|---|---|
| Front | Angular 20 (standalone, signals) + Ionic 8 |
| Android | Capacitor 8 (`android/`, versión 2.0) |
| Base y cuentas | Supabase (Postgres con RLS, Auth, Edge Functions en Deno) |
| Hosting | Cloudflare Pages (`www/`) + Pages Functions (`functions/`) |
| Lector de códigos | `BarcodeDetector` nativo o ZXing en WebAssembly (`barcode-detector`) |

Producción: <https://ps3-collection.pages.dev> (rama `main`).
Preview: <https://ps3-xmb.ps3-collection.pages.dev> (rama `ps3-xmb`).

## 2. Desarrollo

```bash
npm install          # dependencias
npx ionic serve      # dev server con recarga en vivo (/cover/* va al proxy de producción)
npx ng build         # build de producción (sale en www/)
npx ng lint
npx ng test --watch=false --browsers=ChromeHeadless   # tests unitarios (Karma)
cd supabase/functions && npx deno@2.9.6 task test     # tests de las Edge Functions
```

El test end-to-end del backend usa una cuenta de **prueba** (escribe y borra filas;
nunca la personal), por variables de entorno:

```powershell
$env:E2E_EMAIL="prueba@..."; $env:E2E_PASSWORD="..."; node scripts/test_e2e.mjs
```

## 3. Estructura

```
src/app/
  core/       servicios y lógica sin interfaz (un archivo por tema, con su .spec)
  features/   pantallas: auth, catalog, mine, dashboard, wishlist, scanner, settings
  shared/     componentes: carátula, ficha del juego (3 tarjetas), ediciones, piezas PS3
  testing/    backend falso de Supabase para los tests
functions/    Pages Functions: cover/ (carátulas) y upc/ (base de códigos)
supabase/     migraciones, seed, Edge Functions y plantillas de email
scripts/      generación del catálogo, carátulas, íconos y pruebas
```

Servicios principales de `core/`:

| Archivo | Qué hace |
|---|---|
| `catalog.service.ts` | Carga `assets/catalog.json` y arma búsqueda, años y regiones |
| `collection.service.ts` | Colección (serials) local + sync con `collection_items` |
| `barcode.service.ts` | Vínculos código → serial, foto y reedición; sync con `barcode_links` |
| `psn.service.ts` | Importa juegos y trofeos de PSN; espeja la cuenta vinculada |
| `psn-match.ts` | Único lugar con el cruce de títulos PSN ↔ catálogo |
| `codigos.ts` | Nombre de tienda → juego, región por prefijo GS1, reedición |
| `pending-ops.ts` | Registro de cambios sin subir (reconciliación al abrir) |
| `validacion.ts` | Reglas de validación de todos los campos |
| `i18n.ts`, `i18n.en.ts` | Idioma: `t()` y el pipe `t`; la clave es el texto en español |
| `theme.service.ts` | Tema: color del fondo, onda y modo claro/oscuro (`data-modo` en `<html>`) |
| `moneda.service.ts` | Moneda para mostrar (USD/ARS); los precios se guardan en USD |
| `sin-trofeos.service.ts` | Juegos de PS3 sin soporte de trofeos (`assets/sin-trofeos.json`, guía de PSU 2021, con alias de nombres del catálogo) |
| `wishlist.service.ts`, `checklist.service.ts`, `prices.service.ts` | Wishlist, checklist/trofeos, precios |

## 4. Sincronización

Cada dispositivo guarda una copia local (la app responde al instante y funciona sin
red). Al abrir la app **manda la nube**, y encima se aplica lo que ese dispositivo
cambió sin llegar a subir (`core/pending-ops.ts`). Antes se unía local ∪ nube y las
bajas hechas en otro dispositivo reaparecían. Después, cada cambio se sube en orden.

`sync-utils.ts` (`watchAccount`) reacciona solo al cambio de usuario, no a cada
renovación de sesión, y limpia los datos locales cuando entra otra cuenta.

## 5. Base de datos

Migraciones en `supabase/migrations/`, en orden. **No hay tabla de historial de
migraciones**: se aplican por SQL (SQL Editor o `npx supabase db query --linked -f <archivo>`).

| Tabla | Contenido |
|---|---|
| `games`, `editions` | Catálogo maestro (seed) |
| `collection_items` | Ediciones de cada usuario |
| `wishlist_items` | Wishlist |
| `barcode_links` | Código → edición, foto (`cover_url`) y reedición (`variante`) |
| `checklist_items` | Checklist y trofeos por juego |
| `psn_progress` | % de trofeos por juego de la cuenta PSN |

Todas con RLS por `user_id`. `20261026120000_validaciones.sql` agrega los límites de
validación (`NOT VALID`: rigen para filas nuevas).

`20261128150000_borrar_cuenta.sql` crea `borrar_mi_cuenta()` («Borrar mi cuenta» en
Ajustes): solo `authenticated` puede ejecutarla y la cuenta demo no se borra. Aplicada en
producción el 2026-12-03.

Edge Functions (`supabase/functions/`):

| Función | Estado | Qué hace |
|---|---|---|
| `psn-trophies` | v7 desplegada | Lista de juegos y trofeos de la cuenta PSN (valida el NPSSO) |
| `yt-search` | v3 desplegada | Videos del juego |
| `refresh-prices` | sin desplegar | Precios de PriceCharting (250 ediciones por corrida) |

Deploy: `npx supabase functions deploy <nombre> --project-ref obnvzyvtxmpyvflpyxic --use-api`.

## 6. Pages Functions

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
python scripts/build_seed.py   # descarga GameTDB + Redump y regenera supabase/seed.sql
python scripts/build_assets.py # regenera src/assets/catalog.json (usa scripts/cache/covers.json)
python scripts/corregir_anios.py # corrige solo los años de catalog.json (sin tocar seriales)
python scripts/codigos_redump.py # src/assets/codigos.json: cajas PAL con su código (wiki de Redump)
```

`scan_covers.mjs` lee solo el índice de los paquetes por idioma (pedidos Range,
~3 MB) y confirma con HEAD, despacio, las ediciones asiáticas que no traen (~1 h,
reanudable). Conviene correrlo cuando se agregan ediciones.

El cache de descargas queda en `scripts/cache/` (borrarlo para forzar datos frescos).
`seed.sql` es el seed inicial (asume tablas vacías); actualizar una base ya poblada
con usuarios requiere el upsert por `serial_code`.

## 10. App de Android

Plataforma en `android/` con permiso de cámara. Alcanza con JDK 21 y el SDK de
Android (plataforma 36, build-tools 35); no hace falta Android Studio:

```bash
npm run build && npx cap sync android   # copia la web al proyecto nativo
cd android && ./gradlew assembleDebug   # con JAVA_HOME y ANDROID_HOME
# → android/app/build/outputs/apk/debug/app-debug.apk
```

Es un APK firmado con la clave de debug de la PC que lo compila: para instalarlo
sobre otro compilado en otra máquina, primero hay que desinstalar el anterior.

## 11. Configuración de servicios (una vez)

1. **Supabase**: *Settings → API* → Project URL y anon key en
   `src/environments/environment*.ts`. Esquema y catálogo: ejecutar
   `supabase/migrations/20260711120000_schema.sql` y después `supabase/seed.sql`.
2. **Cloudflare Pages**: conectar el repo. Build `npm run build`, salida `www`.
3. **Login con Google** (opcional): *Authentication → Providers → Google*.
4. **Emails de Auth**: *Authentication → Email Templates*, con
   `supabase/email-templates/confirm-signup.html` y `reset-password.html` (manual:
   Supabase no lo expone por API).
5. **Site URL**: *Authentication → URL Configuration* → `https://ps3-collection.pages.dev`
   (si no, los links de los emails llevan a localhost).
6. **Precios reales** (opcional): suscripción a la API de PriceCharting y
   `supabase secrets set PRICECHARTING_TOKEN=...`, `supabase functions deploy refresh-prices`
   y un cron cada hora. Para ver la interfaz de precios sin la API: `?testPrices=1`.
