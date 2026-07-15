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
- [x] **Fase 6** — escáner de códigos de barras (cámara vía BarcodeDetector, también
      en el navegador), vinculación de códigos, respaldo v2, plataforma Android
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
Para compilar el APK hace falta [Android Studio](https://developer.android.com/studio):

```bash
npm run build && npx cap sync android   # copia la web al proyecto nativo
npx cap open android                    # abre Android Studio → Build → Build APK
```

El escáner usa la API `BarcodeDetector` del WebView (Chrome), sin plugins nativos —
el mismo código funciona en el navegador de escritorio con webcam.

## Desarrollo

```bash
npm install          # dependencias
npx ionic serve      # dev server con recarga en vivo
npx ng build         # build de producción (sale en www/)
```

## Regenerar el catálogo maestro

```bash
python scripts/build_seed.py   # descarga GameTDB + Redump y regenera supabase/seed.sql
```

El cache de descargas queda en `scripts/cache/` (borrarlo para forzar datos frescos).
Ojo: `seed.sql` es el seed inicial (asume tablas vacías); actualizar una base ya poblada
con usuarios requiere el upsert por `serial_code` (previsto para una fase posterior).

## Fases siguientes

1. Catálogo con paridad a la página HTML actual (virtual scroll, filtros, modal ediciones)
2. Cuentas + sincronización + importador del respaldo JSON/CSV
3. Dashboard de estadísticas
4. Wishlist
5. Precios (PriceCharting, ~US$6/mes)
6. Escáner de código de barras + build Android
