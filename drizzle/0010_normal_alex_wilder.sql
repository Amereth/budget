ALTER TABLE `bucket` ADD `owner_id` text REFERENCES user(id) ON DELETE set null;--> statement-breakpoint
CREATE INDEX `bucket_owner_idx` ON `bucket` (`owner_id`);
