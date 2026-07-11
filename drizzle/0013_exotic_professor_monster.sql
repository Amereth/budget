CREATE TABLE `correction` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`bucket_id` integer NOT NULL,
	`asset_id` integer NOT NULL,
	`amount` text NOT NULL,
	`occurred_on` text DEFAULT (date('now')) NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`bucket_id`) REFERENCES `bucket`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`asset_id`) REFERENCES `asset`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `correction_bucket_idx` ON `correction` (`bucket_id`);--> statement-breakpoint
CREATE INDEX `correction_asset_idx` ON `correction` (`asset_id`);--> statement-breakpoint
CREATE INDEX `correction_occurred_on_idx` ON `correction` (`occurred_on`);