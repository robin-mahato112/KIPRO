CREATE TABLE `kp_roster_audit` (
	`id` text PRIMARY KEY NOT NULL,
	`entity_id` text NOT NULL,
	`action` text NOT NULL,
	`data` text NOT NULL,
	`actor_id` text NOT NULL,
	`actor_name` text NOT NULL,
	`at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_kp_roster_audit_at` ON `kp_roster_audit` (`at`);--> statement-breakpoint
CREATE TABLE `kp_roster_records` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`data` text NOT NULL,
	`member_id` text,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_kp_roster_records_kind` ON `kp_roster_records` (`kind`);--> statement-breakpoint
CREATE UNIQUE INDEX `idx_kp_roster_records_member` ON `kp_roster_records` (`member_id`);--> statement-breakpoint
CREATE TABLE `kp_roster_state` (
	`id` text PRIMARY KEY NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`mutation_id` text NOT NULL
);
