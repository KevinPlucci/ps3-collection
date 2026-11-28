# Mi Colección PS3

App para llevar una colección de juegos **físicos** de PS3: catálogo mundial de 5
regiones (2.142 juegos, 5.632 ediciones), escáner de códigos de barras, wishlist,
dashboard y trofeos de tu cuenta PSN. Con estética del menú de la PS3 (XMB).

| | |
|---|---|
| **Producción** | <https://ps3-collection.pages.dev> (rama `main`) |
| **Preview** | <https://ps3-xmb.ps3-collection.pages.dev> (rama `ps3-xmb`) |
| **Android** | APK de debug, versión 2.1 (ver [TECNICO.md](TECNICO.md#10-app-de-android)) |
| **Stack** | Angular 20 + Ionic 8 + Capacitor 8 · Supabase · Cloudflare Pages |

## Documentación

| Documento | Contenido |
|---|---|
| [FUNCIONAL.md](FUNCIONAL.md) | Qué hace la app: pantallas, escáner, cuenta PSN, reglas y criterios, historial |
| [TECNICO.md](TECNICO.md) | Cómo está hecha: desarrollo, estructura, sincronización, base de datos, funciones, Android y configuración |

## Qué tiene

- **Catálogo** con búsqueda tolerante, filtros y las ediciones de cada juego.
- **Míos** en dos pestañas: *Mi colección* (tus cajas) y *Jugados en tu PS3* (tu cuenta PSN).
- **Escáner**: reconoce el juego por el código de barras y lo suma a tu colección,
  incluida la reedición de la caja (Platinum, Essentials…).
- **Trofeos** sincronizados con PSN, **wishlist**, **dashboard** y respaldos.
- Funciona **sin conexión** y se sincroniza entre dispositivos.
- En **español o inglés**, en **modo oscuro o claro**, con precios en **dólares o pesos**.

## Empezar

```bash
npm install
npx ionic serve                                        # desarrollo
npx ng test --watch=false --browsers=ChromeHeadless    # tests
npx ng build                                           # build (www/)
```

## Pendiente

- Aplicar la migración `20261128150000_borrar_cuenta.sql` («Borrar mi cuenta»).
- Precios reales: requiere la suscripción a la API de PriceCharting.
