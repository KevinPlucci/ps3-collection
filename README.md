# Mi Colección PS3

App para gestionar una colección de juegos físicos de PS3 (catálogo mundial de 5 regiones,
2.341 juegos / 5.632 ediciones). Angular + Ionic/Capacitor + Supabase.

> Plan completo: `C:\Users\keku1\Documents\Catalogo PS3\PLAN-MIGRACION.md`
> La página HTML y el Excel anteriores siguen funcionando en esa misma carpeta como respaldo.

## Estado

- [x] **Fase 0** — proyecto Ionic 8 + Angular 20 + Capacitor, esquema SQL con RLS,
      seed del catálogo (2.341 juegos / 5.632 ediciones), supabase-js
- [x] **Fase 1** — catálogo con paridad a la página HTML: búsqueda, filtros
      región/año/estado, orden, modal de ediciones, carátulas con fallback,
      colección en localStorage, respaldar/restaurar/CSV, tema oscuro
- [x] **Fase 2 (código)** — AuthService (email/contraseña + Google), vista Ajustes,
      sincronización con la nube (merge por unión local∪nube al iniciar sesión,
      cada marca se propaga después), importador de respaldo JSON y CSV
- [x] **Fase 3** — dashboard: KPIs, ediciones por año, progreso por región,
      últimos agregados
- [x] **Fase 4** — wishlist con prioridad, región preferida y precio máximo
- [x] **Fase 5 (código)** — precios de mercado: PricesService, precios en el modal,
      valor de la colección en el dashboard, "al alcance" en la wishlist, y la
      Edge Function `refresh-prices` lista para desplegar
- [x] **Fase 6** — escáner de códigos de barras (cámara o a mano; lo escaneado se
      suma a Míos, o «Solo consultar»), vinculación de códigos, respaldo v2,
      plataforma Android. Míos en dos secciones: «Mi colección» (cajas escaneadas o
      marcadas a mano) y «Jugados en tu PS3» (lo que trae la cuenta PSN, con trofeos)
- [x] **Fase 7** — PWA instalable con modo offline (service worker + cache de
      carátulas vistas), sync en la nube de wishlist y códigos de barras, ícono
      propio, filtros del catálogo recordados
- [ ] **Activaciones que requieren cuentas del usuario:** proyecto Supabase (sync),
      GitHub + Cloudflare Pages (deploy), PriceCharting (precios reales, ~US$6/mes).
      La app funciona sin todo esto en modo local.

## Pasos que dependen del usuario

1. **Supabase** — crear cuenta gratis en <https://supabase.com> → "New project".
   Después, en *Settings → API*, copiar **Project URL** y **anon public key** y pegarlas en
   `src/environments/environment.ts` y `environment.prod.ts`.
   Cargar el esquema y el catálogo (una vez): en el dashboard, *SQL Editor* →
   pegar y ejecutar primero `supabase/migrations/20260711120000_schema.sql`,
   después `supabase/seed.sql`.
2. **GitHub** — crear repo y pushear:
   `git remote add origin https://github.com/TU_USUARIO/ps3-collection.git && git push -u origin main`
3. **Cloudflare Pages** — <https://pages.cloudflare.com> → conectar el repo.
   Build command: `npm run build` · Output: `www`
4. **(Opcional) Login con Google** — en Supabase: *Authentication → Providers → Google*
   y seguir el asistente (crea credenciales OAuth en Google Cloud). El login con
   email/contraseña funciona sin este paso.
