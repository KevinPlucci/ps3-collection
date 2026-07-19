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
