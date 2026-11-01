-- Reedición de la caja escaneada que el catálogo no separa como edición: la
-- Platinum europea (y Essentials, etc.) lleva el mismo serial que la original
-- —con «/P» en la caja—, así que el vínculo código → edición guarda además qué
-- caja es. La escribe la app con lo que dice la base de códigos al vincular.
alter table barcode_links add column if not exists variante text;

-- mismos nombres que reconoce src/app/core/codigos.ts (REEDICIONES)
alter table barcode_links add constraint barcode_variante_conocida
  check (variante is null or variante in ('Platinum', 'Greatest Hits', 'Essentials', 'The Best')) not valid;
