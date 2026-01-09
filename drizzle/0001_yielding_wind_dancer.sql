CREATE TABLE `chat_history` (
	`id` int AUTO_INCREMENT NOT NULL,
	`planId` int NOT NULL,
	`role` enum('user','assistant') NOT NULL,
	`content` text NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `chat_history_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `event_plans` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`title` varchar(255) NOT NULL,
	`eventType` varchar(100) NOT NULL,
	`budget` decimal(12,2),
	`attendeeCount` int,
	`eventDate` timestamp,
	`location` text,
	`theme` json,
	`schedule` json,
	`materials` json,
	`staffing` json,
	`venue` json,
	`budgetBreakdown` json,
	`status` enum('draft','generating','completed') NOT NULL DEFAULT 'draft',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `event_plans_id` PRIMARY KEY(`id`)
);
