CREATE TABLE `vault_payment_details` (
  `id` int NOT NULL, `mtnNumber` varchar(32) NOT NULL DEFAULT '', `mtnName` varchar(120) NOT NULL DEFAULT '',
  `airtelNumber` varchar(32) NOT NULL DEFAULT '', `airtelName` varchar(120) NOT NULL DEFAULT '', `instructions` text NOT NULL,
  CONSTRAINT `vault_payment_details_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `vault_money_requests` (
  `id` varchar(36) NOT NULL, `userId` int NOT NULL, `type` enum('deposit','withdrawal') NOT NULL, `mode` enum('sandbox','live') NOT NULL,
  `network` enum('mtn','airtel') NOT NULL, `amount` bigint unsigned NOT NULL, `phone` varchar(32) NOT NULL,
  `registeredName` varchar(120), `transactionId` varchar(100), `requestId` varchar(100) NOT NULL,
  `payoutTransactionId` varchar(100), `status` enum('pending','approved','rejected','paid') NOT NULL DEFAULT 'pending',
  `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP, `updatedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT `vault_money_requests_id` PRIMARY KEY(`id`),
  CONSTRAINT `vault_money_incoming_tx_unique` UNIQUE(`transactionId`),
  CONSTRAINT `vault_money_payout_tx_unique` UNIQUE(`payoutTransactionId`),
  CONSTRAINT `vault_money_user_request_unique` UNIQUE(`userId`,`type`,`requestId`),
  CONSTRAINT `vault_money_user_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`)
);
--> statement-breakpoint
CREATE INDEX `vault_money_status_type` ON `vault_money_requests` (`status`,`type`);
--> statement-breakpoint
CREATE INDEX `vault_money_user_created` ON `vault_money_requests` (`userId`,`createdAt`);
