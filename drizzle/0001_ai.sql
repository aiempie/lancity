CREATE TABLE `ai_agent_mcp_servers` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`agent_id` integer NOT NULL,
	`server_id` integer NOT NULL,
	`tools` text DEFAULT '{"all":true,"names":[]}' NOT NULL,
	FOREIGN KEY (`agent_id`) REFERENCES `ai_agents`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`server_id`) REFERENCES `ai_mcp_servers`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "ai_agent_mcp_servers_tools_json" CHECK(json_valid("ai_agent_mcp_servers"."tools"))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ai_agent_mcp_servers_agent_id_server_id_unique` ON `ai_agent_mcp_servers` (`agent_id`,`server_id`);--> statement-breakpoint
CREATE TABLE `ai_agent_models` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`agent_id` integer NOT NULL,
	`model_id` integer NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`agent_id`) REFERENCES `ai_agents`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`model_id`) REFERENCES `ai_models`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ai_agent_models_agent_id_model_id_unique` ON `ai_agent_models` (`agent_id`,`model_id`);--> statement-breakpoint
CREATE TABLE `ai_agent_skills` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`agent_id` integer NOT NULL,
	`skill_id` integer NOT NULL,
	FOREIGN KEY (`agent_id`) REFERENCES `ai_agents`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`skill_id`) REFERENCES `ai_skills`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ai_agent_skills_agent_id_skill_id_unique` ON `ai_agent_skills` (`agent_id`,`skill_id`);--> statement-breakpoint
CREATE TABLE `ai_agents` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`created_by_id` integer,
	`updated_by_id` integer,
	`name` text(255) NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`system_prompt` text DEFAULT '' NOT NULL,
	`temperature` real,
	`max_output_tokens` integer,
	`functions` text DEFAULT '[]' NOT NULL,
	`image_model_id` integer,
	`is_active` integer DEFAULT true NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`created_by_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`updated_by_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`image_model_id`) REFERENCES `ai_models`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `ai_chat_files` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`user_id` integer NOT NULL,
	`workspace_id` integer NOT NULL,
	`chat_id` integer,
	`key` text(255) NOT NULL,
	`name` text(255) NOT NULL,
	`media_type` text(100) NOT NULL,
	`size` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`chat_id`) REFERENCES `ai_chats`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `ai_chat_files_chat_id` ON `ai_chat_files` (`chat_id`);--> statement-breakpoint
CREATE INDEX `ai_chat_files_user_id` ON `ai_chat_files` (`user_id`);--> statement-breakpoint
CREATE TABLE `ai_chat_messages` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`chat_id` integer NOT NULL,
	`message_id` text(100) NOT NULL,
	`parent_message_id` text(100),
	`role` text(20) NOT NULL,
	`message` text NOT NULL,
	FOREIGN KEY (`chat_id`) REFERENCES `ai_chats`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "ai_chat_messages_message_json" CHECK(json_valid("ai_chat_messages"."message"))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ai_chat_messages_chat_message_unique` ON `ai_chat_messages` (`chat_id`,`message_id`);--> statement-breakpoint
