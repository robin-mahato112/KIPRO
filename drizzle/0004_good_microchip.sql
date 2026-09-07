CREATE TABLE `kp_invoices` (
	`id` text PRIMARY KEY NOT NULL,
	`file_key` text NOT NULL,
	`filename` text NOT NULL,
	`mime` text NOT NULL,
	`file_hash` text NOT NULL,
	`data` text NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`supplier_key` text,
	`number_key` text,
	`mutation_id` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_invoice_hash` ON `kp_invoices` (`file_hash`);--> statement-breakpoint
CREATE UNIQUE INDEX `idx_invoice_supplier_number` ON `kp_invoices` (`supplier_key`,`number_key`);