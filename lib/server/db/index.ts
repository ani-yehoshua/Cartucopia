import "server-only";
import { attachDatabasePool } from "@vercel/functions";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

const { Pool } = pg;

// DATABASE_URL, or POSTGRES_URL from the Supabase Vercel integration
// (both are the transaction pooler on port 6543).
const rawUrl = process.env.DATABASE_URL ?? process.env.POSTGRES_URL;

if (!rawUrl) {
    throw new Error(
        "DATABASE_URL (or POSTGRES_URL) must be set to the Supabase Postgres connection string.",
    );
}

// node-postgres treats sslmode=require as verify-full, which rejects Supabase's
// own CA. Opt in to standard libpq semantics: encrypted, as the URL asks.
const connectionString =
    /[?&]sslmode=/.test(rawUrl) && !/[?&]uselibpqcompat=/.test(rawUrl)
        ? `${rawUrl}&uselibpqcompat=true`
        : rawUrl;

// Reuse one pool per server instance (and across dev hot reloads).
const globalForDb = globalThis as unknown as { cartucopiaPool?: pg.Pool };

export const pool =
    globalForDb.cartucopiaPool ??
    new Pool({
        connectionString,
        max: 5,
        idleTimeoutMillis: 5_000,
    });

if (process.env.NODE_ENV !== "production") globalForDb.cartucopiaPool = pool;

// Lets Vercel Fluid compute close idle connections before suspending.
attachDatabasePool(pool);

export const db = drizzle(pool, { schema });

export * from "./schema";
