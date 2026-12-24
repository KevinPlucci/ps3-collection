# Mi Colección PS3: guía para Claude

App para llevar una colección de juegos físicos de PS3. Responder, comentar el código y
escribir los commits en **español rioplatense**.

- **Front** (`src/`): Angular 22 (standalone, signals, OnPush), Ionic 9, Capacitor 9, Vitest.
- **API** (`server/`): NestJS 12, Drizzle, PostgreSQL, Jest contra un Postgres embebido.
- **Pages Functions** (`functions/`): proxy de la API, carátulas y códigos.
- Detalle: [TECNICO.md](TECNICO.md), [FUNCIONAL.md](FUNCIONAL.md), [docs/QA.md](docs/QA.md), [server/README.md](server/README.md).

## Comprobar un cambio

Node 24. Todo tiene que quedar en verde:

```bash
npx ng lint
npx ng test --watch=false
npx ng build
node scripts/i18n_faltantes.mjs
cd server && npm run typecheck && npm test   # una corrida por vez: usa el puerto 5434
```

## Reglas

- **Producción:** unir a `main` publica la web y la API. No se une ni se sube nada a `main` sin
  que el dueño del repo lo pida.
- **Textos:** el español es la clave; cada texto nuevo lleva su inglés en `src/app/core/i18n.en.ts`.
- **Datos del usuario:** toda ruta de la API saca al usuario del token, nunca del cuerpo. Las de
  administración llevan `@SoloAdmin()` y dejan registro en `admin_log`.
- **Migraciones:** solo hacia adelante, compatibles con los datos viejos (se aplican al arrancar;
  si una falla, la API no levanta). No insertan juegos.
- **Catálogo:** `src/assets/catalog.json` y `server/seed/` no se regeneran enteros: se corrigen filas.
- **Estilos:** variables de tema (`--tinta-rgb`, `--app-card`…), nunca colores fijos para texto o
  fondo; probar el modo claro y 390 px de ancho. Lo común está en `src/theme/_panel.scss`.
- **Nunca** mostrar emails de otros usuarios, ni registrar tokens o contraseñas.
