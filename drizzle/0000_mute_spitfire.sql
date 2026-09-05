CREATE TABLE `kp_history` (
	`id` text PRIMARY KEY NOT NULL,
	`record_id` text NOT NULL,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`action` text NOT NULL,
	`data` text NOT NULL,
	`archived` integer NOT NULL,
	`record_version` integer NOT NULL,
	`actor_id` text NOT NULL,
	`actor_name` text NOT NULL,
	`at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_kp_history_record_at` ON `kp_history` (`record_id`,`at`);--> statement-breakpoint
CREATE INDEX `idx_kp_history_at` ON `kp_history` (`at`);--> statement-breakpoint
CREATE TABLE `kp_members` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`name` text NOT NULL,
	`role` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`joined_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `kp_records` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`data` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`archived` integer DEFAULT 0 NOT NULL,
	`updated_at` text NOT NULL,
	`updated_by` text NOT NULL,
	`mutation_id` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_kp_records_kind_archived` ON `kp_records` (`kind`,`archived`);--> statement-breakpoint
CREATE TABLE `kp_settings` (
	`id` text PRIMARY KEY NOT NULL,
	`data` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL
);
