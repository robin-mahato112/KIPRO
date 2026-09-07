CREATE TABLE `kp_announcement_reads` (
	`announcement_id` text NOT NULL,
	`member_id` text NOT NULL,
	`read_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_kp_announcement_reads_unique` ON `kp_announcement_reads` (`announcement_id`,`member_id`);--> statement-breakpoint
CREATE INDEX `idx_kp_announcement_reads_member` ON `kp_announcement_reads` (`member_id`);--> statement-breakpoint
CREATE TABLE `kp_announcements` (
	`id` text PRIMARY KEY NOT NULL,
	`audience` text NOT NULL,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`image_key` text,
	`pinned` integer DEFAULT 0 NOT NULL,
	`require_ack` integer DEFAULT 0 NOT NULL,
	`expires_at` text,
	`author_id` text NOT NULL,
	`author_name` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_kp_announcements_created` ON `kp_announcements` (`created_at`);--> statement-breakpoint
CREATE TABLE `kp_staff_profiles` (
	`person_id` text PRIMARY KEY NOT NULL,
	`photo_key` text,
	`pin_salt` text,
	`pin_hash` text,
	`pin_failures` integer DEFAULT 0 NOT NULL,
	`pin_locked_until` text,
	`updated_at` text NOT NULL
);
