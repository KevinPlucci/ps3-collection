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