CREATE INDEX `ai_chat_messages_chat_parent` ON `ai_chat_messages` (`chat_id`,`parent_message_id`);--> statement-breakpoint
CREATE TABLE `ai_chats` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`user_id` integer NOT NULL,
	`workspace_id` integer NOT NULL,
	`project_id` integer,
	`title` text(255) DEFAULT '' NOT NULL,
	`agent_id` integer,
	`model_id` integer,
	`last_message_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`leaf_message_id` text(100),
	`branched_from_chat_id` integer,
	`branched_from_message_id` text(100),
	`approval_mode` text(20) DEFAULT 'auto' NOT NULL,
	`auto_compact_percent` integer DEFAULT 95 NOT NULL,
	`web_search` integer DEFAULT false NOT NULL,
	`reply_until` integer,
	`pinned_at` integer,
	`archived_at` integer,
	`temporary` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`agent_id`) REFERENCES `ai_agents`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`model_id`) REFERENCES `ai_models`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`branched_from_chat_id`) REFERENCES `ai_chats`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `ai_chats_user_workspace_last_message` ON `ai_chats` (`user_id`,`workspace_id`,`last_message_at`);--> statement-breakpoint
CREATE TABLE `ai_document_shares` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`token` text(64) NOT NULL,
	`user_id` integer NOT NULL,
	`workspace_id` integer NOT NULL,
	`project_id` integer,
	`chat_id` integer,
	`document_id` text(40) NOT NULL,
	`version` integer NOT NULL,
	`title` text(255) NOT NULL,
	`kind` text(20) NOT NULL,
	`language` text(40),
	`content` text NOT NULL,
	`audience` text(20) NOT NULL,
	`expires_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`chat_id`) REFERENCES `ai_chats`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "ai_document_shares_audience" CHECK("ai_document_shares"."audience" in ('project', 'workspace', 'public')),
	CONSTRAINT "ai_document_shares_project" CHECK("ai_document_shares"."audience" <> 'project' or "ai_document_shares"."project_id" is not null)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ai_document_shares_token_unique` ON `ai_document_shares` (`token`);--> statement-breakpoint
CREATE INDEX `ai_document_shares_workspace_id` ON `ai_document_shares` (`workspace_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `ai_document_shares_chat_document` ON `ai_document_shares` (`chat_id`,`document_id`);--> statement-breakpoint
CREATE TABLE `ai_issue_summaries` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`issue_id` integer NOT NULL,
	`user_id` integer NOT NULL,
	`locale` text(10) NOT NULL,
	`fingerprint` text(64) NOT NULL,
	`summary` text NOT NULL,
	FOREIGN KEY (`issue_id`) REFERENCES `issues`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ai_issue_summaries_issue_user_locale_unique` ON `ai_issue_summaries` (`issue_id`,`user_id`,`locale`);--> statement-breakpoint
CREATE TABLE `ai_mcp_servers` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`created_by_id` integer,
	`updated_by_id` integer,
	`name` text(255) NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`transport` text DEFAULT 'http' NOT NULL,
	`url` text NOT NULL,
	`headers` text DEFAULT '[]' NOT NULL,
	`fields` text DEFAULT '[]' NOT NULL,
	`tools` text DEFAULT '[]' NOT NULL,
	`tools_fetched_at` integer,
	`is_active` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`created_by_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`updated_by_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "ai_mcp_servers_headers_json" CHECK(json_valid("ai_mcp_servers"."headers")),
	CONSTRAINT "ai_mcp_servers_fields_json" CHECK(json_valid("ai_mcp_servers"."fields")),
	CONSTRAINT "ai_mcp_servers_tools_json" CHECK(json_valid("ai_mcp_servers"."tools"))
);
--> statement-breakpoint
CREATE TABLE `ai_mcp_values` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`created_by_id` integer,
	`updated_by_id` integer,
	`server_id` integer NOT NULL,
	`scope` text NOT NULL,
	`scope_id` integer DEFAULT 0 NOT NULL,
	`key` text(100) NOT NULL,
	`value` text DEFAULT '' NOT NULL,
	`is_encrypted` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`created_by_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`updated_by_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`server_id`) REFERENCES `ai_mcp_servers`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ai_mcp_values_server_scope_key_unique` ON `ai_mcp_values` (`server_id`,`scope`,`scope_id`,`key`);--> statement-breakpoint
