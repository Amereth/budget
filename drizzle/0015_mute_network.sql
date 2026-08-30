PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_refuel` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`car_id` integer NOT NULL,
	`fuel_type` text NOT NULL,
	`fuel_price` text,
	`currency` text NOT NULL,
	`occurred_at` text NOT NULL,
	`mileage` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`car_id`) REFERENCES `car`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_refuel`("id", "car_id", "fuel_type", "fuel_price", "currency", "occurred_at", "mileage", "created_at") SELECT "id", "car_id", "fuel_type", "fuel_price", "currency", "occurred_at", "mileage", "created_at" FROM `refuel`;--> statement-breakpoint
DROP TABLE `refuel`;--> statement-breakpoint
ALTER TABLE `__new_refuel` RENAME TO `refuel`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `refuel_car_occurred_at_idx` ON `refuel` (`car_id`,`occurred_at`);