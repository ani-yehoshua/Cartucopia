import "server-only";
import { attachDatabasePool } from "@vercel/functions";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

const { Pool } = pg;

type Database = NodePgDatabase<typeof schema> & { $client: pg.Pool };

// Reuse one connection per server instance (and across dev hot reloads).
const globalForDb = globalThis as unknown as { cartucopiaDb?: Database };

// Connect on first query, not on import, so `next build` doesn't need
// database credentials.
function getDb(): Database {
    if (globalForDb.cartucopiaDb) return globalForDb.cartucopiaDb;

    // DATABASE_URL, or POSTGRES_URL from the Supabase Vercel integration
    // (both are the transaction pooler on port 6543).
    const rawUrl = process.env.DATABASE_URL ?? process.env.POSTGRES_URL;
    if (!rawUrl) {
        throw new Error(
            "DATABASE_URL (or POSTGRES_URL) must be set to the Supabase Postgres connection string.",
        );
    }

    // node-postgres treats sslmode=require as verify-full, which rejects
    // Supabase's own CA. Opt in to standard libpq semantics: encrypted, as the
    // URL asks.
    const connectionString =
        /[?&]sslmode=/.test(rawUrl) && !/[?&]uselibpqcompat=/.test(rawUrl)
            ? `${rawUrl}&uselibpqcompat=true`
            : rawUrl;

    const pool = new Pool({
        connectionString,
        max: 5,
        idleTimeoutMillis: 5_000,
    });

    // Lets Vercel Fluid compute close idle connections before suspending.
    attachDatabasePool(pool);

    globalForDb.cartucopiaDb = drizzle(pool, { schema });
    return globalForDb.cartucopiaDb;
}

export const db = new Proxy({} as Database, {
    get(_target, property) {
        const database = getDb();
        const value = Reflect.get(database, property, database);
        return typeof value === "function" ? value.bind(database) : value;
    },
});

export * from "./schema";