CREATE INDEX `ai_mcp_values_scope_idx` ON `ai_mcp_values` (`scope`,`scope_id`);--> statement-breakpoint
CREATE TABLE `ai_models` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`created_by_id` integer,
	`updated_by_id` integer,
	`provider_id` integer NOT NULL,
	`model_id` text(255) NOT NULL,
	`label` text(255) DEFAULT '' NOT NULL,
	`input_price` text,
	`output_price` text,
	`cache_read_price` text,
	`cache_write_price` text,
	`pricing_tiers` text DEFAULT '[]' NOT NULL,
	`pricing_source` text,
	`pricing_fetched_at` integer,
	`supports_tools` integer DEFAULT true NOT NULL,
	`supports_web_search` integer DEFAULT false NOT NULL,
	`context_window` integer,
	`image_price` text,
	`is_active` integer DEFAULT true NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`created_by_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`updated_by_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`provider_id`) REFERENCES `ai_providers`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "ai_models_pricing_tiers_json" CHECK(json_valid("ai_models"."pricing_tiers"))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ai_models_provider_id_model_id_unique` ON `ai_models` (`provider_id`,`model_id`);--> statement-breakpoint
CREATE TABLE `ai_providers` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`created_by_id` integer,
	`updated_by_id` integer,
	`name` text(255) NOT NULL,
	`type` text NOT NULL,
	`api_key` text DEFAULT '' NOT NULL,
	`base_url` text,
	`is_active` integer DEFAULT true NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`created_by_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`updated_by_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `ai_skills` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`created_by_id` integer,
	`updated_by_id` integer,
	`name` text(100) NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`content` text DEFAULT '' NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`created_by_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`updated_by_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `ai_usage` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`call_id` text(64) NOT NULL,
	`workspace_id` integer,
	`agent_id` integer,
	`model_db_id` integer,
	`user_id` integer,
	`slot` text(50) NOT NULL,
	`model_id` text(255) NOT NULL,
	`provider_type` text NOT NULL,
	`period` text(7) NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`pricing` text DEFAULT '{}' NOT NULL,
	`input_tokens` integer,
	`non_cache_input_tokens` integer,
	`cache_read_tokens` integer,
	`cache_write_tokens` integer,
	`output_tokens` integer,
	`cost_pico` integer DEFAULT 0 NOT NULL,
	`lease_expires_at` integer NOT NULL,
	`completed_at` integer,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`agent_id`) REFERENCES `ai_agents`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`model_db_id`) REFERENCES `ai_models`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "ai_usage_pricing_json" CHECK(json_valid("ai_usage"."pricing")),
	CONSTRAINT "ai_usage_cost_nonnegative" CHECK("ai_usage"."cost_pico" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ai_usage_call_id_unique` ON `ai_usage` (`call_id`);--> statement-breakpoint
CREATE INDEX `ai_usage_workspace_agent_period_idx` ON `ai_usage` (`workspace_id`,`agent_id`,`period`);--> statement-breakpoint
CREATE TABLE `ai_user_instructions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`user_id` integer NOT NULL,
	`about` text DEFAULT '' NOT NULL,
	`style` text DEFAULT '' NOT NULL,
	`enabled` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ai_user_instructions_user_id_unique` ON `ai_user_instructions` (`user_id`);--> statement-breakpoint
CREATE TABLE `ai_user_preferences` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`user_id` integer NOT NULL,
	`workspace_id` integer NOT NULL,
	`slot` text(50) NOT NULL,
	`agent_id` integer NOT NULL,
	`model_id` integer,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`agent_id`) REFERENCES `ai_agents`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`model_id`) REFERENCES `ai_models`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ai_user_preferences_user_workspace_slot_unique` ON `ai_user_preferences` (`user_id`,`workspace_id`,`slot`);--> statement-breakpoint
CREATE TABLE `workspace_ai_agents` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`created_by_id` integer,
	`updated_by_id` integer,
	`workspace_id` integer NOT NULL,
	`agent_id` integer NOT NULL,
	`monthly_budget_usd` text,
	`default_model_id` integer,
	FOREIGN KEY (`created_by_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`updated_by_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`agent_id`) REFERENCES `ai_agents`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`default_model_id`) REFERENCES `ai_models`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `workspace_ai_agents_workspace_id_agent_id_unique` ON `workspace_ai_agents` (`workspace_id`,`agent_id`);--> statement-breakpoint
CREATE INDEX `workspace_ai_agents_agent_id_idx` ON `workspace_ai_agents` (`agent_id`);