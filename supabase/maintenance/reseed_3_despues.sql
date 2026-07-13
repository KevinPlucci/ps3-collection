-- RE-SEED DEL CATÁLOGO, PASO 3 de 3: restaurar datos de usuario y limpiar.
-- Requiere haber corrido reseed_1_antes.sql y luego el seed.sql nuevo.

insert into collection_items (user_id, edition_id, condition, price_paid, acquired_on, notes, created_at)
select b.user_id, e.id, b.condition, b.price_paid, b.acquired_on, b.notes, b.created_at
from _backup_collection b
join editions e on e.serial_code = b.serial_code
on conflict do nothing;

-- las claves de juego pueden haber cambiado por fusiones de títulos:
-- se restaura lo que siga existiendo (lo fusionado se resincroniza desde la app)
insert into wishlist_items (user_id, game_id, preferred_region, max_price, priority, created_at)
select b.user_id, g.id, b.preferred_region::region_t, b.max_price, b.priority, b.created_at
from _backup_wishlist b
join games g on g.norm_key = b.norm_key
on conflict do nothing;

insert into barcode_links (user_id, ean, edition_id, created_at)
select b.user_id, b.ean, e.id, b.created_at
from _backup_barcodes b
join editions e on e.serial_code = b.serial_code
on conflict do nothing;

drop table _backup_collection;
drop table _backup_wishlist;
drop table _backup_barcodes;

-- verificación
select
  (select count(*) from games)            as juegos,
  (select count(*) from editions)         as ediciones,
  (select count(*) from collection_items) as coleccion_restaurada,
  (select count(*) from wishlist_items)   as wishlist_restaurada,
  (select count(*) from barcode_links)    as barcodes_restaurados;
