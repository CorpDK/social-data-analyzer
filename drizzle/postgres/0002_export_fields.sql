ALTER TABLE "media" ADD COLUMN "fbid" text;--> statement-breakpoint
ALTER TABLE "media" ADD COLUMN "author_name" text;--> statement-breakpoint
ALTER TABLE "media" ADD COLUMN "author_name_romanized" text;--> statement-breakpoint
ALTER TABLE "media" ADD COLUMN "author_url" text;--> statement-breakpoint
ALTER TABLE "media" ADD COLUMN "sponsored" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "media" ADD COLUMN "caption" text;--> statement-breakpoint
ALTER TABLE "media" ADD COLUMN "caption_translated" text;--> statement-breakpoint
ALTER TABLE "media" ADD COLUMN "title" text;--> statement-breakpoint
ALTER TABLE "media" ADD COLUMN "title_translated" text;--> statement-breakpoint
ALTER TABLE "media" ADD COLUMN "translated_lang" text;--> statement-breakpoint
CREATE UNIQUE INDEX "media_fbid_uidx" ON "media" USING btree ("fbid");--> statement-breakpoint
CREATE INDEX "media_sponsored_idx" ON "media" USING btree ("sponsored");--> statement-breakpoint
CREATE TABLE "media_brand_partners" (
	"media_id" integer NOT NULL,
	"username" text NOT NULL,
	"name" text,
	"name_romanized" text,
	"url" text,
	"ordinal" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "media_brand_partners_media_id_username_pk" PRIMARY KEY("media_id","username")
);--> statement-breakpoint
ALTER TABLE "media_brand_partners" ADD CONSTRAINT "media_brand_partners_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "media"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "media_brand_partners_username_idx" ON "media_brand_partners" USING btree ("username");--> statement-breakpoint
CREATE TABLE "media_hashtags" (
	"media_id" integer NOT NULL,
	"name" text NOT NULL,
	"name_translated" text,
	"ordinal" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "media_hashtags_media_id_name_pk" PRIMARY KEY("media_id","name")
);--> statement-breakpoint
ALTER TABLE "media_hashtags" ADD CONSTRAINT "media_hashtags_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "media"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "media_hashtags_name_idx" ON "media_hashtags" USING btree ("name");--> statement-breakpoint
DROP TABLE IF EXISTS "saved_items_search";--> statement-breakpoint
DROP TABLE IF EXISTS "liked_items_search";--> statement-breakpoint
CREATE TABLE "saved_items_search" (
  "item_id" integer PRIMARY KEY REFERENCES "saved"("media_id") ON DELETE CASCADE,
  "author_username" text,
  "shortcode" text,
  "media_key" text NOT NULL,
  "media_type" text NOT NULL,
  "collections" text NOT NULL DEFAULT '',
  "author_name" text,
  "author_name_romanized" text,
  "brand_partners" text NOT NULL DEFAULT '',
  "caption" text,
  "caption_translated" text,
  "title" text,
  "title_translated" text,
  "hashtags" text NOT NULL DEFAULT '',
  "hashtags_translated" text NOT NULL DEFAULT '',
  "search_vector" tsvector GENERATED ALWAYS AS (
    to_tsvector('simple',
      coalesce("author_username", '') || ' ' ||
      coalesce("shortcode", '') || ' ' ||
      "media_key" || ' ' || "media_type" || ' ' || "collections" || ' ' ||
      coalesce("author_name", '') || ' ' ||
      coalesce("author_name_romanized", '') || ' ' ||
      "brand_partners" || ' ' ||
      coalesce("caption", '') || ' ' ||
      coalesce("caption_translated", '') || ' ' ||
      coalesce("title", '') || ' ' ||
      coalesce("title_translated", '') || ' ' ||
      "hashtags" || ' ' || "hashtags_translated")
  ) STORED
);--> statement-breakpoint
CREATE INDEX "saved_items_search_vector_idx"
  ON "saved_items_search" USING gin ("search_vector");--> statement-breakpoint
CREATE TABLE "liked_items_search" (
  "item_id" integer PRIMARY KEY REFERENCES "liked"("media_id") ON DELETE CASCADE,
  "author_username" text,
  "shortcode" text,
  "media_key" text NOT NULL,
  "media_type" text NOT NULL,
  "source" text NOT NULL,
  "author_name" text,
  "author_name_romanized" text,
  "brand_partners" text NOT NULL DEFAULT '',
  "caption" text,
  "caption_translated" text,
  "title" text,
  "title_translated" text,
  "hashtags" text NOT NULL DEFAULT '',
  "hashtags_translated" text NOT NULL DEFAULT '',
  "search_vector" tsvector GENERATED ALWAYS AS (
    to_tsvector('simple',
      coalesce("author_username", '') || ' ' ||
      coalesce("shortcode", '') || ' ' ||
      "media_key" || ' ' || "media_type" || ' ' || "source" || ' ' ||
      coalesce("author_name", '') || ' ' ||
      coalesce("author_name_romanized", '') || ' ' ||
      "brand_partners" || ' ' ||
      coalesce("caption", '') || ' ' ||
      coalesce("caption_translated", '') || ' ' ||
      coalesce("title", '') || ' ' ||
      coalesce("title_translated", '') || ' ' ||
      "hashtags" || ' ' || "hashtags_translated")
  ) STORED
);--> statement-breakpoint
CREATE INDEX "liked_items_search_vector_idx"
  ON "liked_items_search" USING gin ("search_vector");
