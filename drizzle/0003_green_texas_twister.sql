CREATE TABLE `bucket_group` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`parent_group_id` integer,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`parent_group_id`) REFERENCES `bucket_group`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `bucket_group_parent_group_idx` ON `bucket_group` (`parent_group_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `bucket_group_root_name_idx` ON `bucket_group` (`name`) WHERE "bucket_group"."parent_group_id" is null;--> statement-breakpoint
CREATE UNIQUE INDEX `bucket_group_parent_name_idx` ON `bucket_group` (`parent_group_id`,`name`) WHERE "bucket_group"."parent_group_id" is not null;--> statement-breakpoint
ALTER TABLE `bucket` ADD `group_id` integer REFERENCES bucket_group(id) ON DELETE set null;--> statement-breakpoint
CREATE INDEX `bucket_group_idx` ON `bucket` (`group_id`);
