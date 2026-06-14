CREATE TABLE `bucket_tag` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `bucket_tag_name_idx` ON `bucket_tag` (`name`);--> statement-breakpoint
CREATE TABLE `bucket_tag_assignment` (
	`bucket_id` integer NOT NULL,
	`tag_id` integer NOT NULL,
	PRIMARY KEY(`bucket_id`, `tag_id`),
	FOREIGN KEY (`bucket_id`) REFERENCES `bucket`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`tag_id`) REFERENCES `bucket_tag`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `bucket_tag_assignment_tag_idx` ON `bucket_tag_assignment` (`tag_id`);
