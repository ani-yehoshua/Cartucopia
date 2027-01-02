ALTER TABLE "users" ADD COLUMN "display_name" varchar(40);--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "friend_requests_in_app" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "friend_requests_email" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "friend_request_emailed_at" timestamp with time zone;