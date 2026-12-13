-- GameTDB titula algunas cajas comunes con el nombre de un DLC o de un tema
-- («Call of Duty - Black Ops II - Zombies» es la caja común BLUS31011), así que
-- quedaban como un juego aparte. Pasan al juego que les corresponde según Redump,
-- sin año (era la fecha del agregado). La colección apunta a la edición y no
-- cambia; los deseos y el checklist del juego viejo pasan al juego bueno.
-- Idempotente; en una base vacía no hace nada (ahí manda el seed).
UPDATE "editions" SET "game_id" = g."id", "full_title" = NULL, "release_year" = NULL FROM "games" g WHERE g."norm_key" = 'uncharted 3 drake s deception' AND "editions"."serial_code" = 'BCES01176';
--> statement-breakpoint
UPDATE "editions" SET "game_id" = g."id", "full_title" = NULL, "release_year" = NULL FROM "games" g WHERE g."norm_key" = 'mlb 07 the show' AND "editions"."serial_code" = 'BCUS98109';
--> statement-breakpoint
UPDATE "editions" SET "game_id" = g."id", "full_title" = NULL, "release_year" = NULL FROM "games" g WHERE g."norm_key" = 'mag' AND "editions"."serial_code" = 'BCUS98110';
--> statement-breakpoint
UPDATE "editions" SET "game_id" = g."id", "full_title" = NULL, "release_year" = NULL FROM "games" g WHERE g."norm_key" = 'heavy rain' AND "editions"."serial_code" = 'BCUS98164';
--> statement-breakpoint
UPDATE "editions" SET "game_id" = g."id", "full_title" = NULL, "release_year" = NULL FROM "games" g WHERE g."norm_key" = 'the last of us' AND "editions"."serial_code" = 'BCUS98174';
--> statement-breakpoint
UPDATE "editions" SET "game_id" = g."id", "full_title" = NULL, "release_year" = NULL FROM "games" g WHERE g."norm_key" = 'uncharted 3 drake s deception' AND "editions"."serial_code" = 'BCUS98233';
--> statement-breakpoint
UPDATE "editions" SET "game_id" = g."id", "full_title" = NULL, "release_year" = NULL FROM "games" g WHERE g."norm_key" = 'killzone 3' AND "editions"."serial_code" = 'BCUS98234';
--> statement-breakpoint
UPDATE "editions" SET "game_id" = g."id", "full_title" = NULL, "release_year" = NULL FROM "games" g WHERE g."norm_key" = 'littlebigplanet 2' AND "editions"."serial_code" = 'BCUS98245';
--> statement-breakpoint
UPDATE "editions" SET "game_id" = g."id", "full_title" = NULL, "release_year" = NULL FROM "games" g WHERE g."norm_key" = 'beyond two souls' AND "editions"."serial_code" = 'BCUS98298';
--> statement-breakpoint
UPDATE "editions" SET "game_id" = g."id", "full_title" = NULL, "release_year" = NULL FROM "games" g WHERE g."norm_key" = 'wonderbook diggs nightcrawler' AND "editions"."serial_code" = 'BCUS99121';
--> statement-breakpoint
UPDATE "editions" SET "game_id" = g."id", "full_title" = NULL, "release_year" = NULL FROM "games" g WHERE g."norm_key" = 'unreal tournament iii' AND "editions"."serial_code" = 'BLES00201';
--> statement-breakpoint
UPDATE "editions" SET "game_id" = g."id", "full_title" = NULL, "release_year" = NULL FROM "games" g WHERE g."norm_key" = 'call of duty modern warfare 3' AND "editions"."serial_code" = 'BLES01432';
--> statement-breakpoint
UPDATE "editions" SET "game_id" = g."id", "full_title" = 'Call of Duty: Black Ops 2', "release_year" = NULL FROM "games" g WHERE g."norm_key" = 'call of duty black ops ii' AND "editions"."serial_code" = 'BLES01720';
--> statement-breakpoint
UPDATE "editions" SET "game_id" = g."id", "full_title" = NULL, "release_year" = NULL FROM "games" g WHERE g."norm_key" = 'lightning returns final fantasy xiii' AND "editions"."serial_code" = 'BLES01811';
--> statement-breakpoint
UPDATE "editions" SET "game_id" = g."id", "full_title" = NULL, "release_year" = NULL FROM "games" g WHERE g."norm_key" = 'dark souls' AND "editions"."serial_code" = 'BLJM60993';
--> statement-breakpoint
UPDATE "editions" SET "game_id" = g."id", "full_title" = NULL, "release_year" = NULL FROM "games" g WHERE g."norm_key" = 'the king of fighters xiii' AND "editions"."serial_code" = 'BLJS10147';
--> statement-breakpoint
UPDATE "editions" SET "game_id" = g."id", "full_title" = NULL, "release_year" = NULL FROM "games" g WHERE g."norm_key" = 'rock band 3' AND "editions"."serial_code" = 'BLUS30463';
--> statement-breakpoint
UPDATE "editions" SET "game_id" = g."id", "full_title" = NULL, "release_year" = NULL FROM "games" g WHERE g."norm_key" = 'tom clancy s ghost recon future soldier' AND "editions"."serial_code" = 'BLUS30521';
--> statement-breakpoint
UPDATE "editions" SET "game_id" = g."id", "full_title" = NULL, "release_year" = NULL FROM "games" g WHERE g."norm_key" = 'yakuza 4' AND "editions"."serial_code" = 'BLUS30643';
--> statement-breakpoint
UPDATE "editions" SET "game_id" = g."id", "full_title" = NULL, "release_year" = NULL FROM "games" g WHERE g."norm_key" = 'the elder scrolls v skyrim' AND "editions"."serial_code" = 'BLUS30778';
--> statement-breakpoint
UPDATE "editions" SET "game_id" = g."id", "full_title" = NULL, "release_year" = NULL FROM "games" g WHERE g."norm_key" = 'hitman absolution' AND "editions"."serial_code" = 'BLUS30835';
--> statement-breakpoint
UPDATE "editions" SET "game_id" = g."id", "full_title" = NULL, "release_year" = NULL FROM "games" g WHERE g."norm_key" = 'call of duty black ops ii' AND "editions"."serial_code" = 'BLUS31011';
--> statement-breakpoint
UPDATE "editions" SET "game_id" = g."id", "full_title" = NULL, "release_year" = NULL FROM "games" g WHERE g."norm_key" = 'transformers rise of the dark spark' AND "editions"."serial_code" = 'BLUS31324';
--> statement-breakpoint
UPDATE "wishlist_items" w SET "game_id" = n."id" FROM "games" o, "games" n WHERE o."norm_key" = 'uncharted 3 drake s deception single player' AND n."norm_key" = 'uncharted 3 drake s deception' AND w."game_id" = o."id" AND NOT EXISTS (SELECT 1 FROM "wishlist_items" x WHERE x."user_id" = w."user_id" AND x."game_id" = n."id");
--> statement-breakpoint
UPDATE "checklist_items" c SET "game_key" = 'uncharted 3 drake s deception' WHERE c."game_key" = 'uncharted 3 drake s deception single player' AND NOT EXISTS (SELECT 1 FROM "checklist_items" x WHERE x."user_id" = c."user_id" AND x."game_key" = 'uncharted 3 drake s deception');
--> statement-breakpoint
DELETE FROM "wishlist_items" w USING "games" o WHERE w."game_id" = o."id" AND o."norm_key" = 'uncharted 3 drake s deception single player' AND NOT EXISTS (SELECT 1 FROM "editions" e WHERE e."game_id" = o."id");
--> statement-breakpoint
DELETE FROM "games" o WHERE o."norm_key" = 'uncharted 3 drake s deception single player' AND NOT EXISTS (SELECT 1 FROM "editions" e WHERE e."game_id" = o."id");
--> statement-breakpoint
UPDATE "wishlist_items" w SET "game_id" = n."id" FROM "games" o, "games" n WHERE o."norm_key" = 'mlb 07 the show patch' AND n."norm_key" = 'mlb 07 the show' AND w."game_id" = o."id" AND NOT EXISTS (SELECT 1 FROM "wishlist_items" x WHERE x."user_id" = w."user_id" AND x."game_id" = n."id");
--> statement-breakpoint
UPDATE "checklist_items" c SET "game_key" = 'mlb 07 the show' WHERE c."game_key" = 'mlb 07 the show patch' AND NOT EXISTS (SELECT 1 FROM "checklist_items" x WHERE x."user_id" = c."user_id" AND x."game_key" = 'mlb 07 the show');
--> statement-breakpoint
DELETE FROM "wishlist_items" w USING "games" o WHERE w."game_id" = o."id" AND o."norm_key" = 'mlb 07 the show patch' AND NOT EXISTS (SELECT 1 FROM "editions" e WHERE e."game_id" = o."id");
--> statement-breakpoint
DELETE FROM "games" o WHERE o."norm_key" = 'mlb 07 the show patch' AND NOT EXISTS (SELECT 1 FROM "editions" e WHERE e."game_id" = o."id");
--> statement-breakpoint
UPDATE "wishlist_items" w SET "game_id" = n."id" FROM "games" o, "games" n WHERE o."norm_key" = 'mag raven' AND n."norm_key" = 'mag' AND w."game_id" = o."id" AND NOT EXISTS (SELECT 1 FROM "wishlist_items" x WHERE x."user_id" = w."user_id" AND x."game_id" = n."id");
--> statement-breakpoint
UPDATE "checklist_items" c SET "game_key" = 'mag' WHERE c."game_key" = 'mag raven' AND NOT EXISTS (SELECT 1 FROM "checklist_items" x WHERE x."user_id" = c."user_id" AND x."game_key" = 'mag');
--> statement-breakpoint
DELETE FROM "wishlist_items" w USING "games" o WHERE w."game_id" = o."id" AND o."norm_key" = 'mag raven' AND NOT EXISTS (SELECT 1 FROM "editions" e WHERE e."game_id" = o."id");
--> statement-breakpoint
DELETE FROM "games" o WHERE o."norm_key" = 'mag raven' AND NOT EXISTS (SELECT 1 FROM "editions" e WHERE e."game_id" = o."id");
--> statement-breakpoint
UPDATE "wishlist_items" w SET "game_id" = n."id" FROM "games" o, "games" n WHERE o."norm_key" = 'heavy rain crime scene' AND n."norm_key" = 'heavy rain' AND w."game_id" = o."id" AND NOT EXISTS (SELECT 1 FROM "wishlist_items" x WHERE x."user_id" = w."user_id" AND x."game_id" = n."id");
--> statement-breakpoint
UPDATE "checklist_items" c SET "game_key" = 'heavy rain' WHERE c."game_key" = 'heavy rain crime scene' AND NOT EXISTS (SELECT 1 FROM "checklist_items" x WHERE x."user_id" = c."user_id" AND x."game_key" = 'heavy rain');
--> statement-breakpoint
DELETE FROM "wishlist_items" w USING "games" o WHERE w."game_id" = o."id" AND o."norm_key" = 'heavy rain crime scene' AND NOT EXISTS (SELECT 1 FROM "editions" e WHERE e."game_id" = o."id");
--> statement-breakpoint
DELETE FROM "games" o WHERE o."norm_key" = 'heavy rain crime scene' AND NOT EXISTS (SELECT 1 FROM "editions" e WHERE e."game_id" = o."id");
--> statement-breakpoint
UPDATE "wishlist_items" w SET "game_id" = n."id" FROM "games" o, "games" n WHERE o."norm_key" = 'last of us the sights and sounds' AND n."norm_key" = 'the last of us' AND w."game_id" = o."id" AND NOT EXISTS (SELECT 1 FROM "wishlist_items" x WHERE x."user_id" = w."user_id" AND x."game_id" = n."id");
--> statement-breakpoint
UPDATE "checklist_items" c SET "game_key" = 'the last of us' WHERE c."game_key" = 'last of us the sights and sounds' AND NOT EXISTS (SELECT 1 FROM "checklist_items" x WHERE x."user_id" = c."user_id" AND x."game_key" = 'the last of us');
--> statement-breakpoint
DELETE FROM "wishlist_items" w USING "games" o WHERE w."game_id" = o."id" AND o."norm_key" = 'last of us the sights and sounds' AND NOT EXISTS (SELECT 1 FROM "editions" e WHERE e."game_id" = o."id");
--> statement-breakpoint
DELETE FROM "games" o WHERE o."norm_key" = 'last of us the sights and sounds' AND NOT EXISTS (SELECT 1 FROM "editions" e WHERE e."game_id" = o."id");
--> statement-breakpoint
UPDATE "wishlist_items" w SET "game_id" = n."id" FROM "games" o, "games" n WHERE o."norm_key" = 'killzone 3 hazmat' AND n."norm_key" = 'killzone 3' AND w."game_id" = o."id" AND NOT EXISTS (SELECT 1 FROM "wishlist_items" x WHERE x."user_id" = w."user_id" AND x."game_id" = n."id");
--> statement-breakpoint
UPDATE "checklist_items" c SET "game_key" = 'killzone 3' WHERE c."game_key" = 'killzone 3 hazmat' AND NOT EXISTS (SELECT 1 FROM "checklist_items" x WHERE x."user_id" = c."user_id" AND x."game_key" = 'killzone 3');
--> statement-breakpoint
DELETE FROM "wishlist_items" w USING "games" o WHERE w."game_id" = o."id" AND o."norm_key" = 'killzone 3 hazmat' AND NOT EXISTS (SELECT 1 FROM "editions" e WHERE e."game_id" = o."id");
--> statement-breakpoint
DELETE FROM "games" o WHERE o."norm_key" = 'killzone 3 hazmat' AND NOT EXISTS (SELECT 1 FROM "editions" e WHERE e."game_id" = o."id");
--> statement-breakpoint
UPDATE "wishlist_items" w SET "game_id" = n."id" FROM "games" o, "games" n WHERE o."norm_key" = 'littlebigplanet 2 littlebigprius' AND n."norm_key" = 'littlebigplanet 2' AND w."game_id" = o."id" AND NOT EXISTS (SELECT 1 FROM "wishlist_items" x WHERE x."user_id" = w."user_id" AND x."game_id" = n."id");
--> statement-breakpoint
UPDATE "checklist_items" c SET "game_key" = 'littlebigplanet 2' WHERE c."game_key" = 'littlebigplanet 2 littlebigprius' AND NOT EXISTS (SELECT 1 FROM "checklist_items" x WHERE x."user_id" = c."user_id" AND x."game_key" = 'littlebigplanet 2');
--> statement-breakpoint
DELETE FROM "wishlist_items" w USING "games" o WHERE w."game_id" = o."id" AND o."norm_key" = 'littlebigplanet 2 littlebigprius' AND NOT EXISTS (SELECT 1 FROM "editions" e WHERE e."game_id" = o."id");
--> statement-breakpoint
DELETE FROM "games" o WHERE o."norm_key" = 'littlebigplanet 2 littlebigprius' AND NOT EXISTS (SELECT 1 FROM "editions" e WHERE e."game_id" = o."id");
--> statement-breakpoint
UPDATE "wishlist_items" w SET "game_id" = n."id" FROM "games" o, "games" n WHERE o."norm_key" = 'beyond two souls concept art' AND n."norm_key" = 'beyond two souls' AND w."game_id" = o."id" AND NOT EXISTS (SELECT 1 FROM "wishlist_items" x WHERE x."user_id" = w."user_id" AND x."game_id" = n."id");
--> statement-breakpoint
UPDATE "checklist_items" c SET "game_key" = 'beyond two souls' WHERE c."game_key" = 'beyond two souls concept art' AND NOT EXISTS (SELECT 1 FROM "checklist_items" x WHERE x."user_id" = c."user_id" AND x."game_key" = 'beyond two souls');
--> statement-breakpoint
DELETE FROM "wishlist_items" w USING "games" o WHERE w."game_id" = o."id" AND o."norm_key" = 'beyond two souls concept art' AND NOT EXISTS (SELECT 1 FROM "editions" e WHERE e."game_id" = o."id");
--> statement-breakpoint
DELETE FROM "games" o WHERE o."norm_key" = 'beyond two souls concept art' AND NOT EXISTS (SELECT 1 FROM "editions" e WHERE e."game_id" = o."id");
--> statement-breakpoint
UPDATE "wishlist_items" w SET "game_id" = n."id" FROM "games" o, "games" n WHERE o."norm_key" = 'wonderbook book of spells diggs nightcrawler' AND n."norm_key" = 'wonderbook diggs nightcrawler' AND w."game_id" = o."id" AND NOT EXISTS (SELECT 1 FROM "wishlist_items" x WHERE x."user_id" = w."user_id" AND x."game_id" = n."id");
--> statement-breakpoint
UPDATE "checklist_items" c SET "game_key" = 'wonderbook diggs nightcrawler' WHERE c."game_key" = 'wonderbook book of spells diggs nightcrawler' AND NOT EXISTS (SELECT 1 FROM "checklist_items" x WHERE x."user_id" = c."user_id" AND x."game_key" = 'wonderbook diggs nightcrawler');
--> statement-breakpoint
DELETE FROM "wishlist_items" w USING "games" o WHERE w."game_id" = o."id" AND o."norm_key" = 'wonderbook book of spells diggs nightcrawler' AND NOT EXISTS (SELECT 1 FROM "editions" e WHERE e."game_id" = o."id");
--> statement-breakpoint
DELETE FROM "games" o WHERE o."norm_key" = 'wonderbook book of spells diggs nightcrawler' AND NOT EXISTS (SELECT 1 FROM "editions" e WHERE e."game_id" = o."id");
--> statement-breakpoint
UPDATE "wishlist_items" w SET "game_id" = n."id" FROM "games" o, "games" n WHERE o."norm_key" = 'unreal tournament 3 titan pack' AND n."norm_key" = 'unreal tournament iii' AND w."game_id" = o."id" AND NOT EXISTS (SELECT 1 FROM "wishlist_items" x WHERE x."user_id" = w."user_id" AND x."game_id" = n."id");
--> statement-breakpoint
UPDATE "checklist_items" c SET "game_key" = 'unreal tournament iii' WHERE c."game_key" = 'unreal tournament 3 titan pack' AND NOT EXISTS (SELECT 1 FROM "checklist_items" x WHERE x."user_id" = c."user_id" AND x."game_key" = 'unreal tournament iii');
--> statement-breakpoint
DELETE FROM "wishlist_items" w USING "games" o WHERE w."game_id" = o."id" AND o."norm_key" = 'unreal tournament 3 titan pack' AND NOT EXISTS (SELECT 1 FROM "editions" e WHERE e."game_id" = o."id");
--> statement-breakpoint
DELETE FROM "games" o WHERE o."norm_key" = 'unreal tournament 3 titan pack' AND NOT EXISTS (SELECT 1 FROM "editions" e WHERE e."game_id" = o."id");
--> statement-breakpoint
UPDATE "wishlist_items" w SET "game_id" = n."id" FROM "games" o, "games" n WHERE o."norm_key" = 'call of duty modern warfare 3 elite drops 13 18' AND n."norm_key" = 'call of duty modern warfare 3' AND w."game_id" = o."id" AND NOT EXISTS (SELECT 1 FROM "wishlist_items" x WHERE x."user_id" = w."user_id" AND x."game_id" = n."id");
--> statement-breakpoint
UPDATE "checklist_items" c SET "game_key" = 'call of duty modern warfare 3' WHERE c."game_key" = 'call of duty modern warfare 3 elite drops 13 18' AND NOT EXISTS (SELECT 1 FROM "checklist_items" x WHERE x."user_id" = c."user_id" AND x."game_key" = 'call of duty modern warfare 3');
--> statement-breakpoint
DELETE FROM "wishlist_items" w USING "games" o WHERE w."game_id" = o."id" AND o."norm_key" = 'call of duty modern warfare 3 elite drops 13 18' AND NOT EXISTS (SELECT 1 FROM "editions" e WHERE e."game_id" = o."id");
--> statement-breakpoint
DELETE FROM "games" o WHERE o."norm_key" = 'call of duty modern warfare 3 elite drops 13 18' AND NOT EXISTS (SELECT 1 FROM "editions" e WHERE e."game_id" = o."id");
--> statement-breakpoint
UPDATE "wishlist_items" w SET "game_id" = n."id" FROM "games" o, "games" n WHERE o."norm_key" = 'call of duty black ops 2' AND n."norm_key" = 'call of duty black ops ii' AND w."game_id" = o."id" AND NOT EXISTS (SELECT 1 FROM "wishlist_items" x WHERE x."user_id" = w."user_id" AND x."game_id" = n."id");
--> statement-breakpoint
UPDATE "checklist_items" c SET "game_key" = 'call of duty black ops ii' WHERE c."game_key" = 'call of duty black ops 2' AND NOT EXISTS (SELECT 1 FROM "checklist_items" x WHERE x."user_id" = c."user_id" AND x."game_key" = 'call of duty black ops ii');
--> statement-breakpoint
DELETE FROM "wishlist_items" w USING "games" o WHERE w."game_id" = o."id" AND o."norm_key" = 'call of duty black ops 2' AND NOT EXISTS (SELECT 1 FROM "editions" e WHERE e."game_id" = o."id");
--> statement-breakpoint
DELETE FROM "games" o WHERE o."norm_key" = 'call of duty black ops 2' AND NOT EXISTS (SELECT 1 FROM "editions" e WHERE e."game_id" = o."id");
--> statement-breakpoint
UPDATE "wishlist_items" w SET "game_id" = n."id" FROM "games" o, "games" n WHERE o."norm_key" = 'lightning returns final fantasy xiii japanese voice pack' AND n."norm_key" = 'lightning returns final fantasy xiii' AND w."game_id" = o."id" AND NOT EXISTS (SELECT 1 FROM "wishlist_items" x WHERE x."user_id" = w."user_id" AND x."game_id" = n."id");
--> statement-breakpoint
UPDATE "checklist_items" c SET "game_key" = 'lightning returns final fantasy xiii' WHERE c."game_key" = 'lightning returns final fantasy xiii japanese voice pack' AND NOT EXISTS (SELECT 1 FROM "checklist_items" x WHERE x."user_id" = c."user_id" AND x."game_key" = 'lightning returns final fantasy xiii');
--> statement-breakpoint
DELETE FROM "wishlist_items" w USING "games" o WHERE w."game_id" = o."id" AND o."norm_key" = 'lightning returns final fantasy xiii japanese voice pack' AND NOT EXISTS (SELECT 1 FROM "editions" e WHERE e."game_id" = o."id");
--> statement-breakpoint
DELETE FROM "games" o WHERE o."norm_key" = 'lightning returns final fantasy xiii japanese voice pack' AND NOT EXISTS (SELECT 1 FROM "editions" e WHERE e."game_id" = o."id");
--> statement-breakpoint
UPDATE "wishlist_items" w SET "game_id" = n."id" FROM "games" o, "games" n WHERE o."norm_key" = 'dark souls path of the dragon' AND n."norm_key" = 'dark souls' AND w."game_id" = o."id" AND NOT EXISTS (SELECT 1 FROM "wishlist_items" x WHERE x."user_id" = w."user_id" AND x."game_id" = n."id");
--> statement-breakpoint
UPDATE "checklist_items" c SET "game_key" = 'dark souls' WHERE c."game_key" = 'dark souls path of the dragon' AND NOT EXISTS (SELECT 1 FROM "checklist_items" x WHERE x."user_id" = c."user_id" AND x."game_key" = 'dark souls');
--> statement-breakpoint
DELETE FROM "wishlist_items" w USING "games" o WHERE w."game_id" = o."id" AND o."norm_key" = 'dark souls path of the dragon' AND NOT EXISTS (SELECT 1 FROM "editions" e WHERE e."game_id" = o."id");
--> statement-breakpoint
DELETE FROM "games" o WHERE o."norm_key" = 'dark souls path of the dragon' AND NOT EXISTS (SELECT 1 FROM "editions" e WHERE e."game_id" = o."id");
--> statement-breakpoint
UPDATE "wishlist_items" w SET "game_id" = n."id" FROM "games" o, "games" n WHERE o."norm_key" = 'king of fighters xiii the nests style kyo' AND n."norm_key" = 'the king of fighters xiii' AND w."game_id" = o."id" AND NOT EXISTS (SELECT 1 FROM "wishlist_items" x WHERE x."user_id" = w."user_id" AND x."game_id" = n."id");
--> statement-breakpoint
UPDATE "checklist_items" c SET "game_key" = 'the king of fighters xiii' WHERE c."game_key" = 'king of fighters xiii the nests style kyo' AND NOT EXISTS (SELECT 1 FROM "checklist_items" x WHERE x."user_id" = c."user_id" AND x."game_key" = 'the king of fighters xiii');
--> statement-breakpoint
DELETE FROM "wishlist_items" w USING "games" o WHERE w."game_id" = o."id" AND o."norm_key" = 'king of fighters xiii the nests style kyo' AND NOT EXISTS (SELECT 1 FROM "editions" e WHERE e."game_id" = o."id");
--> statement-breakpoint
DELETE FROM "games" o WHERE o."norm_key" = 'king of fighters xiii the nests style kyo' AND NOT EXISTS (SELECT 1 FROM "editions" e WHERE e."game_id" = o."id");
--> statement-breakpoint
UPDATE "wishlist_items" w SET "game_id" = n."id" FROM "games" o, "games" n WHERE o."norm_key" = 'rock band 3 loverboy working for the weekend' AND n."norm_key" = 'rock band 3' AND w."game_id" = o."id" AND NOT EXISTS (SELECT 1 FROM "wishlist_items" x WHERE x."user_id" = w."user_id" AND x."game_id" = n."id");
--> statement-breakpoint
UPDATE "checklist_items" c SET "game_key" = 'rock band 3' WHERE c."game_key" = 'rock band 3 loverboy working for the weekend' AND NOT EXISTS (SELECT 1 FROM "checklist_items" x WHERE x."user_id" = c."user_id" AND x."game_key" = 'rock band 3');
--> statement-breakpoint
DELETE FROM "wishlist_items" w USING "games" o WHERE w."game_id" = o."id" AND o."norm_key" = 'rock band 3 loverboy working for the weekend' AND NOT EXISTS (SELECT 1 FROM "editions" e WHERE e."game_id" = o."id");
--> statement-breakpoint
DELETE FROM "games" o WHERE o."norm_key" = 'rock band 3 loverboy working for the weekend' AND NOT EXISTS (SELECT 1 FROM "editions" e WHERE e."game_id" = o."id");
--> statement-breakpoint
UPDATE "wishlist_items" w SET "game_id" = n."id" FROM "games" o, "games" n WHERE o."norm_key" = 'tom clancy s ghost recon future soldier arctic strike' AND n."norm_key" = 'tom clancy s ghost recon future soldier' AND w."game_id" = o."id" AND NOT EXISTS (SELECT 1 FROM "wishlist_items" x WHERE x."user_id" = w."user_id" AND x."game_id" = n."id");
--> statement-breakpoint
UPDATE "checklist_items" c SET "game_key" = 'tom clancy s ghost recon future soldier' WHERE c."game_key" = 'tom clancy s ghost recon future soldier arctic strike' AND NOT EXISTS (SELECT 1 FROM "checklist_items" x WHERE x."user_id" = c."user_id" AND x."game_key" = 'tom clancy s ghost recon future soldier');
--> statement-breakpoint
DELETE FROM "wishlist_items" w USING "games" o WHERE w."game_id" = o."id" AND o."norm_key" = 'tom clancy s ghost recon future soldier arctic strike' AND NOT EXISTS (SELECT 1 FROM "editions" e WHERE e."game_id" = o."id");
--> statement-breakpoint
DELETE FROM "games" o WHERE o."norm_key" = 'tom clancy s ghost recon future soldier arctic strike' AND NOT EXISTS (SELECT 1 FROM "editions" e WHERE e."game_id" = o."id");
--> statement-breakpoint
UPDATE "wishlist_items" w SET "game_id" = n."id" FROM "games" o, "games" n WHERE o."norm_key" = 'yakuza 4 the men of yakuza 4' AND n."norm_key" = 'yakuza 4' AND w."game_id" = o."id" AND NOT EXISTS (SELECT 1 FROM "wishlist_items" x WHERE x."user_id" = w."user_id" AND x."game_id" = n."id");
--> statement-breakpoint
UPDATE "checklist_items" c SET "game_key" = 'yakuza 4' WHERE c."game_key" = 'yakuza 4 the men of yakuza 4' AND NOT EXISTS (SELECT 1 FROM "checklist_items" x WHERE x."user_id" = c."user_id" AND x."game_key" = 'yakuza 4');
--> statement-breakpoint
DELETE FROM "wishlist_items" w USING "games" o WHERE w."game_id" = o."id" AND o."norm_key" = 'yakuza 4 the men of yakuza 4' AND NOT EXISTS (SELECT 1 FROM "editions" e WHERE e."game_id" = o."id");
--> statement-breakpoint
DELETE FROM "games" o WHERE o."norm_key" = 'yakuza 4 the men of yakuza 4' AND NOT EXISTS (SELECT 1 FROM "editions" e WHERE e."game_id" = o."id");
--> statement-breakpoint
UPDATE "wishlist_items" w SET "game_id" = n."id" FROM "games" o, "games" n WHERE o."norm_key" = 'elder scrolls v the skyrim' AND n."norm_key" = 'the elder scrolls v skyrim' AND w."game_id" = o."id" AND NOT EXISTS (SELECT 1 FROM "wishlist_items" x WHERE x."user_id" = w."user_id" AND x."game_id" = n."id");
--> statement-breakpoint
UPDATE "checklist_items" c SET "game_key" = 'the elder scrolls v skyrim' WHERE c."game_key" = 'elder scrolls v the skyrim' AND NOT EXISTS (SELECT 1 FROM "checklist_items" x WHERE x."user_id" = c."user_id" AND x."game_key" = 'the elder scrolls v skyrim');
--> statement-breakpoint
DELETE FROM "wishlist_items" w USING "games" o WHERE w."game_id" = o."id" AND o."norm_key" = 'elder scrolls v the skyrim' AND NOT EXISTS (SELECT 1 FROM "editions" e WHERE e."game_id" = o."id");
--> statement-breakpoint
DELETE FROM "games" o WHERE o."norm_key" = 'elder scrolls v the skyrim' AND NOT EXISTS (SELECT 1 FROM "editions" e WHERE e."game_id" = o."id");
--> statement-breakpoint
UPDATE "wishlist_items" w SET "game_id" = n."id" FROM "games" o, "games" n WHERE o."norm_key" = 'hitman absolution crossed hands' AND n."norm_key" = 'hitman absolution' AND w."game_id" = o."id" AND NOT EXISTS (SELECT 1 FROM "wishlist_items" x WHERE x."user_id" = w."user_id" AND x."game_id" = n."id");
--> statement-breakpoint
UPDATE "checklist_items" c SET "game_key" = 'hitman absolution' WHERE c."game_key" = 'hitman absolution crossed hands' AND NOT EXISTS (SELECT 1 FROM "checklist_items" x WHERE x."user_id" = c."user_id" AND x."game_key" = 'hitman absolution');
--> statement-breakpoint
DELETE FROM "wishlist_items" w USING "games" o WHERE w."game_id" = o."id" AND o."norm_key" = 'hitman absolution crossed hands' AND NOT EXISTS (SELECT 1 FROM "editions" e WHERE e."game_id" = o."id");
--> statement-breakpoint
DELETE FROM "games" o WHERE o."norm_key" = 'hitman absolution crossed hands' AND NOT EXISTS (SELECT 1 FROM "editions" e WHERE e."game_id" = o."id");
--> statement-breakpoint
UPDATE "wishlist_items" w SET "game_id" = n."id" FROM "games" o, "games" n WHERE o."norm_key" = 'call of duty black ops ii zombies' AND n."norm_key" = 'call of duty black ops ii' AND w."game_id" = o."id" AND NOT EXISTS (SELECT 1 FROM "wishlist_items" x WHERE x."user_id" = w."user_id" AND x."game_id" = n."id");
--> statement-breakpoint
UPDATE "checklist_items" c SET "game_key" = 'call of duty black ops ii' WHERE c."game_key" = 'call of duty black ops ii zombies' AND NOT EXISTS (SELECT 1 FROM "checklist_items" x WHERE x."user_id" = c."user_id" AND x."game_key" = 'call of duty black ops ii');
--> statement-breakpoint
DELETE FROM "wishlist_items" w USING "games" o WHERE w."game_id" = o."id" AND o."norm_key" = 'call of duty black ops ii zombies' AND NOT EXISTS (SELECT 1 FROM "editions" e WHERE e."game_id" = o."id");
--> statement-breakpoint
DELETE FROM "games" o WHERE o."norm_key" = 'call of duty black ops ii zombies' AND NOT EXISTS (SELECT 1 FROM "editions" e WHERE e."game_id" = o."id");
--> statement-breakpoint
UPDATE "wishlist_items" w SET "game_id" = n."id" FROM "games" o, "games" n WHERE o."norm_key" = 'transformers rise of the dark spark grimlock' AND n."norm_key" = 'transformers rise of the dark spark' AND w."game_id" = o."id" AND NOT EXISTS (SELECT 1 FROM "wishlist_items" x WHERE x."user_id" = w."user_id" AND x."game_id" = n."id");
--> statement-breakpoint
UPDATE "checklist_items" c SET "game_key" = 'transformers rise of the dark spark' WHERE c."game_key" = 'transformers rise of the dark spark grimlock' AND NOT EXISTS (SELECT 1 FROM "checklist_items" x WHERE x."user_id" = c."user_id" AND x."game_key" = 'transformers rise of the dark spark');
--> statement-breakpoint
DELETE FROM "wishlist_items" w USING "games" o WHERE w."game_id" = o."id" AND o."norm_key" = 'transformers rise of the dark spark grimlock' AND NOT EXISTS (SELECT 1 FROM "editions" e WHERE e."game_id" = o."id");
--> statement-breakpoint
DELETE FROM "games" o WHERE o."norm_key" = 'transformers rise of the dark spark grimlock' AND NOT EXISTS (SELECT 1 FROM "editions" e WHERE e."game_id" = o."id");
