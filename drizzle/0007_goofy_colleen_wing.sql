ALTER TABLE `bucket` ADD `asset_id` integer REFERENCES asset(id);--> statement-breakpoint
INSERT INTO `asset` (`code`, `kind`, `network`, `decimals`)
SELECT 'USD', 'fiat', NULL, 2
WHERE NOT EXISTS (
	SELECT 1 FROM `asset` WHERE `code` = 'USD' AND `network` IS NULL
);--> statement-breakpoint
UPDATE `bucket`
SET `asset_id` = COALESCE(
	(SELECT `asset_id` FROM `tx` WHERE `tx`.`bucket_id` = `bucket`.`id` ORDER BY `id` LIMIT 1),
	(SELECT `from_asset_id` FROM `bucket_swap` WHERE `bucket_swap`.`from_bucket_id` = `bucket`.`id` ORDER BY `id` LIMIT 1),
	(SELECT `to_asset_id` FROM `bucket_swap` WHERE `bucket_swap`.`to_bucket_id` = `bucket`.`id` ORDER BY `id` LIMIT 1),
	(SELECT `id` FROM `asset` WHERE `code` = 'USD' AND `network` IS NULL ORDER BY `id` LIMIT 1)
)
WHERE `asset_id` IS NULL;--> statement-breakpoint
CREATE INDEX `bucket_asset_idx` ON `bucket` (`asset_id`);
