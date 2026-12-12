-- Cajas «Not for Resale» de los packs con la consola o accesorios, con serial propio
-- (casi siempre BCUS-90xxx), que no están en GameTDB ni en Redump. Fuente: el campo
-- «productCode» de cada ficha de playstation3-center.com. Idempotente; en una base
-- vacía no inserta ediciones (todavía no están los juegos): ahí las trae el seed.
INSERT INTO "editions" ("game_id", "serial_code", "full_title", "region", "release_year", "cover_url") SELECT "id", 'BCUS90080', 'Medieval Moves: Deadmund''s Quest (Not for Resale)', 'NTSC-U', NULL, 'https://art.gametdb.com/ps3/cover/US/BCUS90080.jpg' FROM "games" WHERE "norm_key" = 'medieval moves deadmund s quest' ON CONFLICT ("serial_code") DO NOTHING;
--> statement-breakpoint
INSERT INTO "editions" ("game_id", "serial_code", "full_title", "region", "release_year", "cover_url") SELECT "id", 'BCUS90083', 'Uncharted: Drake''s Fortune (Not for Resale)', 'NTSC-U', NULL, 'https://art.gametdb.com/ps3/cover/US/BCUS90083.jpg' FROM "games" WHERE "norm_key" = 'uncharted drake s fortune' ON CONFLICT ("serial_code") DO NOTHING;
--> statement-breakpoint
INSERT INTO "editions" ("game_id", "serial_code", "full_title", "region", "release_year", "cover_url") SELECT "id", 'BCUS90084', 'Uncharted 2: Among Thieves (Not for Resale)', 'NTSC-U', NULL, 'https://art.gametdb.com/ps3/cover/US/BCUS90084.jpg' FROM "games" WHERE "norm_key" = 'uncharted 2 among thieves' ON CONFLICT ("serial_code") DO NOTHING;
--> statement-breakpoint
INSERT INTO "editions" ("game_id", "serial_code", "full_title", "region", "release_year", "cover_url") SELECT "id", 'BCUS90085', 'God of War: Origins Collection (Not for Resale)', 'NTSC-U', NULL, 'https://art.gametdb.com/ps3/cover/US/BCUS90085.jpg' FROM "games" WHERE "norm_key" = 'god of war origins collection' ON CONFLICT ("serial_code") DO NOTHING;
--> statement-breakpoint
INSERT INTO "editions" ("game_id", "serial_code", "full_title", "region", "release_year", "cover_url") SELECT "id", 'BCUS90161', 'PlayStation Move Heroes (Not for Resale)', 'NTSC-U', NULL, 'https://art.gametdb.com/ps3/cover/US/BCUS90161.jpg' FROM "games" WHERE "norm_key" = 'playstation move heroes' ON CONFLICT ("serial_code") DO NOTHING;
--> statement-breakpoint
INSERT INTO "editions" ("game_id", "serial_code", "full_title", "region", "release_year", "cover_url") SELECT "id", 'BCUS90164', 'Tiger Woods PGA Tour 12 (Not for Resale)', 'NTSC-U', NULL, 'https://art.gametdb.com/ps3/cover/US/BCUS90164.jpg' FROM "games" WHERE "norm_key" = 'tiger woods pga tour 12' ON CONFLICT ("serial_code") DO NOTHING;
--> statement-breakpoint
INSERT INTO "editions" ("game_id", "serial_code", "full_title", "region", "release_year", "cover_url") SELECT "id", 'BCUS90166', 'Medal of Honor (Not for Resale)', 'NTSC-U', NULL, 'https://art.gametdb.com/ps3/cover/US/BCUS90166.jpg' FROM "games" WHERE "norm_key" = 'medal of honor' ON CONFLICT ("serial_code") DO NOTHING;
--> statement-breakpoint
INSERT INTO "editions" ("game_id", "serial_code", "full_title", "region", "release_year", "cover_url") SELECT "id", 'BCUS90167', 'Star Wars - The Force Unleashed II (Not for Resale)', 'NTSC-U', NULL, 'https://art.gametdb.com/ps3/cover/US/BCUS90167.jpg' FROM "games" WHERE "norm_key" = 'star wars the force unleashed ii' ON CONFLICT ("serial_code") DO NOTHING;
--> statement-breakpoint
INSERT INTO "editions" ("game_id", "serial_code", "full_title", "region", "release_year", "cover_url") SELECT "id", 'BCUS90170', 'UFC Undisputed 2010 (Not for Resale)', 'NTSC-U', NULL, 'https://art.gametdb.com/ps3/cover/US/BCUS90170.jpg' FROM "games" WHERE "norm_key" = 'ufc undisputed 2010' ON CONFLICT ("serial_code") DO NOTHING;
--> statement-breakpoint
INSERT INTO "editions" ("game_id", "serial_code", "full_title", "region", "release_year", "cover_url") SELECT "id", 'BCUS90177', 'inFamous 2 (Not for Resale)', 'NTSC-U', NULL, 'https://art.gametdb.com/ps3/cover/US/BCUS90177.jpg' FROM "games" WHERE "norm_key" = 'infamous 2' ON CONFLICT ("serial_code") DO NOTHING;
--> statement-breakpoint
INSERT INTO "editions" ("game_id", "serial_code", "full_title", "region", "release_year", "cover_url") SELECT "id", 'BCUS90258', 'inFamous 2 (Not for Resale)', 'NTSC-U', NULL, 'https://art.gametdb.com/ps3/cover/US/BCUS90258.jpg' FROM "games" WHERE "norm_key" = 'infamous 2' ON CONFLICT ("serial_code") DO NOTHING;
--> statement-breakpoint
INSERT INTO "editions" ("game_id", "serial_code", "full_title", "region", "release_year", "cover_url") SELECT "id", 'BCUS90266', 'Everybody Dance (Not for Resale)', 'NTSC-U', NULL, 'https://art.gametdb.com/ps3/cover/US/BCUS90266.jpg' FROM "games" WHERE "norm_key" = 'everybody dance' ON CONFLICT ("serial_code") DO NOTHING;
--> statement-breakpoint
INSERT INTO "editions" ("game_id", "serial_code", "full_title", "region", "release_year", "cover_url") SELECT "id", 'BCUS90272', 'Killzone 3 (Not for Resale)', 'NTSC-U', NULL, 'https://art.gametdb.com/ps3/cover/US/BCUS90272.jpg' FROM "games" WHERE "norm_key" = 'killzone 3' ON CONFLICT ("serial_code") DO NOTHING;
--> statement-breakpoint
INSERT INTO "editions" ("game_id", "serial_code", "full_title", "region", "release_year", "cover_url") SELECT "id", 'BCUS90275', 'MotorStorm: Apocalypse (Not for Resale)', 'NTSC-U', NULL, 'https://art.gametdb.com/ps3/cover/US/BCUS90275.jpg' FROM "games" WHERE "norm_key" = 'motorstorm apocalypse' ON CONFLICT ("serial_code") DO NOTHING;
--> statement-breakpoint
-- solo en una base ya cargada: con la tabla vacía el seed no correría (carga solo sobre tablas vacías)
INSERT INTO "games" ("title", "norm_key") SELECT 'inFamous Collection', 'infamous collection' WHERE EXISTS (SELECT 1 FROM "games") ON CONFLICT ("norm_key") DO NOTHING;
--> statement-breakpoint
INSERT INTO "editions" ("game_id", "serial_code", "full_title", "region", "release_year", "cover_url") SELECT "id", 'BCUS90527', 'inFamous Collection (Not for Resale)', 'NTSC-U', NULL, 'https://art.gametdb.com/ps3/cover/US/BCUS90527.jpg' FROM "games" WHERE "norm_key" = 'infamous collection' ON CONFLICT ("serial_code") DO NOTHING;
--> statement-breakpoint
INSERT INTO "editions" ("game_id", "serial_code", "full_title", "region", "release_year", "cover_url") SELECT "id", 'BCUS90565', 'LittleBigPlanet Karting (Not for Resale)', 'NTSC-U', NULL, 'https://art.gametdb.com/ps3/cover/US/BCUS90565.jpg' FROM "games" WHERE "norm_key" = 'littlebigplanet karting' ON CONFLICT ("serial_code") DO NOTHING;
--> statement-breakpoint
INSERT INTO "editions" ("game_id", "serial_code", "full_title", "region", "release_year", "cover_url") SELECT "id", 'BCUS90604', 'Twisted Metal (Not for Resale)', 'NTSC-U', NULL, 'https://art.gametdb.com/ps3/cover/US/BCUS90604.jpg' FROM "games" WHERE "norm_key" = 'twisted metal' ON CONFLICT ("serial_code") DO NOTHING;
--> statement-breakpoint
INSERT INTO "editions" ("game_id", "serial_code", "full_title", "region", "release_year", "cover_url") SELECT "id", 'BCUS90605', 'Killzone Trilogy (Not for Resale)', 'NTSC-U', NULL, 'https://art.gametdb.com/ps3/cover/US/BCUS90605.jpg' FROM "games" WHERE "norm_key" = 'killzone trilogy killzone' ON CONFLICT ("serial_code") DO NOTHING;
--> statement-breakpoint
INSERT INTO "editions" ("game_id", "serial_code", "full_title", "region", "release_year", "cover_url") SELECT "id", 'BCUS90769', 'Call of Duty: Modern Warfare 3 (Not for Resale)', 'NTSC-U', 2011, 'https://art.gametdb.com/ps3/cover/US/BCUS90769.jpg' FROM "games" WHERE "norm_key" = 'call of duty modern warfare 3' ON CONFLICT ("serial_code") DO NOTHING;
--> statement-breakpoint
INSERT INTO "editions" ("game_id", "serial_code", "full_title", "region", "release_year", "cover_url") SELECT "id", 'BCUS90774', 'Madden NFL 13 (Not for Resale)', 'NTSC-U', NULL, 'https://art.gametdb.com/ps3/cover/US/BCUS90774.jpg' FROM "games" WHERE "norm_key" = 'madden nfl 13' ON CONFLICT ("serial_code") DO NOTHING;
--> statement-breakpoint
INSERT INTO "editions" ("game_id", "serial_code", "full_title", "region", "release_year", "cover_url") SELECT "id", 'BCUS90775', 'NHL 13 (Not for Resale)', 'NTSC-U', NULL, 'https://art.gametdb.com/ps3/cover/US/BCUS90775.jpg' FROM "games" WHERE "norm_key" = 'nhl 13' ON CONFLICT ("serial_code") DO NOTHING;
--> statement-breakpoint
INSERT INTO "editions" ("game_id", "serial_code", "full_title", "region", "release_year", "cover_url") SELECT "id", 'BCUS90816', 'FIFA Soccer 13 (Not for Resale)', 'NTSC-U', NULL, 'https://art.gametdb.com/ps3/cover/US/BCUS90816.jpg' FROM "games" WHERE "norm_key" = 'fifa soccer 13' ON CONFLICT ("serial_code") DO NOTHING;
--> statement-breakpoint
INSERT INTO "editions" ("game_id", "serial_code", "full_title", "region", "release_year", "cover_url") SELECT "id", 'BCUS90817', 'Assassin''s Creed III (Not for Resale)', 'NTSC-U', NULL, 'https://art.gametdb.com/ps3/cover/US/BCUS90817.jpg' FROM "games" WHERE "norm_key" = 'assassin s creed iii' ON CONFLICT ("serial_code") DO NOTHING;
--> statement-breakpoint
INSERT INTO "editions" ("game_id", "serial_code", "full_title", "region", "release_year", "cover_url") SELECT "id", 'BCUS90918', 'Uncharted 3: Drake''s Deception: Game of the Year Edition (Not for Resale)', 'NTSC-U', NULL, 'https://art.gametdb.com/ps3/cover/US/BCUS90918.jpg' FROM "games" WHERE "norm_key" = 'uncharted 3 drake s deception game of the year edition' ON CONFLICT ("serial_code") DO NOTHING;
--> statement-breakpoint
INSERT INTO "editions" ("game_id", "serial_code", "full_title", "region", "release_year", "cover_url") SELECT "id", 'BCUS90932', 'Disney Epic Mickey 2: The Power of Two (Not for Resale)', 'NTSC-U', NULL, 'https://art.gametdb.com/ps3/cover/US/BCUS90932.jpg' FROM "games" WHERE "norm_key" = 'disney epic mickey 2 the power of two' ON CONFLICT ("serial_code") DO NOTHING;
--> statement-breakpoint
INSERT INTO "editions" ("game_id", "serial_code", "full_title", "region", "release_year", "cover_url") SELECT "id", 'BCUS90947', 'Ratchet & Clank Collection (Not for Resale)', 'NTSC-U', NULL, 'https://art.gametdb.com/ps3/cover/US/BCUS90947.jpg' FROM "games" WHERE "norm_key" = 'ratchet clank collection' ON CONFLICT ("serial_code") DO NOTHING;
--> statement-breakpoint
INSERT INTO "editions" ("game_id", "serial_code", "full_title", "region", "release_year", "cover_url") SELECT "id", 'BCUS91551', 'Grand Theft Auto V (Not for Resale)', 'NTSC-U', NULL, 'https://art.gametdb.com/ps3/cover/US/BCUS91551.jpg' FROM "games" WHERE "norm_key" = 'grand theft auto v' ON CONFLICT ("serial_code") DO NOTHING;
--> statement-breakpoint
INSERT INTO "editions" ("game_id", "serial_code", "full_title", "region", "release_year", "cover_url") SELECT "id", 'BCUS94327', 'Batman: Arkham Asylum (Not for Resale)', 'NTSC-U', NULL, 'https://art.gametdb.com/ps3/cover/US/BCUS94327.jpg' FROM "games" WHERE "norm_key" = 'batman arkham asylum' ON CONFLICT ("serial_code") DO NOTHING;
--> statement-breakpoint
INSERT INTO "editions" ("game_id", "serial_code", "full_title", "region", "release_year", "cover_url") SELECT "id", 'BLUS90657', 'Tiger Woods PGA Tour 12 (Not for Resale)', 'NTSC-U', NULL, 'https://art.gametdb.com/ps3/cover/US/BLUS90657.jpg' FROM "games" WHERE "norm_key" = 'tiger woods pga tour 12' ON CONFLICT ("serial_code") DO NOTHING;
