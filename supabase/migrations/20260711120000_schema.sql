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
