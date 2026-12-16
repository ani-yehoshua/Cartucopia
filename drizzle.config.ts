import { defineConfig } from "drizzle-kit";

// `npm run db:generate` writes SQL migrations into supabase/migrations so they
// can be applied with the Supabase CLI or pasted into the SQL editor.
const databaseUrl = process.env.DATABASE_URL ?? process.env.POSTGRES_URL;

export default defineConfig({
    schema: "./lib/server/db/schema/index.ts",
    out: "./supabase/migrations",
    dialect: "postgresql",
    migrations: { prefix: "timestamp" },
    ...(databaseUrl ? { dbCredentials: { url: databaseUrl } } : {}),
});
