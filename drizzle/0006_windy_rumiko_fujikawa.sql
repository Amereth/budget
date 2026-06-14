DROP INDEX `bucket_name_idx`;--> statement-breakpoint
CREATE INDEX `bucket_name_idx` ON `bucket` (`name`);