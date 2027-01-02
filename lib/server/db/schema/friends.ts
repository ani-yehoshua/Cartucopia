import {
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { usersTable } from "./auth";

export type SharedRecipeSnapshot = {
  id: string;
  name: string;
  category: string;
  description: string;
  ingredients: string[];
  prepMinutes: number;
  instructions: string[];
};

export const friendConnectionsTable = pgTable(
  "friend_connections",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    requesterUserId: varchar("requester_user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    recipientUserId: varchar("recipient_user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    status: varchar("status", { length: 16 })
      .$type<"pending" | "accepted">()
      .notNull()
      .default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("friend_connections_pair_unique").on(
      sql`least(${table.requesterUserId}, ${table.recipientUserId})`,
      sql`greatest(${table.requesterUserId}, ${table.recipientUserId})`,
    ),
    index("friend_connections_requester_idx").on(table.requesterUserId, table.status),
    index("friend_connections_recipient_idx").on(table.recipientUserId, table.status),
  ],
);

export const friendInvitesTable = pgTable(
  "friend_invites",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    codeHash: varchar("code_hash", { length: 64 }).notNull().unique(),
    createdByUserId: varchar("created_by_user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    consumedByUserId: varchar("consumed_by_user_id").references(() => usersTable.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("friend_invites_expiry_idx").on(table.expiresAt)],
);

export const mealPhotoUploadsTable = pgTable(
  "meal_photo_uploads",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: varchar("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    objectPath: varchar("object_path", { length: 500 }).notNull().unique(),
    contentType: varchar("content_type", { length: 80 }).notNull(),
    size: integer("size").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    attachedAt: timestamp("attached_at", { withTimezone: true }),
  },
  (table) => [index("meal_photo_uploads_owner_idx").on(table.userId, table.createdAt)],
);

export const mealPostsTable = pgTable(
  "meal_posts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    authorUserId: varchar("author_user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    mediaUploadId: uuid("media_upload_id")
      .notNull()
      .unique()
      .references(() => mealPhotoUploadsTable.id, { onDelete: "cascade" }),
    caption: varchar("caption", { length: 500 }).notNull().default(""),
    recipeId: varchar("recipe_id", { length: 120 }),
    recipeName: varchar("recipe_name", { length: 120 }),
    // A copy of the linked recipe at posting time, so friends can save or pass it on.
    recipe: jsonb("recipe").$type<SharedRecipeSnapshot>(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("meal_posts_author_created_idx").on(table.authorUserId, table.createdAt),
    index("meal_posts_created_idx").on(table.createdAt),
  ],
);

export const mealPostCommentsTable = pgTable(
  "meal_post_comments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    postId: uuid("post_id")
      .notNull()
      .references(() => mealPostsTable.id, { onDelete: "cascade" }),
    authorUserId: varchar("author_user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    text: varchar("text", { length: 500 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("meal_post_comments_post_created_idx").on(table.postId, table.createdAt)],
);

export const mealPostReactionsTable = pgTable(
  "meal_post_reactions",
  {
    postId: uuid("post_id")
      .notNull()
      .references(() => mealPostsTable.id, { onDelete: "cascade" }),
    userId: varchar("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    emoji: varchar("emoji", { length: 16 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.postId, table.userId, table.emoji] }),
    index("meal_post_reactions_post_idx").on(table.postId),
  ],
);

export const recipeSharesTable = pgTable(
  "recipe_shares",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    senderUserId: varchar("sender_user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    recipientUserId: varchar("recipient_user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    recipe: jsonb("recipe").$type<SharedRecipeSnapshot>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    savedAt: timestamp("saved_at", { withTimezone: true }),
  },
  (table) => [
    index("recipe_shares_recipient_created_idx").on(table.recipientUserId, table.createdAt),
    index("recipe_shares_sender_created_idx").on(table.senderUserId, table.createdAt),
  ],
);

export type FriendChallengeType = "no-waste-week" | "pantry-clean-out";

export const friendChallengesTable = pgTable(
  "friend_challenges",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    type: varchar("type", { length: 24 }).$type<FriendChallengeType>().notNull(),
    title: varchar("title", { length: 100 }).notNull(),
    createdByUserId: varchar("created_by_user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    startsOn: date("starts_on", { mode: "string" }).notNull(),
    endsOn: date("ends_on", { mode: "string" }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("friend_challenges_dates_idx").on(table.startsOn, table.endsOn)],
);

export const friendChallengeParticipantsTable = pgTable(
  "friend_challenge_participants",
  {
    challengeId: uuid("challenge_id")
      .notNull()
      .references(() => friendChallengesTable.id, { onDelete: "cascade" }),
    userId: varchar("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    progress: integer("progress").notNull().default(0),
    joinedAt: timestamp("joined_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.challengeId, table.userId] }),
    index("friend_challenge_participants_user_idx").on(table.userId),
  ],
);

/** A block hides each person from the other: no search result, request, invite, feed or comment. */
export const friendBlocksTable = pgTable(
  "friend_blocks",
  {
    blockerUserId: varchar("blocker_user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    blockedUserId: varchar("blocked_user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.blockerUserId, table.blockedUserId] }),
    index("friend_blocks_blocked_idx").on(table.blockedUserId),
  ],
);

export type ContentReportKind = "post" | "comment" | "recipe" | "account";

/** Reports of friends' posts, comments, shared recipes or accounts, for the support inbox. */
export const contentReportsTable = pgTable(
  "content_reports",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    reporterUserId: varchar("reporter_user_id").references(() => usersTable.id, { onDelete: "set null" }),
    reportedUserId: varchar("reported_user_id").references(() => usersTable.id, { onDelete: "set null" }),
    kind: varchar("kind", { length: 16 }).$type<ContentReportKind>().notNull(),
    targetId: varchar("target_id", { length: 120 }).notNull(),
    reason: varchar("reason", { length: 500 }).notNull().default(""),
    /** What the reported content said when it was reported, in case it's edited or deleted. */
    snapshot: varchar("snapshot", { length: 2000 }).notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  (table) => [index("content_reports_created_idx").on(table.createdAt)],
);
