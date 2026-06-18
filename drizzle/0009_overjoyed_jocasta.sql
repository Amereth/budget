UPDATE `tx`
SET `category_id` = (
	SELECT MIN(`canonical`.`id`)
	FROM `tx_category` AS `canonical`
	JOIN `tx_category` AS `current`
		ON lower(`canonical`.`name`) = lower(`current`.`name`)
	WHERE `current`.`id` = `tx`.`category_id`
)
WHERE `category_id` IS NOT NULL;--> statement-breakpoint
DELETE FROM `tx_category`
WHERE `id` NOT IN (
	SELECT MIN(`id`)
	FROM `tx_category`
	GROUP BY lower(`name`)
);--> statement-breakpoint
DROP INDEX `tx_category_name_idx`;--> statement-breakpoint
CREATE UNIQUE INDEX `tx_category_name_idx` ON `tx_category` (lower("name"));--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_tx` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`kind` text NOT NULL,
	`bucket_id` integer NOT NULL,
	`asset_id` integer NOT NULL,
	`category_id` integer,
	`amount` text NOT NULL,
	`description` text,
	`occurred_on` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`bucket_id`) REFERENCES `bucket`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`asset_id`) REFERENCES `asset`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`category_id`) REFERENCES `tx_category`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO `__new_tx`("id", "kind", "bucket_id", "asset_id", "category_id", "amount", "description", "occurred_on", "created_at") SELECT "id", "kind", "bucket_id", "asset_id", "category_id", "amount", "description", "occurred_on", "created_at" FROM `tx`;--> statement-breakpoint
DROP TABLE `tx`;--> statement-breakpoint
ALTER TABLE `__new_tx` RENAME TO `tx`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `tx_bucket_idx` ON `tx` (`bucket_id`);--> statement-breakpoint
CREATE INDEX `tx_asset_idx` ON `tx` (`asset_id`);--> statement-breakpoint
CREATE INDEX `tx_category_idx` ON `tx` (`category_id`);--> statement-breakpoint
CREATE INDEX `tx_occurred_on_idx` ON `tx` (`occurred_on`);
