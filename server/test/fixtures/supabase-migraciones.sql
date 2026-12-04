-- Esquema de Supabase tal como está en producción, para probar la migración de datos
-- (scripts/migrar-desde-supabase.ts). Es la concatenación de supabase/migrations/ con
-- un schema auth mínimo delante. Se borra junto con el script después de migrar.

-- ===== 20260711120000_schema.sql
-- Esquema inicial: catálogo maestro + datos por usuario con RLS.
-- Catálogo (games/editions/edition_prices): lectura pública, escritura solo service_role.
-- Datos de usuario (profiles/collection_items/wishlist_items): cada usuario ve solo lo suyo.

create type region_t as enum ('NTSC-U','PAL','NTSC-J','NTSC-A','NTSC-K');
create type condition_t as enum ('sellado','completo','sin_manual','solo_disco');

-- ---------- Catálogo maestro ----------
create table games (
  id       bigint generated always as identity primary key,
  title    text not null,
  norm_key text not null unique
);

create table editions (
  id           bigint generated always as identity primary key,
  game_id      bigint not null references games(id) on delete cascade,
  serial_code  text not null unique,
  full_title   text,
  region       region_t not null,
  release_year smallint check (release_year between 2006 and 2030),
  cover_url    text,
  barcode_ean  text
);
create index editions_game_id_idx on editions (game_id);
create index editions_barcode_idx on editions (barcode_ean) where barcode_ean is not null;

create table edition_prices (
  edition_id  bigint not null references editions(id) on delete cascade,
  source      text not null default 'pricecharting',
  loose_price numeric(10,2),
  cib_price   numeric(10,2),
  new_price   numeric(10,2),
  currency    char(3) not null default 'USD',
  fetched_at  timestamptz not null default now(),
  primary key (edition_id, fetched_at)
);

-- ---------- Datos por usuario ----------
create table profiles (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  username   text unique check (char_length(username) between 3 and 30),
  created_at timestamptz not null default now()
);

create table collection_items (
  user_id     uuid not null references auth.users(id) on delete cascade,
  edition_id  bigint not null references editions(id),
  condition   condition_t not null default 'completo',
  price_paid  numeric(10,2),
  acquired_on date,
  notes       text,
  created_at  timestamptz not null default now(),
  primary key (user_id, edition_id)
);
create index collection_items_edition_idx on collection_items (edition_id);

create table wishlist_items (
  user_id          uuid not null references auth.users(id) on delete cascade,
  game_id          bigint not null references games(id),
  preferred_region region_t,
  max_price        numeric(10,2),
  priority         smallint not null default 3 check (priority between 1 and 5),
  created_at       timestamptz not null default now(),
  primary key (user_id, game_id)
);

-- ---------- Row Level Security ----------
alter table games            enable row level security;
alter table editions         enable row level security;
alter table edition_prices   enable row level security;
alter table profiles         enable row level security;
alter table collection_items enable row level security;
alter table wishlist_items   enable row level security;

-- Catálogo: cualquiera puede leer (incluso sin sesión); nadie escribe vía API anon.
create policy "catalogo lectura publica" on games          for select using (true);
create policy "catalogo lectura publica" on editions       for select using (true);
create policy "catalogo lectura publica" on edition_prices for select using (true);

-- Perfiles: el dueño lee y escribe el suyo.
create policy "perfil propio select" on profiles for select using (auth.uid() = user_id);
create policy "perfil propio insert" on profiles for insert with check (auth.uid() = user_id);
create policy "perfil propio update" on profiles for update using (auth.uid() = user_id);

-- Colección: CRUD solo sobre filas propias.
create policy "coleccion propia select" on collection_items for select using (auth.uid() = user_id);
create policy "coleccion propia insert" on collection_items for insert with check (auth.uid() = user_id);
create policy "coleccion propia update" on collection_items for update using (auth.uid() = user_id);
create policy "coleccion propia delete" on collection_items for delete using (auth.uid() = user_id);

