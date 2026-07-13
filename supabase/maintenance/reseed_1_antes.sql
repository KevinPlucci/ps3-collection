-- RE-SEED DEL CATÁLOGO, PASO 1 de 3: respaldar datos de usuario y vaciar catálogo.
-- Ejecutar en el SQL Editor. Después correr supabase/seed.sql (paso 2)
-- y por último reseed_3_despues.sql (paso 3).

-- respaldo por claves estables (serial / norm_key), no por ids
create table _backup_collection as
  select ci.user_id, e.serial_code, ci.condition, ci.price_paid, ci.acquired_on,
         ci.notes, ci.created_at
  from collection_items ci join editions e on e.id = ci.edition_id;

create table _backup_wishlist as
  select wi.user_id, g.norm_key, wi.preferred_region, wi.max_price, wi.priority,
         wi.created_at
  from wishlist_items wi join games g on g.id = wi.game_id;

create table _backup_barcodes as
  select bl.user_id, bl.ean, e.serial_code, bl.created_at
  from barcode_links bl join editions e on e.id = bl.edition_id;

-- vaciar el catálogo (cascade limpia collection/wishlist/barcodes/precios viejos)
truncate table editions, games restart identity cascade;
