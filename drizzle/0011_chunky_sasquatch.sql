PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_bucket` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text,
	`kind` text DEFAULT 'other' NOT NULL,
	`group_id` integer,
	`owner_id` text,
	`asset_id` integer,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`group_id`) REFERENCES `bucket_group`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`owner_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`asset_id`) REFERENCES `asset`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO `__new_bucket`("id", "name", "kind", "group_id", "owner_id", "asset_id", "created_at") SELECT "id", "name", "kind", "group_id", "owner_id", "asset_id", "created_at" FROM `bucket`;--> statement-breakpoint
DROP TABLE `bucket`;--> statement-breakpoint
ALTER TABLE `__new_bucket` RENAME TO `bucket`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `bucket_name_idx` ON `bucket` (`name`);--> statement-breakpoint
CREATE INDEX `bucket_group_idx` ON `bucket` (`group_id`);--> statement-breakpoint
CREATE INDEX `bucket_owner_idx` ON `bucket` (`owner_id`);--> statement-breakpoint
CREATE INDEX `bucket_asset_idx` ON `bucket` (`asset_id`);