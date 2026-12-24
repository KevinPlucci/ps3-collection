# API de Mi Colección PS3

Backend propio que reemplaza a Supabase: **NestJS 12 + PostgreSQL 18 + Drizzle ORM**,
con autenticación propia (bcrypt + JWT de acceso + refresh token rotativo).

## Desarrollo

```bash
cd server
npm install
npm run db:local          # Postgres 17 en localhost:5433 (embedded-postgres, sin Docker); queda corriendo
cp .env.example .env      # y completar JWT_SECRET, FRONT_URL=http://localhost:8100, DATABASE_URL de desarrollo
npm run db:seed           # carga el catálogo (catalogo/catalogo.sql) en la base vacía
npm run dev               # API en http://localhost:3000 (aplica las migraciones al arrancar)
npm test                  # tests de punta a punta, con un Postgres propio en el puerto 5434
```

Con `MAIL_PROVEEDOR=ninguno` no se mandan emails: el link de confirmar o recuperar sale en el log.

### Cambiar el esquema

1. Editar `src/db/schema.ts`.
2. `npm run db:generate -- --name que_cambia` → nueva migración SQL en `drizzle/` (revisarla).
3. La API la aplica sola al arrancar (o `npm run db:migrate`).

## Estructura

```
src/
  config.ts         variables de entorno, validadas al arrancar
  common/           errores { code, message } y el fetch inyectable
  db/               esquema de Drizzle, conexión y migrador
  auth/             AuthService (entrar), SesionesService, LinksService (un solo uso),
                    CuentaService (Ajustes), GoogleService, UsuariosRepo, JwtGuard
  mail/             MailService (qué dicen) + EnvioMail (Brevo, Resend o buzón en memoria)
  catalogo/         serial/norm_key ↔ id
  datos/            un servicio por recurso: colección, wishlist, códigos, checklist, progreso PSN
  psn/              trofeos de PSN y videos de YouTube (eran Edge Functions)
catalogo/           catalogo.sql: el catálogo (lo genera scripts/build_seed.py)
drizzle/            migraciones SQL generadas (con historial)
scripts/            base local, migrar, seed y la migración única desde Supabase
test/               tests e2e (Jest + Supertest) contra Postgres real; servicios externos falsos
```

## API

Todas las rutas piden `Authorization: Bearer <accessToken>` salvo las marcadas como públicas.
Los errores vuelven como `{ code, message }`, con `message` en español listo para mostrar.

### Autenticación (públicas, 10 pedidos por minuto y por IP)

| Ruta | Cuerpo | Respuesta |
|---|---|---|
| `POST /auth/registro` | `email, password, firstName, lastName?, psnNpsso?` | `{ session, confirmar }`: si `confirmar`, se mandó el mail |
| `POST /auth/confirmar` | `token` (del link `/entrar?confirmar=…`) | sesión |
| `POST /auth/reenviar-confirmacion` | `email` | 204 |
| `POST /auth/login` | `email, password` | sesión |
| `POST /auth/renovar` | `refreshToken` (la web: vacío, va en la cookie) | sesión nueva (el refresh viejo deja de servir) |
| `POST /auth/logout` | (con sesión) | 204; el JWT de acceso deja de servir en el momento |
| `POST /auth/recuperar` | `email` | 204 (igual si el email no existe) |
| `POST /auth/recuperar/nueva` | `token` (del link `/entrar?recuperar=…`), `password` | sesión |
| `GET /auth/google/estado` | | `{ habilitado }` (límite propio: 120 por minuto) |
| `GET /auth/google?vuelta=<origen>&reto=<pkce>` | | redirige a Google; vuelve a `<origen>/entrar#google=<código>`. La app de Android tiene que mandar `reto` (PKCE S256) |
| `POST /auth/google/canje` | `token` (el código), `verificador?` (PKCE, obligatorio si hubo `reto`) | sesión |

Sesión: `{ accessToken, expiresIn, refreshToken, user }`. El JWT de acceso dura 15 minutos;
el refresh token, 60 días, y se rota en cada renovación (si reaparece uno ya rotado, se
cierran todas las sesiones de la cuenta). A los pedidos que llegan por el proxy de la web
(header `X-Proxy-Secreto` = `PROXY_SECRETO`) el refresh token no va en el cuerpo: va en la
cookie `ps3_rt` (httpOnly, Secure, SameSite=Strict, Path=/api/auth). Ver TECNICO.md §4.

### Cuenta

