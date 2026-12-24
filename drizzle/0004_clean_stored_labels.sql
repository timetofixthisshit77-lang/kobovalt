-- Cleans labels written by earlier builds. Balances and record keys are unchanged.
UPDATE `vault_ledger` SET `status` = SUBSTRING_INDEX(`status`, '_', -1) WHERE `status` IN ('sandbox_locked', 'sandbox_credited');--> statement-breakpoint
UPDATE `vault_settings` SET `plans` = CAST(REPLACE(CAST(`plans` AS CHAR), '-day sandbox package', '-day savings vault') AS JSON);--> statement-breakpoint
UPDATE `vault_settings` SET `accountName` = 'KoboValt' WHERE `accountName` = 'KoboValt Sandbox';--> statement-breakpoint
UPDATE `vault_settings` SET `phone` = '' WHERE `phone` = '+256 700 000 000';
