CREATE TABLE `exchange_rate` (
	`currency` text NOT NULL,
	`date` text NOT NULL,
	`rate` text NOT NULL,
	PRIMARY KEY(`currency`, `date`)
);
