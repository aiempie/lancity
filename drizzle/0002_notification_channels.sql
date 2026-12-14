ALTER TABLE `email_notification_logs` RENAME TO `notification_logs`;--> statement-breakpoint
CREATE TABLE `user_notification_accounts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`user_id` integer NOT NULL,
	`workspace_id` integer NOT NULL,
	`channel` text NOT NULL,
	`external_id` text(255),
	`lookup_value` text(255) NOT NULL,
	`checked_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_notification_accounts_user_id_workspace_id_channel_unique` ON `user_notification_accounts` (`user_id`,`workspace_id`,`channel`);--> statement-breakpoint
CREATE INDEX `user_notification_accounts_workspace_id_idx` ON `user_notification_accounts` (`workspace_id`);--> statement-breakpoint
CREATE TABLE `workspace_notification_channels` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`created_by_id` integer,
	`updated_by_id` integer,
	`workspace_id` integer NOT NULL,
	`channel` text NOT NULL,
	`credentials` text NOT NULL,
	`config` text DEFAULT '{}' NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`created_by_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`updated_by_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "workspace_notification_channels_config_json" CHECK(json_valid("workspace_notification_channels"."config"))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `workspace_notification_channels_workspace_id_channel_unique` ON `workspace_notification_channels` (`workspace_id`,`channel`);--> statement-breakpoint
CREATE INDEX `workspace_notification_channels_created_by_id_idx` ON `workspace_notification_channels` (`created_by_id`);--> statement-breakpoint
CREATE INDEX `workspace_notification_channels_updated_by_id_idx` ON `workspace_notification_channels` (`updated_by_id`);--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_notification_logs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`created_by_id` integer,
	`updated_by_id` integer,
	`entity_identifier` integer,
	`entity_name` text(255) NOT NULL,
	`data` text,
	`processed_at` integer,
	`sent_at` integer,
	`entity` text(200) NOT NULL,
	`old_value` text(300),
	`new_value` text(300),
	`receiver_id` integer NOT NULL,
	`triggered_by_id` integer NOT NULL,
	`channel` text DEFAULT 'email' NOT NULL,
	`deleted_at` integer,
	FOREIGN KEY (`created_by_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`updated_by_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`receiver_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`triggered_by_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "notification_logs_data_json" CHECK(json_valid("__new_notification_logs"."data") or "__new_notification_logs"."data" is null)
);
--> statement-breakpoint
INSERT INTO `__new_notification_logs`("id", "created_at", "updated_at", "created_by_id", "updated_by_id", "entity_identifier", "entity_name", "data", "processed_at", "sent_at", "entity", "old_value", "new_value", "receiver_id", "triggered_by_id", "channel", "deleted_at") SELECT "id", "created_at", "updated_at", "created_by_id", "updated_by_id", "entity_identifier", "entity_name", "data", "processed_at", "sent_at", "entity", "old_value", "new_value", "receiver_id", "triggered_by_id", 'email', "deleted_at" FROM `notification_logs`;--> statement-breakpoint
DROP TABLE `notification_logs`;--> statement-breakpoint
ALTER TABLE `__new_notification_logs` RENAME TO `notification_logs`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `notification_logs_created_by_id_idx` ON `notification_logs` (`created_by_id`);--> statement-breakpoint
CREATE INDEX `notification_logs_receiver_id_idx` ON `notification_logs` (`receiver_id`);--> statement-breakpoint
CREATE INDEX `notification_logs_triggered_by_id_idx` ON `notification_logs` (`triggered_by_id`);--> statement-breakpoint
CREATE INDEX `notification_logs_updated_by_id_idx` ON `notification_logs` (`updated_by_id`);--> statement-breakpoint
ALTER TABLE `user_notification_preferences` ADD `channel` text DEFAULT 'email' NOT NULL;--> statement-breakpoint
-- Keep one account-level row per user (the oldest, which the app read first) before the unique index.
DELETE FROM `user_notification_preferences` WHERE workspace_id IS NULL AND project_id IS NULL AND deleted_at IS NULL AND id NOT IN (SELECT min(id) FROM `user_notification_preferences` WHERE workspace_id IS NULL AND project_id IS NULL AND deleted_at IS NULL GROUP BY user_id, channel);--> statement-breakpoint
CREATE UNIQUE INDEX `user_notification_preferences_user_id_channel_unique` ON `user_notification_preferences` (`user_id`,`channel`) WHERE workspace_id is null and project_id is null and deleted_at is null;