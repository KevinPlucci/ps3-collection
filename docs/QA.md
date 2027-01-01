# Plan de pruebas (QA y UAT)

Qué se prueba, en qué nivel, cómo y quién. Lo automatizado corre en GitHub Actions en
cada push; lo manual se repasa antes de cada versión que va a producción.

## 1. Niveles y dónde vive cada prueba

| Nivel | Qué asegura | Cómo | Dónde | Cantidad |
|---|---|---|---|---|
| **Técnico: unitario (front)** | Lógica sin interfaz: sync, reconciliación, cruce PSN, validaciones, i18n, cliente HTTP | Vitest, API falsa en memoria | `src/**/*.spec.ts` | 226 |
| **Técnico: integración (API)** | Cada endpoint contra un Postgres real: auth, sesiones, datos, PSN/YouTube/Google/Brevo con fakes | Jest + supertest + Postgres embebido | `server/test/*.e2e-spec.ts` | 85 |
| **Técnico: contenedor** | La imagen Docker arranca, migra y responde contra Postgres 18 | GitHub Actions (`api.yml`, job `docker`) | CI | 1 |
| **Funcional: punta a punta** | Flujos completos en Chrome con la app y la API reales | Playwright | `e2e/*.spec.ts` | 10 |
| **Funcional: humo en producción** | La API publicada responde como espera la app | `node scripts/test_e2e.mjs` | manual o tras cada deploy | 24 chequeos |
| **Diseño** | Que cada pantalla se vea como el XMB, en los dos modos y anchos | Capturas automáticas + revisión manual (§4) | `e2e/capturas.spec.ts` → `docs/capturas/` | 7 pantallas |
| **Traducciones** | Que ningún texto nuevo quede sin inglés | `scripts/i18n_faltantes.mjs` | CI | todos los textos |
| **Negocio (UAT)** | Que el coleccionista pueda hacer lo que vino a hacer | Casos de aceptación (§3), los críticos automatizados | §3 | 16 |

Comandos:

```bash
npx ng lint && npx ng test --watch=false   # front
cd server && npm run typecheck && npm test                           # API
# punta a punta: API (LIMITES=false, MAIL_PROVEEDOR=ninguno) en :3000 y la app en :8100
# (la API necesita ADMIN_EMAILS=admin.e2e@prueba.local para CU-16)
LOG_API=<log de la API> npx playwright test
CAPTURAS=1 npx playwright test capturas                              # regenerar capturas
API_URL=https://ps3-collection-api.onrender.com E2E_EMAIL=… E2E_PASSWORD=… node scripts/test_e2e.mjs
```

`LIMITES=false` apaga el límite de 10 pedidos por minuto de `/auth` (la suite crea varias
cuentas seguidas); con `MAIL_PROVEEDOR=ninguno` los links de los emails salen en el log y
Playwright los lee de ahí (`LOG_API`, por defecto `../api-local.log`).

## 2. Qué cubre lo automatizado (técnico y funcional)

- **Sesión**: token en cada pedido; renovación antes de vencer y ante un 401; una sola
  renovación aunque haya pedidos en paralelo; adopción de la sesión que renovó otra
  pestaña; sesión borrada si la renovación da 401; refresh token rotado e inutilizable
  después (API); reuso de un token rotado cierra todas las sesiones (API).
- **Errores**: mensajes en español para los de la API, la validación, el límite (429),
  el servidor (5xx) y la falta de red.
- **Sincronización**: manda la nube + lo pendiente del dispositivo; lo borrado en otro
  dispositivo no resucita; lo hecho sin red se sube después; orden de subida;
  tandas de 1.000; claves desconocidas ignoradas sin romper (API).
- **Reglas de datos** (API): edición de la wishlist del mismo juego, reediciones
  conocidas, trofeos ganados ≤ total, seriales y códigos con formato, límites de filas.
- **PSN**: cruce de títulos, cambio de cuenta PSN (se va solo lo que puso la otra
  cuenta), trofeos que PSN manda en los dos sentidos, errores de PSN legibles.
- **Cuenta**: registro con y sin confirmación, login, recuperación, cambio de
  contraseña (cierra las otras sesiones), borrado en cascada, cuenta demo protegida.

