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
