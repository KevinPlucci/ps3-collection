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
