-- Call of Duty: Modern Warfare 3 del pack con la PS3 (BCUS90769, copia «Not for Resale»):
-- no está en GameTDB ni en Redump, así que se suma a mano. En una base vacía no inserta
-- nada (todavía no está el juego): ahí la trae el seed de catalogo/catalogo.sql.
INSERT INTO "editions" ("game_id", "serial_code", "region", "release_year")
SELECT "id", 'BCUS90769', 'NTSC-U', 2011 FROM "games" WHERE "norm_key" = 'call of duty modern warfare 3'
ON CONFLICT ("serial_code") DO NOTHING;