5. **(Opcional) Precios reales** — contratar la API de PriceCharting
   (<https://www.pricecharting.com/api-documentation>, ~US$6/mes) y luego:
   `supabase secrets set PRICECHARTING_TOKEN=...` ·
   `supabase functions deploy refresh-prices` · programar el cron cada hora en el
   dashboard (Integrations → Cron). La función procesa 250 ediciones por corrida
   (ciclo completo ≈ 19 h). Para probar la UI de precios sin la API:
   abrir la app con `?testPrices=1`.
6. **Personalizar los emails de Auth** (ticket Login #6/#C) — en Supabase:
   *Authentication → Email Templates*. Para **Confirm signup**, reemplazar el
   "Message body" por el contenido de `supabase/email-templates/confirm-signup.html`;
   para **Reset Password**, el de `reset-password.html`. Son plantillas propias
   en español con la marca de la app — Supabase no expone esto por API pública,
   así que este paso es manual (una vez).
7. **Site URL tras el deploy** — en Supabase: *Authentication → URL Configuration* →
   Site URL = `https://ps3-collection.pages.dev` (si no está seteada así, los
   links de los emails de confirmación/recuperación llevan a localhost).

## App de Android

La plataforma ya está generada en `android/` con el permiso de cámara configurado.
Para compilar el APK alcanza con JDK 21 y el SDK de Android (plataforma 36 y
build-tools 35) — no hace falta Android Studio:

```bash
npm run build && npx cap sync android   # copia la web al proyecto nativo
cd android && ./gradlew assembleDebug   # con JAVA_HOME y ANDROID_HOME apuntando a JDK y SDK
# → android/app/build/outputs/apk/debug/app-debug.apk
```

Es un APK firmado con la clave de debug de la PC que lo compila: para instalarlo
sobre otro compilado en otra máquina, primero hay que desinstalar el anterior.

El escáner usa el detector de códigos del navegador si lo trae (Chrome en Android y
Mac) y, si no (Chrome en Windows, Safari, Firefox), ZXing compilado a WebAssembly
(`barcode-detector`), servido por la propia app desde `assets/zxing/` y cargado
recién al prender la cámara.

Un código que la app no conoce se consulta en UPCitemdb por la Pages Function
`/upc/<código>` (cachea 30 días; la versión gratis da 100 consultas por día). El
nombre de tienda se cruza con el catálogo y, si la edición no deja dudas (región
según el prefijo del código, reedición nombrada), se vincula y suma sola; si no,
se ofrecen las posibles. Escanear la caja de un juego que PSN había puesto en Míos
reemplaza esa suposición de región, y la sincronización de PSN nunca saca un juego
escaneado.

Las reediciones que el catálogo no separa —la Platinum europea lleva el mismo
serial que la original, con «/P» en la caja— se detectan por el nombre de tienda
(Platinum, Greatest Hits, Essentials, The Best) y quedan anotadas en el vínculo
(`barcode_links.variante`). Referencia de variantes de caja PAL con su código de
barras: la lista «PAL Packaging Variant List» de la wiki de Redump.

## Desarrollo

```bash
npm install          # dependencias
npx ionic serve      # dev server con recarga en vivo (/cover/* va al proxy de producción)
npx ng build         # build de producción (sale en www/)
npx ng lint
npx ng test --watch=false --browsers=ChromeHeadless   # tests unitarios
```

El test end-to-end del backend usa una cuenta de **prueba** (escribe y borra filas;
nunca la personal) que se pasa por variables de entorno:

```powershell
$env:E2E_EMAIL="prueba@..."; $env:E2E_PASSWORD="..."; node scripts/test_e2e.mjs
```

## Sincronización

Cada dispositivo guarda una copia local (la app responde al instante y funciona sin red).
Al abrir la app **manda la nube**, y encima se aplica lo que ese dispositivo cambió sin
llegar a subir (registro de pendientes en `core/pending-ops.ts`). Antes se unía
local ∪ nube y las bajas hechas en otro dispositivo reaparecían.

## Carátulas

Salen de GameTDB a través de un proxy propio (`functions/cover`, Pages Function con
caché en Cloudflare). El idioma de cada carátula se resuelve de antemano en el campo
`c` de `catalog.json`, así el cliente pide una sola URL por edición (o ninguna si no
tiene arte):

```bash
node scripts/scan_covers.mjs   # lee el índice de los ZIP de carátulas de GameTDB (~1 min)
```

Lee solo el índice de los paquetes oficiales por idioma (pedidos Range, ~3 MB en total)
y confirma con HEAD, despacio, las ediciones asiáticas que esos paquetes no traen
(~1 h; reanudable). Conviene correrlo cuando se agregan ediciones al catálogo.

## Regenerar el catálogo maestro

```bash
python scripts/build_seed.py   # descarga GameTDB + Redump y regenera supabase/seed.sql
python scripts/build_assets.py # regenera src/assets/catalog.json (usa scripts/cache/covers.json)
```

El cache de descargas queda en `scripts/cache/` (borrarlo para forzar datos frescos).
Ojo: `seed.sql` es el seed inicial (asume tablas vacías); actualizar una base ya poblada
con usuarios requiere el upsert por `serial_code`.