| Ruta | Cuerpo |
|---|---|
| `GET /cuenta` | → `{ id, email, firstName, lastName, psnVinculado, tienePassword, esDemo }` (el token de PSN no se devuelve nunca) |
| (en `GET /cuenta`) | también `esAdmin` |
| `PATCH /cuenta` | `firstName?, lastName?, psnNpsso?` (`''` lo borra) |
| `POST /cuenta/password` | `actual, nueva` (cierra las otras sesiones) |
| `POST /cuenta/borrar` | `password` (borra la cuenta y todos sus datos) |

La cuenta de `DEMO_EMAIL` no se puede modificar ni borrar.

### Datos (sincronización)

Cada recurso tiene `GET` (todo lo del usuario) y `PATCH { upsert: [...], remove: [...] }`,
aplicado en una transacción. Las ediciones se identifican por **serial** y los juegos por
**norm_key**, como en `catalog.json`; lo que no está en el catálogo vuelve en `ignorados`.

| Recurso | Item de `upsert` | Clave de `remove` |
|---|---|---|
| `/coleccion` | serial | serial |
| `/coleccion/precios` | `{ serial, precio }` (dólares, lo que pagó; solo ediciones que ya tiene: si no, vuelve en `ignorados`) | serial (saca el precio, no la edición) |
| `/coleccion/detalles` | `{ serial, condicion, compradaEl, notas }` (misma regla que los precios) | serial |
| `/horas` | `{ gameKey, minutos }` | gameKey |
| `/wishlist` | `{ gameKey, priority, preferredRegion?, maxPrice?, editionSerial? }` | gameKey |
| `/codigos` | `{ ean, serial, coverUrl?, variante? }` | ean |
| `/checklist` | `{ id, gameKey, kind, title, category?, done?, position?, detail?, iconUrl?, hidden? }` | id |
| `/psn/progreso` | `{ gameKey, progress, earned?, total?, psnTitle?, lastTrophyAt? }` | gameKey |

### Compartir y comunidad

| Ruta | Qué hace |
|---|---|
| `GET /compartir`, `POST /compartir` `{ activo, renovar }` | el link público de la cuenta: `{ token }` o null |
| `GET /publico/coleccion/:token` | **pública**: nombre, seriales y estado. Nunca precios, fechas, notas ni email |
| `GET /codigos/comunidad/:ean` | `{ serial, variante, personas, confiable }`. Confiable = lo verificó un admin, o coinciden 2 cuentas o más y son al menos el doble de las que dicen otra cosa (la demo y las suspendidas no cuentan) |
| `GET /catalogo/cambios` | **pública**: correcciones del ABM sobre el catálogo que trae la app |

### Foro (la cuenta demo solo lee; 10 escrituras por minuto)

| Ruta | Qué hace |
|---|---|
| `GET /foro?juego=&pagina=` | promedio, tu reseña y las reseñas con sus respuestas |
| `GET /foro/recientes?pagina=` | las últimas reseñas de todos los juegos |
| `POST /foro/resenas` | `{ juego, puntaje: 1–10, texto }`: una por juego y cuenta |
| `POST /foro/resenas/:id/respuestas` | `{ texto }` |
| `PATCH /foro/publicaciones/:id`, `POST …/borrar` | solo quien la escribió |
| `POST /foro/publicaciones/:id/reportar` | `{ motivo }` |

### Administración (`@SoloAdmin()`: se verifica en la base en cada pedido)

Es admin quien tiene el rol en la base o su email confirmado en `ADMIN_EMAILS`. Todo cambio queda en
`admin_log`, en la misma transacción.

| Ruta | Qué hace |
|---|---|
| `GET /admin/resumen`, `/registro`, `/usuarios`, `/publicaciones`, `/juegos` | listas del panel |
| `PATCH /admin/usuarios/:id` | `{ rol?, suspendido? }`: suspender cierra sus sesiones y oculta lo que escribió |
| `PATCH /admin/publicaciones/:id` | `{ oculta }`: además da por revisadas las denuncias |
| `POST /admin/juegos`, `PATCH /admin/juegos/:id` | alta y título |
| `POST /admin/juegos/:id/ediciones`, `PATCH /admin/ediciones/:id` | alta y corrección de ediciones |
| `PATCH /admin/ediciones/:id/baja` | `{ baja }`: baja lógica; 409 si alguien usa la edición |

### Otras

| Ruta | |
|---|---|
| `POST /psn/juegos` | juegos de PS3 de la cuenta PSN (mismo contrato que la Edge Function `psn-trophies`) |
| `POST /psn/trofeos` | `{ npCommId, platform }` → trofeos del juego |
| `GET /videos?q=` | `{ videoId }` del primer resultado de YouTube |
| `GET /salud` | público: `{ ok: true }` si la base responde |
| `GET /ping` | público: responde sin tocar la base (healthcheck de Render) |

## Deploy

Todo en planes gratuitos, sin servidor propio:

