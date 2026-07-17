-- Foto real del producto según UPCitemdb al vincular el código de barras.
-- Sirve para distinguir Greatest Hits/Platinum/Essentials de la carátula
-- original cuando comparten serial en GameTDB (y por lo tanto la misma
-- carátula "de fábrica") pero tienen su propio código de barras/UPC.
alter table barcode_links add column cover_url text;
