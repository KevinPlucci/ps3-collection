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
