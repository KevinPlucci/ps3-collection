CREATE TYPE "public"."auth_token_kind" AS ENUM('confirmar', 'recuperar', 'oauth');--> statement-breakpoint
CREATE TYPE "public"."condition_t" AS ENUM('sellado', 'completo', 'sin_manual', 'solo_disco');--> statement-breakpoint
CREATE TYPE "public"."region_t" AS ENUM('NTSC-U', 'PAL', 'NTSC-J', 'NTSC-A', 'NTSC-K');--> statement-breakpoint
CREATE TABLE "auth_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" "auth_token_kind" NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "auth_tokens_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "barcode_links" (
	"user_id" uuid NOT NULL,
	"ean" text NOT NULL,
	"edition_id" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"cover_url" text,
	"variante" text,
	CONSTRAINT "barcode_links_user_id_ean_pk" PRIMARY KEY("user_id","ean"),
	CONSTRAINT "barcode_ean_digitos" CHECK ("barcode_links"."ean" ~ '^[0-9]{8,14}$'),
	CONSTRAINT "barcode_cover_url_https" CHECK (cover_url is null or (char_length(cover_url) <= 500 and cover_url ~ '^https://[^[:space:]"''<>]+$')),
	CONSTRAINT "barcode_variante_conocida" CHECK ("barcode_links"."variante" is null or "barcode_links"."variante" in ('Platinum', 'Greatest Hits', 'Essentials', 'The Best'))
);
--> statement-breakpoint
CREATE TABLE "checklist_items" (
	"user_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"game_key" text NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"category" text,
	"done" boolean DEFAULT false NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"detail" text,
	"icon_url" text,
	"hidden" boolean DEFAULT false NOT NULL,
	CONSTRAINT "checklist_items_user_id_id_pk" PRIMARY KEY("user_id","id"),
	CONSTRAINT "checklist_items_kind_check" CHECK ("checklist_items"."kind" in ('trophy', 'progress')),
	CONSTRAINT "checklist_items_title_check" CHECK (char_length("checklist_items"."title") between 1 and 300),
	CONSTRAINT "checklist_game_key_largo" CHECK (char_length("checklist_items"."game_key") between 1 and 200),
	CONSTRAINT "checklist_category_largo" CHECK ("checklist_items"."category" is null or char_length("checklist_items"."category") <= 30),
	CONSTRAINT "checklist_detail_largo" CHECK ("checklist_items"."detail" is null or char_length("checklist_items"."detail") <= 1000),
	CONSTRAINT "checklist_icon_url_https" CHECK (icon_url is null or (char_length(icon_url) <= 1000 and icon_url ~ '^https://[^[:space:]"''<>]+$'))
);
--> statement-breakpoint
CREATE TABLE "collection_items" (
	"user_id" uuid NOT NULL,
	"edition_id" bigint NOT NULL,
	"condition" "condition_t" DEFAULT 'completo' NOT NULL,
	"price_paid" numeric(10, 2),
	"acquired_on" date,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "collection_items_user_id_edition_id_pk" PRIMARY KEY("user_id","edition_id")
);
--> statement-breakpoint
CREATE TABLE "edition_prices" (
	"edition_id" bigint NOT NULL,
	"source" text DEFAULT 'pricecharting' NOT NULL,
	"loose_price" numeric(10, 2),
	"cib_price" numeric(10, 2),
	"new_price" numeric(10, 2),
	"currency" char(3) DEFAULT 'USD' NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "edition_prices_edition_id_fetched_at_pk" PRIMARY KEY("edition_id","fetched_at")
);
--> statement-breakpoint
CREATE TABLE "editions" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "editions_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"game_id" bigint NOT NULL,
	"serial_code" text NOT NULL,
	"full_title" text,
	"region" "region_t" NOT NULL,
	"release_year" smallint,
	"cover_url" text,
	"barcode_ean" text,
	CONSTRAINT "editions_serial_code_unique" UNIQUE("serial_code"),
	CONSTRAINT "editions_release_year_check" CHECK ("editions"."release_year" between 2006 and 2030)
);
--> statement-breakpoint
CREATE TABLE "game_playtime" (
	"user_id" uuid NOT NULL,
	"game_key" text NOT NULL,
	"minutes" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "game_playtime_user_id_game_key_pk" PRIMARY KEY("user_id","game_key"),
	CONSTRAINT "game_playtime_minutes_check" CHECK ("game_playtime"."minutes" >= 0 and "game_playtime"."minutes" <= 5256000)
);
--> statement-breakpoint
CREATE TABLE "games" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "games_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"title" text NOT NULL,
	"norm_key" text NOT NULL,
	CONSTRAINT "games_norm_key_unique" UNIQUE("norm_key")
);
--> statement-breakpoint
CREATE TABLE "psn_progress" (
	"user_id" uuid NOT NULL,
	"game_key" text NOT NULL,
	"progress" smallint DEFAULT 0 NOT NULL,
	"earned" smallint,
	"total" smallint,
	"psn_title" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_trophy_at" timestamp with time zone,
	CONSTRAINT "psn_progress_user_id_game_key_pk" PRIMARY KEY("user_id","game_key"),
	CONSTRAINT "psn_progress_progress_check" CHECK ("psn_progress"."progress" between 0 and 100),
	CONSTRAINT "psn_game_key_largo" CHECK (char_length("psn_progress"."game_key") between 1 and 200),
	CONSTRAINT "psn_title_largo" CHECK ("psn_progress"."psn_title" is null or char_length("psn_progress"."psn_title") <= 300),
	CONSTRAINT "psn_trofeos_rango" CHECK (("psn_progress"."earned" is null or "psn_progress"."earned" >= 0) and ("psn_progress"."total" is null or "psn_progress"."total" >= 0) and ("psn_progress"."earned" is null or "psn_progress"."total" is null or "psn_progress"."earned" <= "psn_progress"."total"))
);
--> statement-breakpoint
CREATE TABLE "refresh_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "refresh_tokens_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"password_hash" text,
	"first_name" text,
	"last_name" text,
	"psn_npsso" text,
	"google_sub" text,
	"email_confirmed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email"),
	CONSTRAINT "users_google_sub_unique" UNIQUE("google_sub"),
	CONSTRAINT "users_email_formato" CHECK ("users"."email" = lower("users"."email") and char_length("users"."email") between 3 and 254),
	CONSTRAINT "users_nombre_largo" CHECK (("users"."first_name" is null or char_length("users"."first_name") <= 60) and ("users"."last_name" is null or char_length("users"."last_name") <= 60)),
	CONSTRAINT "users_npsso_formato" CHECK ("users"."psn_npsso" is null or "users"."psn_npsso" ~ '^[A-Za-z0-9]{64}$')
);
--> statement-breakpoint
CREATE TABLE "wishlist_items" (
	"user_id" uuid NOT NULL,
	"game_id" bigint NOT NULL,
	"preferred_region" "region_t",
	"max_price" numeric(10, 2),
	"priority" smallint DEFAULT 3 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"edition_id" bigint,
	CONSTRAINT "wishlist_items_user_id_game_id_pk" PRIMARY KEY("user_id","game_id"),
	CONSTRAINT "wishlist_items_priority_check" CHECK ("wishlist_items"."priority" between 1 and 5),
	CONSTRAINT "wishlist_max_price_rango" CHECK ("wishlist_items"."max_price" is null or ("wishlist_items"."max_price" > 0 and "wishlist_items"."max_price" <= 99999))
);
--> statement-breakpoint
ALTER TABLE "auth_tokens" ADD CONSTRAINT "auth_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "barcode_links" ADD CONSTRAINT "barcode_links_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "barcode_links" ADD CONSTRAINT "barcode_links_edition_id_editions_id_fk" FOREIGN KEY ("edition_id") REFERENCES "public"."editions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "checklist_items" ADD CONSTRAINT "checklist_items_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collection_items" ADD CONSTRAINT "collection_items_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collection_items" ADD CONSTRAINT "collection_items_edition_id_editions_id_fk" FOREIGN KEY ("edition_id") REFERENCES "public"."editions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "edition_prices" ADD CONSTRAINT "edition_prices_edition_id_editions_id_fk" FOREIGN KEY ("edition_id") REFERENCES "public"."editions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "editions" ADD CONSTRAINT "editions_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_playtime" ADD CONSTRAINT "game_playtime_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "psn_progress" ADD CONSTRAINT "psn_progress_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wishlist_items" ADD CONSTRAINT "wishlist_items_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wishlist_items" ADD CONSTRAINT "wishlist_items_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wishlist_items" ADD CONSTRAINT "wishlist_items_edition_id_editions_id_fk" FOREIGN KEY ("edition_id") REFERENCES "public"."editions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "auth_tokens_user_idx" ON "auth_tokens" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "barcode_links_edition_idx" ON "barcode_links" USING btree ("edition_id");--> statement-breakpoint
CREATE INDEX "checklist_items_game_idx" ON "checklist_items" USING btree ("user_id","game_key");--> statement-breakpoint
CREATE INDEX "collection_items_edition_idx" ON "collection_items" USING btree ("edition_id");--> statement-breakpoint
CREATE INDEX "editions_game_id_idx" ON "editions" USING btree ("game_id");--> statement-breakpoint
CREATE INDEX "editions_barcode_idx" ON "editions" USING btree ("barcode_ean") WHERE "editions"."barcode_ean" is not null;--> statement-breakpoint
CREATE INDEX "refresh_tokens_user_idx" ON "refresh_tokens" USING btree ("user_id");