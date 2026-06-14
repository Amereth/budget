DROP INDEX `bucket_transfer_label_label_idx`;--> statement-breakpoint
DROP INDEX `bucket_transfer_from_bucket_idx`;--> statement-breakpoint
DROP INDEX `bucket_transfer_to_bucket_idx`;--> statement-breakpoint
DROP INDEX `bucket_transfer_from_asset_idx`;--> statement-breakpoint
DROP INDEX `bucket_transfer_to_asset_idx`;--> statement-breakpoint
DROP INDEX `bucket_transfer_occurred_on_idx`;--> statement-breakpoint
ALTER TABLE `bucket_transfer` RENAME TO `bucket_swap`;--> statement-breakpoint
ALTER TABLE `bucket_transfer_label` RENAME TO `bucket_swap_label`;--> statement-breakpoint
ALTER TABLE `bucket_swap_label` RENAME COLUMN `bucket_transfer_id` TO `bucket_swap_id`;--> statement-breakpoint
CREATE INDEX `bucket_swap_label_label_idx` ON `bucket_swap_label` (`label_id`);--> statement-breakpoint
CREATE INDEX `bucket_swap_from_bucket_idx` ON `bucket_swap` (`from_bucket_id`);--> statement-breakpoint
CREATE INDEX `bucket_swap_to_bucket_idx` ON `bucket_swap` (`to_bucket_id`);--> statement-breakpoint
CREATE INDEX `bucket_swap_from_asset_idx` ON `bucket_swap` (`from_asset_id`);--> statement-breakpoint
CREATE INDEX `bucket_swap_to_asset_idx` ON `bucket_swap` (`to_asset_id`);--> statement-breakpoint
CREATE INDEX `bucket_swap_occurred_on_idx` ON `bucket_swap` (`occurred_on`);
