CREATE TABLE `maintenance_event` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`car_id` integer NOT NULL,
	`occurred_on` text NOT NULL,
	`total_spent` text NOT NULL,
	`currency` text NOT NULL,
	`description` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`car_id`) REFERENCES `car`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `maintenance_event_car_occurred_on_idx` ON `maintenance_event` (`car_id`,`occurred_on`);