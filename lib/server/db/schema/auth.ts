import { sql } from 'drizzle-orm';
import { boolean, pgTable, timestamp, uniqueIndex, varchar } from 'drizzle-orm/pg-core';

// App profile for each Supabase Auth user. `id` is the Supabase user id
// (auth.users.id); the row is created on first sign-in (lib/server/auth.ts).
export const usersTable = pgTable('users', {
  id: varchar('id')
    .primaryKey()
    .default(sql`gen_random_uuid()`),
  email: varchar('email').unique(),
  firstName: varchar('first_name'),
  lastName: varchar('last_name'),
  profileImageUrl: varchar('profile_image_url'),
  username: varchar('username', { length: 24 }),
  // The name friends see; empty means first/last name, then the username.
  displayName: varchar('display_name', { length: 40 }),
  // How this person hears about friend requests: a badge on the Friends tab, an email, or both.
  friendRequestsInApp: boolean('friend_requests_in_app').notNull().default(true),
  friendRequestsEmail: boolean('friend_requests_email').notNull().default(true),
  // Last friend-request email sent to this person (at most one per 12 hours).
  friendRequestEmailedAt: timestamp('friend_request_emailed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
}, (table) => [
  uniqueIndex('users_username_case_insensitive_unique').on(sql`lower(${table.username})`),
]);

export type UpsertUser = typeof usersTable.$inferInsert;
export type User = typeof usersTable.$inferSelect;
