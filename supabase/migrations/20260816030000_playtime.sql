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