| Pieza | Servicio | Plan gratis |
|---|---|---|
| API | Render (Docker, `render.yaml`) | 750 h/mes; duerme tras 15 min sin pedidos y tarda ~50 s en despertar |
| Base | Neon (Postgres 18) | 0,5 GB, se suspende sola sin uso |
| Emails | Brevo | 300 por día, sin dominio propio (remitente verificado: un Gmail alcanza) |
| CI | GitHub Actions | `api.yml` en cada push; respaldo nocturno y `despertar.yml` |

Una sola vez:

1. **Neon**: crear el proyecto (región `us-east-1`, cerca de Render Virginia) y copiar la
   connection string *pooled* con `?sslmode=require`.
2. **Catálogo en Neon**: `DATABASE_URL=<la de Neon> npm run db:migrate && DATABASE_URL=<…> npm run db:seed`.
3. **Brevo**: crear la cuenta, verificar el remitente (*Senders*) y crear una API key
   restringida con *Emails transaccionales: Todos*. En *Seguridad → IP autorizadas*,
   desactivar el bloqueo para claves API (Render gratis no tiene IP fija).
4. **Render**: *New → Blueprint* con este repo (toma `render.yaml`). Completar `DATABASE_URL`,
   `DEMO_EMAIL`, `MAIL_API_KEY`, `MAIL_FROM` (`Mi Colección PS3 <tu-gmail@gmail.com>`) y, si
   se usa, `GOOGLE_CLIENT_ID/SECRET`. El deploy automático de Render queda apagado: lo
   pide el job `deploy` de `api.yml` cuando la CI pasa en `main`. Crear una API key de
   Render (*Account Settings → API Keys*) con *Services: Read & write* y *Run deployments*.
5. **Google** (opcional): en Google Cloud, cliente OAuth web con redirect URI
   `https://ps3-collection-api.onrender.com/auth/google/vuelta`. En *Información de la
   marca*: página principal, política (`https://ps3-collection.pages.dev/privacidad`) y
   dominios autorizados `ps3-collection.pages.dev` y `ps3-collection-api.onrender.com`;
   después *Público → Publicar app*.
6. **GitHub** (*Settings → Secrets and variables → Actions*):
   | Nombre | Tipo | Para |
   |---|---|---|
   | `RENDER_API_KEY` | secreto | el job `deploy` de `api.yml` |
   | `RENDER_SERVICE_ID` | variable | ídem (`srv-…`) |
   | `API_URL` | variable | `despertar.yml` (la API despierta en horario de uso) |
   | `DATABASE_URL` | secreto | respaldo nocturno |
   | `RESPALDO_CLAVE` | secreto | cifrado del respaldo |
   | `BREVO_API_KEY` | secreto | chequeo semanal de la clave de Brevo |
7. **Front**: `apiUrl` en `src/environments/environment.prod.ts` y redeploy de Cloudflare Pages.

Verificación: `API_URL=https://ps3-collection-api.onrender.com node scripts/test_e2e.mjs`
(desde la raíz, con una cuenta de prueba) recorre login, datos, sesión y logout.

## Respaldos

El plan gratis de Neon solo deja volver unas horas atrás. Por eso
`.github/workflows/respaldo.yml` hace un `pg_dump` cada noche, lo cifra con AES-256 y lo
guarda 30 días como artifact de GitHub (el repo es público: sin cifrar, cualquiera
podría bajar los datos de los usuarios).

Secretos del repo: `DATABASE_URL` (la de Neon) y `RESPALDO_CLAVE` (una frase larga;
guardala también fuera de GitHub: sin ella el respaldo no sirve).

Restaurar (en una base vacía):

```bash
gpg --decrypt ps3-AAAA-MM-DD.dump.gpg > base.dump
pg_restore --no-owner --no-privileges -d "<DATABASE_URL destino>" base.dump
```

## Observabilidad

- `GET /salud` (con base) y `GET /ping` (sin base) para monitores de uptime.
- Logs de Render (stdout de Nest). Errores 5xx salen con su stack en el log.
- Sugerido: un monitor gratis de UptimeRobot o Better Stack sobre `/salud` cada 5 min
  (además mantiene la API despierta en horario de uso).

## Producción (servidor con Docker)

`docker-compose.yml` levanta Postgres, la API, Caddy (HTTPS automático) y un respaldo
diario (`pg_dump`, los últimos 14 en `respaldos/`).

1. Un registro DNS `A` de `API_DOMINIO` a la IP del servidor.
2. En el servidor: copiar `server/`, crear `.env` desde `.env.example`.
3. `docker compose up -d --build`.
4. Login con Google: en Google Cloud, redirect URI `https://<API_DOMINIO>/auth/google/vuelta`.
