import {
  boolean,
  date,
  index,
  jsonb,
  pgTable,
  primaryKey,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { householdsTable } from "./household";
import { usersTable } from "./auth";

export type WeeklyPlanningKind = "dinners" | "groceries";

export type WeeklyPlanningCandidate = {
  id: string;
  name: string;
  category: string;
  description: string;
  ingredients: string[];
  prepMinutes: number;
  priceEstimate: number;
  store: string;
  source: "saved" | "imported" | "pantry-suggestion" | "grocery-list";
};

export const weeklyPlanningSessionsTable = pgTable(
  "weekly_planning_sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    householdId: uuid("household_id")
      .notNull()
      .references(() => householdsTable.id, { onDelete: "cascade" }),
    weekStart: date("week_start", { mode: "string" }).notNull(),
    kind: varchar("kind", { length: 16 }).$type<WeeklyPlanningKind>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("weekly_planning_sessions_household_week_kind").on(
      table.householdId,
      table.weekStart,
      table.kind,
    ),
    index("weekly_planning_sessions_week_idx").on(table.weekStart),
  ],
);

export const weeklyPlanningItemsTable = pgTable(
  "weekly_planning_items",
  {
    sessionId: uuid("session_id")
      .notNull()
      .references(() => weeklyPlanningSessionsTable.id, { onDelete: "cascade" }),
    itemId: varchar("item_id", { length: 120 }).notNull(),
    candidate: jsonb("candidate").$type<WeeklyPlanningCandidate>().notNull(),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.sessionId, table.itemId] }),
    index("weekly_planning_items_session_idx").on(table.sessionId),
  ],
);

export const weeklyPlanningVotesTable = pgTable(
  "weekly_planning_votes",
  {
    sessionId: uuid("session_id")
      .notNull()
      .references(() => weeklyPlanningSessionsTable.id, { onDelete: "cascade" }),
    itemId: varchar("item_id", { length: 120 }).notNull(),
    userId: varchar("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    vote: boolean("vote").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.sessionId, table.itemId, table.userId] }),
    index("weekly_planning_votes_session_item_idx").on(table.sessionId, table.itemId),
  ],
);

export const weeklyPlanningMatchesTable = pgTable(
  "weekly_planning_matches",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => weeklyPlanningSessionsTable.id, { onDelete: "cascade" }),
    itemId: varchar("item_id", { length: 120 }).notNull(),
    matchedAt: timestamp("matched_at", { withTimezone: true }).notNull().defaultNow(),
    plannedDate: date("planned_date", { mode: "string" }),
  },
  (table) => [
    uniqueIndex("weekly_planning_matches_session_item").on(table.sessionId, table.itemId),
    index("weekly_planning_matches_session_idx").on(table.sessionId),
  ],
);
