CREATE TABLE `car_part_tag` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`normalized_name` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `car_part_tag_normalized_name_idx` ON `car_part_tag` (`normalized_name`);--> statement-breakpoint
ALTER TABLE `maintenance_event_part` ADD `tag_id` integer REFERENCES car_part_tag(id);--> statement-breakpoint
CREATE INDEX `maintenance_event_part_tag_idx` ON `maintenance_event_part` (`tag_id`);