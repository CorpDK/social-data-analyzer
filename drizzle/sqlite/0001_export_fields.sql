ALTER TABLE `media` ADD `fbid` text;--> statement-breakpoint
ALTER TABLE `media` ADD `author_name` text;--> statement-breakpoint
ALTER TABLE `media` ADD `author_name_romanized` text;--> statement-breakpoint
ALTER TABLE `media` ADD `author_url` text;--> statement-breakpoint
ALTER TABLE `media` ADD `sponsored` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `media` ADD `caption` text;--> statement-breakpoint
ALTER TABLE `media` ADD `caption_translated` text;--> statement-breakpoint
ALTER TABLE `media` ADD `title` text;--> statement-breakpoint
ALTER TABLE `media` ADD `title_translated` text;--> statement-breakpoint
ALTER TABLE `media` ADD `translated_lang` text;--> statement-breakpoint
CREATE UNIQUE INDEX `media_fbid_uidx` ON `media` (`fbid`);--> statement-breakpoint
CREATE INDEX `media_sponsored_idx` ON `media` (`sponsored`);--> statement-breakpoint
CREATE TABLE `media_brand_partners` (
	`media_id` integer NOT NULL,
	`username` text NOT NULL,
	`name` text,
	`name_romanized` text,
	`url` text,
	`ordinal` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`media_id`, `username`),
	FOREIGN KEY (`media_id`) REFERENCES `media`(`id`) ON UPDATE no action ON DELETE cascade
);--> statement-breakpoint
CREATE INDEX `media_brand_partners_username_idx` ON `media_brand_partners` (`username`);--> statement-breakpoint
CREATE TABLE `media_hashtags` (
	`media_id` integer NOT NULL,
	`name` text NOT NULL,
	`name_translated` text,
	`ordinal` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`media_id`, `name`),
	FOREIGN KEY (`media_id`) REFERENCES `media`(`id`) ON UPDATE no action ON DELETE cascade
);--> statement-breakpoint
CREATE INDEX `media_hashtags_name_idx` ON `media_hashtags` (`name`);
