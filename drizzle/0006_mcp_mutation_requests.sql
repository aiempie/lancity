CREATE TABLE `mcp_mutation_requests` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`token_id` integer NOT NULL,
	`tool` text NOT NULL,
	`request_id` text NOT NULL,
	`fingerprint` text NOT NULL,
	`resource_id` integer NOT NULL,
	FOREIGN KEY (`token_id`) REFERENCES `api_tokens`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `mcp_mutation_requests_token_tool_request_key` ON `mcp_mutation_requests` (`token_id`,`tool`,`request_id`);