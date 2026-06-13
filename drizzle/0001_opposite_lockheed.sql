CREATE TABLE `asset` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`code` text NOT NULL,
	`kind` text NOT NULL,
	`network` text,
	`decimals` integer NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `asset_code_idx` ON `asset` (`code`);--> statement-breakpoint
CREATE INDEX `asset_code_network_idx` ON `asset` (`code`,`network`);--> statement-breakpoint
CREATE TABLE `bucket_transfer_label` (
	`bucket_transfer_id` integer NOT NULL,
	`label_id` integer NOT NULL,
	PRIMARY KEY(`bucket_transfer_id`, `label_id`),
	FOREIGN KEY (`bucket_transfer_id`) REFERENCES `bucket_transfer`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`label_id`) REFERENCES `label`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `bucket_transfer_label_label_idx` ON `bucket_transfer_label` (`label_id`);--> statement-breakpoint
CREATE TABLE `bucket_transfer` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`from_bucket_id` integer NOT NULL,
	`from_asset_id` integer NOT NULL,
	`from_amount` text NOT NULL,
	`to_bucket_id` integer NOT NULL,
	`to_asset_id` integer NOT NULL,
	`to_amount` text NOT NULL,
	`description` text NOT NULL,
	`occurred_on` text DEFAULT (date('now')) NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`from_bucket_id`) REFERENCES `bucket`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`from_asset_id`) REFERENCES `asset`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`to_bucket_id`) REFERENCES `bucket`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`to_asset_id`) REFERENCES `asset`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `bucket_transfer_from_bucket_idx` ON `bucket_transfer` (`from_bucket_id`);--> statement-breakpoint
CREATE INDEX `bucket_transfer_to_bucket_idx` ON `bucket_transfer` (`to_bucket_id`);--> statement-breakpoint
CREATE INDEX `bucket_transfer_from_asset_idx` ON `bucket_transfer` (`from_asset_id`);--> statement-breakpoint
CREATE INDEX `bucket_transfer_to_asset_idx` ON `bucket_transfer` (`to_asset_id`);--> statement-breakpoint
CREATE INDEX `bucket_transfer_occurred_on_idx` ON `bucket_transfer` (`occurred_on`);--> statement-breakpoint
CREATE TABLE `bucket` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`kind` text DEFAULT 'other' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `bucket_name_idx` ON `bucket` (`name`);--> statement-breakpoint
CREATE TABLE `label` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `label_name_idx` ON `label` (`name`);--> statement-breakpoint
CREATE TABLE `tx` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`kind` text NOT NULL,
	`bucket_id` integer NOT NULL,
	`asset_id` integer NOT NULL,
	`category_id` integer,
	`amount` text NOT NULL,
	`description` text NOT NULL,
	`occurred_on` text DEFAULT (date('now')) NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`bucket_id`) REFERENCES `bucket`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`asset_id`) REFERENCES `asset`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`category_id`) REFERENCES `tx_category`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `tx_bucket_idx` ON `tx` (`bucket_id`);--> statement-breakpoint
CREATE INDEX `tx_asset_idx` ON `tx` (`asset_id`);--> statement-breakpoint
CREATE INDEX `tx_category_idx` ON `tx` (`category_id`);--> statement-breakpoint
CREATE INDEX `tx_occurred_on_idx` ON `tx` (`occurred_on`);--> statement-breakpoint
CREATE TABLE `tx_category` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`kind` text DEFAULT 'both' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tx_category_name_idx` ON `tx_category` (`name`);--> statement-breakpoint
CREATE TABLE `tx_label` (
	`tx_id` integer NOT NULL,
	`label_id` integer NOT NULL,
	PRIMARY KEY(`tx_id`, `label_id`),
	FOREIGN KEY (`tx_id`) REFERENCES `tx`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`label_id`) REFERENCES `label`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `tx_label_label_idx` ON `tx_label` (`label_id`);--> statement-breakpoint
INSERT OR IGNORE INTO `bucket` (`name`, `kind`) VALUES ('Card', 'card');--> statement-breakpoint
INSERT INTO `asset` (`code`, `kind`, `network`, `decimals`) VALUES ('USD', 'fiat', NULL, 2);--> statement-breakpoint
INSERT OR IGNORE INTO `tx_category` (`name`, `kind`)
SELECT DISTINCT `category`, 'both'
FROM `transactions`
WHERE trim(`category`) <> '';--> statement-breakpoint
INSERT INTO `tx` (
	`description`,
	`kind`,
	`bucket_id`,
	`asset_id`,
	`category_id`,
	`amount`,
	`occurred_on`,
	`created_at`
)
SELECT
	`transactions`.`description`,
	`transactions`.`kind`,
	`bucket`.`id`,
	`asset`.`id`,
	`tx_category`.`id`,
	printf('%.2f', `transactions`.`amount_cents` / 100.0),
	`transactions`.`occurred_on`,
	`transactions`.`created_at`
FROM `transactions`
JOIN `bucket` ON `bucket`.`name` = 'Card'
JOIN `asset` ON `asset`.`code` = 'USD' AND `asset`.`network` IS NULL
LEFT JOIN `tx_category` ON `tx_category`.`name` = `transactions`.`category`;--> statement-breakpoint
DROP TABLE `transactions`;
