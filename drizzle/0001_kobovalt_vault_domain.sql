CREATE TABLE `vault_ledger` (
	`id` varchar(64) NOT NULL,
	`ledgerKey` varchar(191) NOT NULL,
	`userId` int NOT NULL,
	`mode` enum('sandbox','live') NOT NULL,
	`type` enum('topup','lock','maturity','withdrawal') NOT NULL,
	`amount` bigint unsigned NOT NULL,
	`currency` varchar(3) NOT NULL DEFAULT 'UGX',
	`createdAt` bigint unsigned NOT NULL,
	`status` varchar(32) NOT NULL,
	`reference` varchar(64) NOT NULL,
	`requestHash` varchar(64) NOT NULL,
	`phone` varchar(32),
	`vaultId` varchar(36),
	CONSTRAINT `vault_ledger_id` PRIMARY KEY(`id`),
	CONSTRAINT `vault_ledger_key` UNIQUE(`ledgerKey`),
	CONSTRAINT `vault_ledger_reference_mode` UNIQUE(`reference`,`mode`)
);
--> statement-breakpoint
CREATE TABLE `vault_settings` (
	`mode` enum('sandbox','live') NOT NULL,
	`accountName` varchar(120) NOT NULL,
	`phone` varchar(32) NOT NULL,
	`plans` json NOT NULL,
	CONSTRAINT `vault_settings_mode` PRIMARY KEY(`mode`)
);
--> statement-breakpoint
CREATE TABLE `vault_wallets` (
	`userId` int NOT NULL,
	`mode` enum('sandbox','live') NOT NULL,
	`fundingBalance` bigint unsigned NOT NULL DEFAULT 0,
	`payoutBalance` bigint unsigned NOT NULL DEFAULT 0,
	CONSTRAINT `vault_wallets_userId_mode_pk` PRIMARY KEY(`userId`,`mode`)
);
--> statement-breakpoint
CREATE TABLE `vaults` (
	`id` varchar(36) NOT NULL,
	`userId` int NOT NULL,
	`mode` enum('sandbox','live') NOT NULL,
	`days` int NOT NULL,
	`name` varchar(120) NOT NULL,
	`amount` bigint unsigned NOT NULL,
	`payout` bigint unsigned NOT NULL,
	`startTime` bigint unsigned NOT NULL,
	`unlockTime` bigint unsigned NOT NULL,
	`status` enum('active','completed') NOT NULL DEFAULT 'active',
	`completedAt` bigint unsigned,
	CONSTRAINT `vaults_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `vault_ledger` ADD CONSTRAINT `vault_ledger_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `vault_ledger` ADD CONSTRAINT `vault_ledger_vaultId_vaults_id_fk` FOREIGN KEY (`vaultId`) REFERENCES `vaults`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `vault_wallets` ADD CONSTRAINT `vault_wallets_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `vaults` ADD CONSTRAINT `vaults_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `vault_ledger_owner_mode` ON `vault_ledger` (`userId`,`mode`);--> statement-breakpoint
CREATE INDEX `vault_owner_mode` ON `vaults` (`userId`,`mode`);--> statement-breakpoint
CREATE INDEX `vault_maturity` ON `vaults` (`status`,`unlockTime`);