-- Wishlist: ídem.
create policy "wishlist propia select" on wishlist_items for select using (auth.uid() = user_id);
create policy "wishlist propia insert" on wishlist_items for insert with check (auth.uid() = user_id);
create policy "wishlist propia update" on wishlist_items for update using (auth.uid() = user_id);
create policy "wishlist propia delete" on wishlist_items for delete using (auth.uid() = user_id);

-- ===== 20260711200000_prices_rpc.sql
-- RPC para la Edge Function refresh-prices: ediciones con el precio más
-- desactualizado (o sin precio) primero, con el título del juego para buscar
-- en PriceCharting.
create or replace function editions_stalest_prices(lim int)
returns table (
  id bigint,
  serial_code text,
  region text,
  title text,
  full_title text
)
language sql
stable
as $$
  select e.id, e.serial_code, e.region::text, g.title, e.full_title
  from editions e
  join games g on g.id = e.game_id
  left join lateral (
    select max(fetched_at) as last_fetch
    from edition_prices p
    where p.edition_id = e.id
  ) lp on true
  order by lp.last_fetch asc nulls first, e.id
  limit lim;
$$;

-- ===== 20260712090000_barcode_links.sql
-- Vínculos código de barras -> edición, por usuario.
-- Cada usuario construye su mapeo escaneando; a futuro se puede derivar un
-- consenso global hacia editions.barcode_ean.
create table barcode_links (
  user_id    uuid not null references auth.users(id) on delete cascade,
  ean        text not null check (char_length(ean) between 6 and 20),
  edition_id bigint not null references editions(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, ean)
);
create index barcode_links_edition_idx on barcode_links (edition_id);

alter table barcode_links enable row level security;

create policy "barcodes propios select" on barcode_links for select using (auth.uid() = user_id);
create policy "barcodes propios insert" on barcode_links for insert with check (auth.uid() = user_id);
create policy "barcodes propios update" on barcode_links for update using (auth.uid() = user_id);
create policy "barcodes propios delete" on barcode_links for delete using (auth.uid() = user_id);

-- ===== 20260717193000_barcode_cover_url.sql
-- Foto real del producto según UPCitemdb al vincular el código de barras.
-- Sirve para distinguir Greatest Hits/Platinum/Essentials de la carátula
-- original cuando comparten serial en GameTDB (y por lo tanto la misma
-- carátula "de fábrica") pero tienen su propio código de barras/UPC.
alter table barcode_links add column cover_url text;

