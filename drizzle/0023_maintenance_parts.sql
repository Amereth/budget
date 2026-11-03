CREATE TABLE `car_part` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`normalized_name` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `car_part_normalized_name_idx` ON `car_part` (`normalized_name`);--> statement-breakpoint
CREATE TABLE `maintenance_event_part` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`maintenance_event_id` integer NOT NULL,
	`part_id` integer NOT NULL,
	`price` text,
	`description` text,
	FOREIGN KEY (`maintenance_event_id`) REFERENCES `maintenance_event`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`part_id`) REFERENCES `car_part`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `maintenance_event_part_event_part_idx` ON `maintenance_event_part` (`maintenance_event_id`,`part_id`);--> statement-breakpoint
CREATE INDEX `maintenance_event_part_part_idx` ON `maintenance_event_part` (`part_id`);