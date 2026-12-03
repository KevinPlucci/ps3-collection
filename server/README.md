# API de Mi Colección PS3

Backend propio que reemplaza a Supabase: **NestJS 11 + PostgreSQL 17 + Drizzle ORM**,
con autenticación propia (bcrypt + JWT de acceso + refresh token rotativo).

## Desarrollo

```bash
cd server
npm install
npm run db:local          # Postgres 17 en localhost:5433 (embedded-postgres, sin Docker); queda corriendo
cp .env.example .env      # y completar JWT_SECRET, FRONT_URL=http://localhost:8100, DATABASE_URL de desarrollo
npm run db:seed           # carga el catálogo (supabase/seed.sql) en la base vacía
npm run dev               # API en http://localhost:3000 (aplica las migraciones al arrancar)
npm test                  # tests de punta a punta, con un Postgres propio en el puerto 5434
```

Sin `RESEND_API_KEY` no se mandan emails: el link de confirmar o recuperar sale en el log.

### Cambiar el esquema

1. Editar `src/db/schema.ts`.
2. `npm run db:generate -- --name que_cambia` → nueva migración SQL en `drizzle/` (revisarla).
3. La API la aplica sola al arrancar (o `npm run db:migrate`).

## Estructura

```
src/
  config.ts         variables de entorno, validadas al arrancar
  db/               esquema de Drizzle, conexión y migrador
  auth/             registro, login, sesiones, Google y la cuenta (/auth, /cuenta)
  mail/             emails por Resend
  catalogo/         traducción serial/norm_key ↔ id y precios
  datos/            colección, wishlist, códigos, checklist y progreso de PSN
  psn/              trofeos de PSN y videos de YouTube (eran Edge Functions)
drizzle/            migraciones SQL generadas (con historial)
test/               tests e2e (Jest + Supertest) contra Postgres real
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
| `POST /auth/renovar` | `refreshToken` | sesión nueva (el refresh viejo deja de servir) |
| `POST /auth/logout` | (con sesión) | 204 |
| `POST /auth/recuperar` | `email` | 204 (igual si el email no existe) |
| `POST /auth/recuperar/nueva` | `token` (del link `/entrar?recuperar=…`), `password` | sesión |
| `GET /auth/google/estado` | | `{ habilitado }` |
| `GET /auth/google?vuelta=<origen>` | | redirige a Google; vuelve a `<origen>/entrar#google=<código>` |
| `POST /auth/google/canje` | `token` (el código) | sesión |

Sesión: `{ accessToken, expiresIn, refreshToken, user }`. El JWT de acceso dura 15 minutos;
el refresh token, 60 días, y se rota en cada renovación (si reaparece uno ya rotado, se
cierran todas las sesiones de la cuenta).

### Cuenta

| Ruta | Cuerpo |
|---|---|
| `GET /cuenta` | → `{ id, email, firstName, lastName, psnNpsso, tienePassword, esDemo }` |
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
| `/wishlist` | `{ gameKey, priority, preferredRegion?, maxPrice?, editionSerial? }` | gameKey |
| `/codigos` | `{ ean, serial, coverUrl?, variante? }` | ean |
| `/checklist` | `{ id, gameKey, kind, title, category?, done?, position?, detail?, iconUrl?, hidden? }` | id |
| `/psn/progreso` | `{ gameKey, progress, earned?, total?, psnTitle?, lastTrophyAt? }` | gameKey |

### Otras

| Ruta | |
|---|---|
| `POST /psn/juegos` | juegos de PS3 de la cuenta PSN (mismo contrato que la Edge Function `psn-trophies`) |
| `POST /psn/trofeos` | `{ npCommId, platform }` → trofeos del juego |
| `GET /videos?q=` | `{ videoId }` del primer resultado de YouTube |
| `GET /catalogo/precios` | público: último precio de cada edición |
| `GET /salud` | público: `{ ok: true }` si la base responde |

## Producción (servidor con Docker)

`docker-compose.yml` levanta Postgres, la API, Caddy (HTTPS automático) y un respaldo
diario (`pg_dump`, los últimos 14 en `respaldos/`).

1. Un registro DNS `A` de `API_DOMINIO` a la IP del servidor.
2. En el servidor: copiar `server/`, crear `.env` desde `.env.example`.
3. `docker compose up -d --build`.
4. Login con Google: en Google Cloud, redirect URI `https://<API_DOMINIO>/auth/google/vuelta`.