## 3. Casos de aceptación (UAT)

Formato: *dado / cuando / entonces*. **Auto** = cubierto por Playwright o la suite de la API.

| # | Caso | Resultado esperado | Auto |
|---|---|---|---|
| CU-01 | Me registro con nombre, email y contraseña válidos | «¡Cuenta creada!»; sin confirmar no entro y puedo reenviar el email; el link del email me deja adentro | ✅ |
| CU-02 | Entro con una contraseña equivocada | «Email o contraseña incorrectos.» y sigo en la portada | ✅ |
| CU-03 | Marqué juegos en otro dispositivo y entro en este | Ajustes dice «Colección sincronizada (N ediciones)» y Míos los muestra; un cambio de nombre llega a la cuenta | ✅ |
| CU-04 | Dejo la app abierta más de 15 minutos | Sigue funcionando sin volver a pedir contraseña; «Cerrar sesión» me lleva a la portada | ✅ |
| CU-05 | Olvidé la contraseña | El link del email me deja definir otra y entro | ✅ |
| CU-06 | Marco «Lo tengo» en el Catálogo sin conexión y después vuelvo a tener red | Al volver a abrir la app, la marca está en la nube (se ve en otro dispositivo) | unit |
| CU-07 | Escaneo la caja de un juego en una tienda | Me dice si ya lo tengo; si no, lo agrego con su región y reedición | manual |
| CU-08 | Agrego un juego a la wishlist con precio máximo | Aparece ordenado por prioridad y suma al presupuesto | manual |
| CU-09 | Vinculo mi token de PSN en Ajustes | Se importan mis juegos con su % y los trofeos de cada uno | unit |
| CU-10 | Pruebo con la cuenta demo | Entro sin registrarme; no puedo cambiar su nombre, contraseña ni borrarla | API |
| CU-11 | Borro mi cuenta escribiendo BORRAR y mi contraseña | La cuenta y sus datos desaparecen; quedan tema, idioma y moneda | API |
| CU-12 | Exporto un respaldo y lo importo en otra cuenta | Se suman colección, wishlist, códigos, datos de las copias y horas | unit + manual (el archivo) |
| CU-13 | Escribo una reseña de un juego | Queda publicada y otra cuenta la lee, sin ver mi email | ✅ |
| CU-14 | Comparto mi colección | Se ve sin cuenta; al dejar de compartir, el link deja de andar | ✅ |
| CU-15 | Entro al panel de administración con una cuenta común | No llego a la pantalla y la API responde 403 | ✅ |
| CU-16 | Como administrador, oculto una reseña denunciada y agrego un juego | La reseña deja de verse; el juego aparece en el catálogo | ✅ |

## 4. Pruebas manuales antes de cada versión

**Funcional** (≈15 min, en el sitio publicado y en el APK):

- [ ] CU-07, CU-08 y CU-12 de la tabla anterior.
- [ ] Entrar con Google (si está habilitado) y volver a la app con sesión.
- [ ] Dos pestañas abiertas durante 20 minutos: las dos siguen con sesión.
- [ ] Primer pedido con la API dormida (Render gratis): espera ~50 s y anda, sin error.
- [ ] Modo avión en el celular: la app abre, marca y desmarca; al volver la red, sincroniza.

**Diseño** (con las capturas de `docs/capturas/` como referencia):

- [ ] Cada pantalla en modo oscuro y claro, en 1280 px, 768 px y 390 px de ancho.
- [ ] Inglés: nada en español en las pantallas principales.
- [ ] Mensajes de error visibles, en rojo, junto al campo o arriba del botón.
- [ ] Carátulas: sin huecos en las ediciones que tienen arte.

**Exploratorias** (30 min con un objetivo distinto cada vez): datos raros en respaldos,
códigos de barras de otras consolas, cortar la red a mitad de una importación de PSN.

## 5. Criterios de salida

Una versión va a producción si: la CI está en verde (lint, unitarios, API, Docker), los
casos de Playwright pasan contra la API local, la prueba de humo pasa contra la API
publicada y la lista manual de §4 no tiene fallas bloqueantes. Los defectos se cargan
como issues de GitHub con pasos, resultado esperado y obtenido, y captura.