-- ===== 20260717210000_checklist_items.sql
-- Checklists por usuario y juego para las cards de Míos (#22):
--   kind='trophy'   -> card Trofeos (#24)
--   kind='progress' -> card Porcentaje del juego (#25)
-- game_key = norm_key del juego (clave estable, SIN FK a games a propósito:
-- el re-seed del catálogo trunca games/editions con cascade y esta tabla
-- debe sobrevivir sin backup/restore, igual criterio que los respaldos).
create table checklist_items (
  user_id    uuid not null references auth.users(id) on delete cascade,
  id         uuid not null,
  game_key   text not null,
  kind       text not null check (kind in ('trophy', 'progress')),
  title      text not null check (char_length(title) between 1 and 300),
  category   text,
  done       boolean not null default false,
  position   int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
create index checklist_items_game_idx on checklist_items (user_id, game_key);

alter table checklist_items enable row level security;

create policy "checklist propio select" on checklist_items for select using (auth.uid() = user_id);
create policy "checklist propio insert" on checklist_items for insert with check (auth.uid() = user_id);
create policy "checklist propio update" on checklist_items for update using (auth.uid() = user_id);
create policy "checklist propio delete" on checklist_items for delete using (auth.uid() = user_id);

-- ===== 20260718010000_psn_progress.sql
-- Progreso de trofeos por juego traído de la cuenta PSN del usuario (#28).
-- game_key = norm_key del juego, sin FK a games: igual criterio que
-- checklist_items, así el re-seed del catálogo no borra el progreso.
create table psn_progress (
  user_id    uuid not null references auth.users(id) on delete cascade,
  game_key   text not null,
  progress   smallint not null default 0 check (progress between 0 and 100),
  earned     smallint,
  total      smallint,
  psn_title  text,
  updated_at timestamptz not null default now(),
  primary key (user_id, game_key)
);

alter table psn_progress enable row level security;

create policy "psn propio select" on psn_progress for select using (auth.uid() = user_id);
create policy "psn propio insert" on psn_progress for insert with check (auth.uid() = user_id);
create policy "psn propio update" on psn_progress for update using (auth.uid() = user_id);
create policy "psn propio delete" on psn_progress for delete using (auth.uid() = user_id);

-- ===== 20260816020000_checklist_trophy_meta.sql
-- Metadata de trofeos importados de PSN en el checklist (feedback Míos):
--   icon_url  -> ícono real del trofeo (CDN de PSN)
--   detail    -> descripción del trofeo
--   hidden    -> trofeo oculto ("?" en la consola): si no está desbloqueado,
--                no se muestra su nombre
alter table checklist_items add column detail text;
alter table checklist_items add column icon_url text;
alter table checklist_items add column hidden boolean not null default false;

-- ===== 20260816030000_playtime.sql
-- Horas jugadas por juego, carga manual del usuario.
-- PSN NO expone tiempo de juego para PS3 (verificado: el endpoint gamelist v2
-- que trae playDuration devuelve vacío para cuentas con solo títulos de PS3;
-- trophyTitles no tiene ningún campo de tiempo). Sony empezó a medirlo con PS4.
--
-- game_key = norm_key del juego, sin FK a games: igual criterio que
-- checklist_items/psn_progress, para sobrevivir los re-seeds del catálogo.
create table game_playtime (
  user_id    uuid not null references auth.users(id) on delete cascade,
  game_key   text not null,
  minutes    int not null default 0 check (minutes >= 0 and minutes <= 5256000),
  updated_at timestamptz not null default now(),
  primary key (user_id, game_key)
);

alter table game_playtime enable row level security;

create policy "playtime propio select" on game_playtime for select using (auth.uid() = user_id);
create policy "playtime propio insert" on game_playtime for insert with check (auth.uid() = user_id);
create policy "playtime propio update" on game_playtime for update using (auth.uid() = user_id);
create policy "playtime propio delete" on game_playtime for delete using (auth.uid() = user_id);

-- Lo más cercano a "última vez jugado" que sí da PSN: la fecha del último
-- trofeo ganado en ese juego (trophyTitles.lastUpdatedDateTime).
alter table psn_progress add column if not exists last_trophy_at timestamptz;

-- ===== 20261026120000_validaciones.sql
-- Límites en la base para lo que escribe cada usuario: la app ya valida, pero
-- la API de Supabase se puede usar sin pasar por la app, así que la última
-- palabra la tiene la base. Mismos límites que src/app/core/validacion.ts.
--
-- NOT VALID: las reglas rigen para filas nuevas o modificadas, sin revisar ni
-- bloquear las que ya existen (aplicar esta migración no puede fallar por
-- datos viejos). Para revisarlas después: alter table … validate constraint ….

-- wishlist: precio máximo positivo y con tope (vacío = sin tope)
alter table wishlist_items add constraint wishlist_max_price_rango
  check (max_price is null or (max_price > 0 and max_price <= 99999)) not valid;

-- códigos de barras: solo dígitos de EAN/UPC; la foto, una URL https común
alter table barcode_links add constraint barcode_ean_digitos
  check (ean ~ '^[0-9]{8,14}$') not valid;
alter table barcode_links add constraint barcode_cover_url_https
  check (cover_url is null or (char_length(cover_url) <= 500 and cover_url ~ '^https://[^[:space:]"''<>]+$')) not valid;

-- checklist: claves, categorías y textos con largo acotado; íconos en https
alter table checklist_items add constraint checklist_game_key_largo
  check (char_length(game_key) between 1 and 200) not valid;
alter table checklist_items add constraint checklist_category_largo
  check (category is null or char_length(category) <= 30) not valid;
alter table checklist_items add constraint checklist_detail_largo
  check (detail is null or char_length(detail) <= 1000) not valid;
alter table checklist_items add constraint checklist_icon_url_https
  check (icon_url is null or (char_length(icon_url) <= 1000 and icon_url ~ '^https://[^[:space:]"''<>]+$')) not valid;

-- progreso de PSN: textos acotados y conteos coherentes
alter table psn_progress add constraint psn_game_key_largo
  check (char_length(game_key) between 1 and 200) not valid;
alter table psn_progress add constraint psn_title_largo
  check (psn_title is null or char_length(psn_title) <= 300) not valid;
alter table psn_progress add constraint psn_trofeos_rango
  check ((earned is null or earned >= 0) and (total is null or total >= 0)
         and (earned is null or total is null or earned <= total)) not valid;

-- Al aplicarla en producción (2026-10-26) ninguna fila existente violaba estas
-- reglas, así que también se validan sobre los datos viejos: desde ahí rigen
-- para toda la tabla.
alter table wishlist_items validate constraint wishlist_max_price_rango;
alter table barcode_links validate constraint barcode_ean_digitos;
alter table barcode_links validate constraint barcode_cover_url_https;
alter table checklist_items validate constraint checklist_game_key_largo;
alter table checklist_items validate constraint checklist_category_largo;
alter table checklist_items validate constraint checklist_detail_largo;
alter table checklist_items validate constraint checklist_icon_url_https;
alter table psn_progress validate constraint psn_game_key_largo;
alter table psn_progress validate constraint psn_title_largo;
alter table psn_progress validate constraint psn_trofeos_rango;

-- ===== 20261101120000_variante_codigos.sql
-- Reedición de la caja escaneada que el catálogo no separa como edición: la
-- Platinum europea (y Essentials, etc.) lleva el mismo serial que la original
-- —con «/P» en la caja—, así que el vínculo código → edición guarda además qué
-- caja es. La escribe la app con lo que dice la base de códigos al vincular.
alter table barcode_links add column if not exists variante text;

-- mismos nombres que reconoce src/app/core/codigos.ts (REEDICIONES)
alter table barcode_links add constraint barcode_variante_conocida
  check (variante is null or variante in ('Platinum', 'Greatest Hits', 'Essentials', 'The Best')) not valid;

-- ===== 20261128120000_wishlist_edicion.sql
-- Wishlist: además de la región, la edición exacta que se busca (la
-- Collector's europea, la Greatest Hits americana…). Vacía = cualquiera.
alter table wishlist_items
  add column if not exists edition_id bigint references editions(id) on delete set null;

-- la edición tiene que ser de ese juego: la API se puede usar sin pasar por la app
create or replace function wishlist_edicion_del_juego() returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.edition_id is not null and not exists (
    select 1 from editions e where e.id = new.edition_id and e.game_id = new.game_id
  ) then
    raise exception 'la edición % no es de ese juego', new.edition_id using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists wishlist_edicion_del_juego on wishlist_items;
create trigger wishlist_edicion_del_juego
  before insert or update of edition_id, game_id on wishlist_items
  for each row execute function wishlist_edicion_del_juego();

-- ===== 20261128150000_borrar_cuenta.sql
-- «Borrar mi cuenta» desde Ajustes: cada usuario puede borrar solo la suya.
-- Sus filas (colección, wishlist, códigos, checklist, PSN) se van con ella:
-- todas las tablas de usuario tienen user_id ... on delete cascade.
-- La cuenta demo la comparte todo el que prueba la app: esa no se borra.
create or replace function borrar_mi_cuenta() returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  uid uuid := auth.uid();
  correo text;
begin
  if uid is null then
    raise exception 'hay que iniciar sesión' using errcode = '42501';
  end if;
  select email into correo from auth.users where id = uid;
  if correo = 'kmplucci9911+demo@gmail.com' then
    raise exception 'la cuenta demo no se puede borrar' using errcode = '42501';
  end if;
  delete from auth.users where id = uid;
end;
$$;

revoke all on function borrar_mi_cuenta() from public, anon;
grant execute on function borrar_mi_cuenta() to authenticated;

