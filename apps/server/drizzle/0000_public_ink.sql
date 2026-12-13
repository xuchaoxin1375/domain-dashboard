CREATE TABLE `domains` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`provider` text NOT NULL,
	`name` text NOT NULL,
	`unicode_name` text,
	`tld` text NOT NULL,
	`status_raw` text NOT NULL,
	`status_norm` text NOT NULL,
	`lifecycle` text,
	`expires_at` integer,
	`renewal_at` integer,
	`auto_renew` integer DEFAULT false NOT NULL,
	`locked` integer DEFAULT false NOT NULL,
	`privacy` integer DEFAULT false NOT NULL,
	`nameservers_json` text DEFAULT '[]' NOT NULL,
	`flags_json` text DEFAULT '{}' NOT NULL,
	`raw_json` text DEFAULT '{}' NOT NULL,
	`last_synced_at` integer NOT NULL,
	`detail_synced_at` integer,
	`sync_error` text,
	FOREIGN KEY (`account_id`) REFERENCES `provider_accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `domains_name_unique` ON `domains` (`name`);--> statement-breakpoint
CREATE UNIQUE INDEX `domains_account_name_unique` ON `domains` (`account_id`,`name`);--> statement-breakpoint
CREATE INDEX `domains_status_norm_idx` ON `domains` (`status_norm`);--> statement-breakpoint
CREATE INDEX `domains_expires_at_idx` ON `domains` (`expires_at`);--> statement-breakpoint
CREATE INDEX `domains_provider_idx` ON `domains` (`provider`);--> statement-breakpoint
CREATE INDEX `domains_tld_idx` ON `domains` (`tld`);--> statement-breakpoint
CREATE TABLE `operation_items` (
	`id` text PRIMARY KEY NOT NULL,
	`operation_id` text NOT NULL,
	`domain_id` text,
	`status` text NOT NULL,
	`before_json` text DEFAULT '{}' NOT NULL,
	`after_json` text DEFAULT '{}' NOT NULL,
	`error` text,
	`attempts` integer DEFAULT 0 NOT NULL,
	`provider_request_id` text,
	FOREIGN KEY (`operation_id`) REFERENCES `operations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`domain_id`) REFERENCES `domains`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `operations` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text,
	`action` text NOT NULL,
	`status` text NOT NULL,
	`before_json` text DEFAULT '{}' NOT NULL,
	`after_json` text DEFAULT '{}' NOT NULL,
	`idempotency_key` text,
	`request_id` text,
	`created_at` integer NOT NULL,
	`finished_at` integer,
	FOREIGN KEY (`account_id`) REFERENCES `provider_accounts`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `provider_accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`provider` text NOT NULL,
	`label` text NOT NULL,
	`mode` text NOT NULL,
	`credentials_ciphertext` text,
	`capabilities_json` text DEFAULT '{}' NOT NULL,
	`status` text DEFAULT 'unknown' NOT NULL,
	`last_checked_at` integer,
	`last_list_sync_at` integer,
	`last_detail_sync_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text DEFAULT 'local' NOT NULL,
	`data` text NOT NULL,
	`expires_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sync_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`kind` text NOT NULL,
	`status` text NOT NULL,
	`started_at` integer NOT NULL,
	`finished_at` integer,
	`counts_json` text DEFAULT '{}' NOT NULL,
	`cursor` text,
	`error` text,
	FOREIGN KEY (`account_id`) REFERENCES `provider_accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
