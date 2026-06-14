WITH `ledger` AS (
	SELECT
		`bucket_id`,
		`asset_id`,
		SUM(
			CASE `kind`
				WHEN 'income' THEN CAST(`amount` AS real)
				ELSE -CAST(`amount` AS real)
			END
		) AS `amount`
	FROM `tx`
	GROUP BY `bucket_id`, `asset_id`
	UNION ALL
	SELECT
		`from_bucket_id` AS `bucket_id`,
		`from_asset_id` AS `asset_id`,
		-SUM(CAST(`from_amount` AS real)) AS `amount`
	FROM `bucket_swap`
	GROUP BY `from_bucket_id`, `from_asset_id`
	UNION ALL
	SELECT
		`to_bucket_id` AS `bucket_id`,
		`to_asset_id` AS `asset_id`,
		SUM(CAST(`to_amount` AS real)) AS `amount`
	FROM `bucket_swap`
	GROUP BY `to_bucket_id`, `to_asset_id`
),
`totals` AS (
	SELECT `bucket_id`, `asset_id`, SUM(`amount`) AS `amount`
	FROM `ledger`
	GROUP BY `bucket_id`, `asset_id`
),
`preferred` AS (
	SELECT `bucket_id`, `asset_id`
	FROM (
		SELECT
			`bucket_id`,
			`asset_id`,
			`amount`,
			ROW_NUMBER() OVER (
				PARTITION BY `bucket_id`
				ORDER BY ABS(`amount`) DESC, `asset_id`
			) AS `rank`
		FROM `totals`
		WHERE ABS(`amount`) > 0.0000001
	)
	WHERE `rank` = 1
)
UPDATE `bucket`
SET `asset_id` = (
	SELECT `preferred`.`asset_id`
	FROM `preferred`
	WHERE `preferred`.`bucket_id` = `bucket`.`id`
)
WHERE EXISTS (
	SELECT 1
	FROM `preferred`
	WHERE `preferred`.`bucket_id` = `bucket`.`id`
)
AND ABS(COALESCE((
	SELECT `totals`.`amount`
	FROM `totals`
	WHERE `totals`.`bucket_id` = `bucket`.`id`
	AND `totals`.`asset_id` = `bucket`.`asset_id`
), 0)) <= 0.0000001;
