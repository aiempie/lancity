ALTER TABLE `ai_agents` ADD `allow_custom_mcp` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `ai_mcp_servers` ADD `owner_scope` text DEFAULT 'instance' NOT NULL;--> statement-breakpoint
ALTER TABLE `ai_mcp_servers` ADD `workspace_id` integer REFERENCES workspaces(id) ON DELETE cascade;--> statement-breakpoint
ALTER TABLE `ai_mcp_servers` ADD `project_id` integer REFERENCES projects(id) ON DELETE cascade;--> statement-breakpoint
ALTER TABLE `ai_mcp_servers` ADD `user_id` integer REFERENCES user(id) ON DELETE cascade;--> statement-breakpoint
CREATE INDEX `ai_mcp_servers_owner_idx` ON `ai_mcp_servers` (`owner_scope`,`workspace_id`,`project_id`,`user_id`);