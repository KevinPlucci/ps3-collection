CREATE TYPE "public"."user_role" AS ENUM('usuario', 'admin');--> statement-breakpoint
CREATE TABLE "admin_log" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "admin_log_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"admin_id" uuid,
	"action" text NOT NULL,
	"target" text NOT NULL,
	"detail" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "forum_posts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"game_key" text NOT NULL,
	"parent_id" uuid,
	"rating" smallint,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"edited_at" timestamp with time zone,
	"hidden_at" timestamp with time zone,
	CONSTRAINT "forum_posts_puntaje" CHECK (("forum_posts"."parent_id" is null and "forum_posts"."rating" is not null and "forum_posts"."rating" between 1 and 10) or ("forum_posts"."parent_id" is not null and "forum_posts"."rating" is null)),
	CONSTRAINT "forum_posts_largo" CHECK (char_length("forum_posts"."body") between 1 and 4000),
	CONSTRAINT "forum_posts_game_key_largo" CHECK (char_length("forum_posts"."game_key") between 1 and 200)
);
--> statement-breakpoint
CREATE TABLE "forum_reports" (
	"user_id" uuid NOT NULL,
	"post_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "forum_reports_user_id_post_id_pk" PRIMARY KEY("user_id","post_id"),
	CONSTRAINT "forum_reports_motivo_largo" CHECK (char_length("forum_reports"."reason") between 1 and 300)
);
--> statement-breakpoint
ALTER TABLE "editions" ADD COLUMN "edited_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "editions" ADD COLUMN "removed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "edited_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "role" "user_role" DEFAULT 'usuario' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "suspended_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "share_token" text;--> statement-breakpoint
ALTER TABLE "admin_log" ADD CONSTRAINT "admin_log_admin_id_users_id_fk" FOREIGN KEY ("admin_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "forum_posts" ADD CONSTRAINT "forum_posts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "forum_posts" ADD CONSTRAINT "forum_posts_parent_id_forum_posts_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."forum_posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "forum_reports" ADD CONSTRAINT "forum_reports_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "forum_reports" ADD CONSTRAINT "forum_reports_post_id_forum_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."forum_posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "admin_log_fecha_idx" ON "admin_log" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "forum_posts_una_resena" ON "forum_posts" USING btree ("user_id","game_key") WHERE "forum_posts"."parent_id" is null;--> statement-breakpoint
CREATE INDEX "forum_posts_juego_idx" ON "forum_posts" USING btree ("game_key","created_at");--> statement-breakpoint
CREATE INDEX "forum_posts_parent_idx" ON "forum_posts" USING btree ("parent_id");--> statement-breakpoint
CREATE INDEX "forum_posts_fecha_idx" ON "forum_posts" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "forum_reports_post_idx" ON "forum_reports" USING btree ("post_id");--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_share_token_unique" UNIQUE("share_token");--> statement-breakpoint
ALTER TABLE "collection_items" ADD CONSTRAINT "collection_notes_largo" CHECK ("collection_items"."notes" is null or char_length("collection_items"."notes") <= 500) NOT VALID;