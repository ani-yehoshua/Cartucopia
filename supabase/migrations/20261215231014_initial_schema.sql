CREATE TABLE "users" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" varchar,
	"first_name" varchar,
	"last_name" varchar,
	"profile_image_url" varchar,
	"username" varchar(24),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "household_invites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"code_hash" varchar(64) NOT NULL,
	"created_by" varchar NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone,
	"consumed_by" varchar,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "household_invites_code_hash_unique" UNIQUE("code_hash")
);
--> statement-breakpoint
CREATE TABLE "household_members" (
	"household_id" uuid NOT NULL,
	"user_id" varchar NOT NULL,
	"role" varchar(16) DEFAULT 'member' NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "household_members_household_id_user_id_pk" PRIMARY KEY("household_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "household_state" (
	"household_id" uuid PRIMARY KEY NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"initialized" boolean DEFAULT false NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "households" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(80) NOT NULL,
	"created_by" varchar NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "weekly_planning_items" (
	"session_id" uuid NOT NULL,
	"item_id" varchar(120) NOT NULL,
	"candidate" jsonb NOT NULL,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "weekly_planning_items_session_id_item_id_pk" PRIMARY KEY("session_id","item_id")
);
--> statement-breakpoint
CREATE TABLE "weekly_planning_matches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"item_id" varchar(120) NOT NULL,
	"matched_at" timestamp with time zone DEFAULT now() NOT NULL,
	"planned_date" date
);
--> statement-breakpoint
CREATE TABLE "weekly_planning_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"week_start" date NOT NULL,
	"kind" varchar(16) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "weekly_planning_votes" (
	"session_id" uuid NOT NULL,
	"item_id" varchar(120) NOT NULL,
	"user_id" varchar NOT NULL,
	"vote" boolean NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "weekly_planning_votes_session_id_item_id_user_id_pk" PRIMARY KEY("session_id","item_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "friend_challenge_participants" (
	"challenge_id" uuid NOT NULL,
	"user_id" varchar NOT NULL,
	"progress" integer DEFAULT 0 NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "friend_challenge_participants_challenge_id_user_id_pk" PRIMARY KEY("challenge_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "friend_challenges" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"type" varchar(24) NOT NULL,
	"title" varchar(100) NOT NULL,
	"created_by_user_id" varchar NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "friend_connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"requester_user_id" varchar NOT NULL,
	"recipient_user_id" varchar NOT NULL,
	"status" varchar(16) DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"accepted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "friend_invites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code_hash" varchar(64) NOT NULL,
	"created_by_user_id" varchar NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone,
	"consumed_by_user_id" varchar,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "friend_invites_code_hash_unique" UNIQUE("code_hash")
);
--> statement-breakpoint
CREATE TABLE "meal_photo_uploads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" varchar NOT NULL,
	"object_path" varchar(500) NOT NULL,
	"content_type" varchar(80) NOT NULL,
	"size" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"attached_at" timestamp with time zone,
	CONSTRAINT "meal_photo_uploads_object_path_unique" UNIQUE("object_path")
);
--> statement-breakpoint
CREATE TABLE "meal_post_comments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"post_id" uuid NOT NULL,
	"author_user_id" varchar NOT NULL,
	"text" varchar(500) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "meal_post_reactions" (
	"post_id" uuid NOT NULL,
	"user_id" varchar NOT NULL,
	"emoji" varchar(16) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "meal_post_reactions_post_id_user_id_emoji_pk" PRIMARY KEY("post_id","user_id","emoji")
);
--> statement-breakpoint
CREATE TABLE "meal_posts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"author_user_id" varchar NOT NULL,
	"media_upload_id" uuid NOT NULL,
	"caption" varchar(500) DEFAULT '' NOT NULL,
	"recipe_id" varchar(120),
	"recipe_name" varchar(120),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "meal_posts_media_upload_id_unique" UNIQUE("media_upload_id")
);
--> statement-breakpoint
CREATE TABLE "recipe_shares" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sender_user_id" varchar NOT NULL,
	"recipient_user_id" varchar NOT NULL,
	"recipe" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"saved_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "household_invites" ADD CONSTRAINT "household_invites_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household_invites" ADD CONSTRAINT "household_invites_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household_invites" ADD CONSTRAINT "household_invites_consumed_by_users_id_fk" FOREIGN KEY ("consumed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household_members" ADD CONSTRAINT "household_members_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household_members" ADD CONSTRAINT "household_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household_state" ADD CONSTRAINT "household_state_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "households" ADD CONSTRAINT "households_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "weekly_planning_items" ADD CONSTRAINT "weekly_planning_items_session_id_weekly_planning_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."weekly_planning_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "weekly_planning_matches" ADD CONSTRAINT "weekly_planning_matches_session_id_weekly_planning_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."weekly_planning_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "weekly_planning_sessions" ADD CONSTRAINT "weekly_planning_sessions_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "weekly_planning_votes" ADD CONSTRAINT "weekly_planning_votes_session_id_weekly_planning_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."weekly_planning_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "weekly_planning_votes" ADD CONSTRAINT "weekly_planning_votes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "friend_challenge_participants" ADD CONSTRAINT "friend_challenge_participants_challenge_id_friend_challenges_id_fk" FOREIGN KEY ("challenge_id") REFERENCES "public"."friend_challenges"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "friend_challenge_participants" ADD CONSTRAINT "friend_challenge_participants_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "friend_challenges" ADD CONSTRAINT "friend_challenges_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "friend_connections" ADD CONSTRAINT "friend_connections_requester_user_id_users_id_fk" FOREIGN KEY ("requester_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "friend_connections" ADD CONSTRAINT "friend_connections_recipient_user_id_users_id_fk" FOREIGN KEY ("recipient_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "friend_invites" ADD CONSTRAINT "friend_invites_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "friend_invites" ADD CONSTRAINT "friend_invites_consumed_by_user_id_users_id_fk" FOREIGN KEY ("consumed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_photo_uploads" ADD CONSTRAINT "meal_photo_uploads_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_post_comments" ADD CONSTRAINT "meal_post_comments_post_id_meal_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."meal_posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_post_comments" ADD CONSTRAINT "meal_post_comments_author_user_id_users_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_post_reactions" ADD CONSTRAINT "meal_post_reactions_post_id_meal_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."meal_posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_post_reactions" ADD CONSTRAINT "meal_post_reactions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_posts" ADD CONSTRAINT "meal_posts_author_user_id_users_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_posts" ADD CONSTRAINT "meal_posts_media_upload_id_meal_photo_uploads_id_fk" FOREIGN KEY ("media_upload_id") REFERENCES "public"."meal_photo_uploads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipe_shares" ADD CONSTRAINT "recipe_shares_sender_user_id_users_id_fk" FOREIGN KEY ("sender_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipe_shares" ADD CONSTRAINT "recipe_shares_recipient_user_id_users_id_fk" FOREIGN KEY ("recipient_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "users_username_case_insensitive_unique" ON "users" USING btree (lower("username"));--> statement-breakpoint
CREATE INDEX "household_invites_household_idx" ON "household_invites" USING btree ("household_id");--> statement-breakpoint
CREATE INDEX "household_invites_expiry_idx" ON "household_invites" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "household_members_one_household_per_user" ON "household_members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "household_members_household_idx" ON "household_members" USING btree ("household_id");--> statement-breakpoint
CREATE INDEX "weekly_planning_items_session_idx" ON "weekly_planning_items" USING btree ("session_id");--> statement-breakpoint
CREATE UNIQUE INDEX "weekly_planning_matches_session_item" ON "weekly_planning_matches" USING btree ("session_id","item_id");--> statement-breakpoint
CREATE INDEX "weekly_planning_matches_session_idx" ON "weekly_planning_matches" USING btree ("session_id");--> statement-breakpoint
CREATE UNIQUE INDEX "weekly_planning_sessions_household_week_kind" ON "weekly_planning_sessions" USING btree ("household_id","week_start","kind");--> statement-breakpoint
CREATE INDEX "weekly_planning_sessions_week_idx" ON "weekly_planning_sessions" USING btree ("week_start");--> statement-breakpoint
CREATE INDEX "weekly_planning_votes_session_item_idx" ON "weekly_planning_votes" USING btree ("session_id","item_id");--> statement-breakpoint
CREATE INDEX "friend_challenge_participants_user_idx" ON "friend_challenge_participants" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "friend_challenges_dates_idx" ON "friend_challenges" USING btree ("starts_on","ends_on");--> statement-breakpoint
CREATE UNIQUE INDEX "friend_connections_pair_unique" ON "friend_connections" USING btree (least("requester_user_id", "recipient_user_id"),greatest("requester_user_id", "recipient_user_id"));--> statement-breakpoint
CREATE INDEX "friend_connections_requester_idx" ON "friend_connections" USING btree ("requester_user_id","status");--> statement-breakpoint
CREATE INDEX "friend_connections_recipient_idx" ON "friend_connections" USING btree ("recipient_user_id","status");--> statement-breakpoint
CREATE INDEX "friend_invites_expiry_idx" ON "friend_invites" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "meal_photo_uploads_owner_idx" ON "meal_photo_uploads" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "meal_post_comments_post_created_idx" ON "meal_post_comments" USING btree ("post_id","created_at");--> statement-breakpoint
CREATE INDEX "meal_post_reactions_post_idx" ON "meal_post_reactions" USING btree ("post_id");--> statement-breakpoint
CREATE INDEX "meal_posts_author_created_idx" ON "meal_posts" USING btree ("author_user_id","created_at");--> statement-breakpoint
CREATE INDEX "meal_posts_created_idx" ON "meal_posts" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "recipe_shares_recipient_created_idx" ON "recipe_shares" USING btree ("recipient_user_id","created_at");--> statement-breakpoint
CREATE INDEX "recipe_shares_sender_created_idx" ON "recipe_shares" USING btree ("sender_user_id","created_at");