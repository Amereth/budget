CREATE TABLE `benzine_transition` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`car_id` integer NOT NULL,
	`mileage` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`car_id`) REFERENCES `car`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `benzine_transition_car_idx` ON `benzine_transition` (`car_id`);--> statement-breakpoint
ALTER TABLE `car` ADD `lpg_installed_mileage` text;--> statement-breakpoint
ALTER TABLE `car` ADD `lpg_mode_benzine_share` text;