PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_maintenance_event` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`car_id` integer NOT NULL,
	`occurred_on` text NOT NULL,
	`total_spent` text,
	`currency` text NOT NULL,
	`description` text NOT NULL,
	`mileage` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`car_id`) REFERENCES `car`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_maintenance_event`("id", "car_id", "occurred_on", "total_spent", "currency", "description", "mileage", "created_at") SELECT "id", "car_id", "occurred_on", "total_spent", "currency", "description", "mileage", "created_at" FROM `maintenance_event`;--> statement-breakpoint
DROP TABLE `maintenance_event`;--> statement-breakpoint
ALTER TABLE `__new_maintenance_event` RENAME TO `maintenance_event`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `maintenance_event_car_occurred_on_idx` ON `maintenance_event` (`car_id`,`occurred_on`);