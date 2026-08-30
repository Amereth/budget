CREATE TABLE `car_insurance` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`car_id` integer NOT NULL,
	`type` text NOT NULL,
	`starts_on` text,
	`ends_on` text,
	`original_filename` text,
	`storage_filename` text,
	`mime_type` text,
	`file_size` integer,
	`uploaded_at` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`car_id`) REFERENCES `car`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `car_insurance_car_type_idx` ON `car_insurance` (`car_id`,`type`);--> statement-breakpoint
CREATE INDEX `car_insurance_car_idx` ON `car_insurance` (`car_id`);--> statement-breakpoint
CREATE TABLE `car` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`model` text NOT NULL,
	`year` integer NOT NULL,
	`vin` text,
	`registration_number` text,
	`is_default` integer DEFAULT false NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `car_default_idx` ON `car` (`is_default`) WHERE "car"."is_default" = 1;--> statement-breakpoint
CREATE TABLE `refuel` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`car_id` integer NOT NULL,
	`fuel_type` text NOT NULL,
	`fuel_price` text NOT NULL,
	`currency` text NOT NULL,
	`occurred_at` text NOT NULL,
	`mileage` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`car_id`) REFERENCES `car`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `refuel_car_occurred_at_idx` ON `refuel` (`car_id`,`occurred_at`);