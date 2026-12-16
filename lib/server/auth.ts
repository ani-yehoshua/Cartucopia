import "server-only";
import { sql } from "drizzle-orm";
import { headers } from "next/headers";
import type { AuthUser } from "@/lib/api/zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { db, usersTable } from "@/lib/server/db";

// Users whose `users` row is known to be current in this server instance (by
// email, which can change from the account page), so we don't upsert on every
// request.
const knownUsers = new Map<string, string | null>();

function stringClaim(value: unknown): string | null {
    return typeof value === "string" && value.trim() ? value.trim() : null;
}

/**
 * Reads the signed-in Supabase user from the request cookies and makes sure
 * the matching `users` row exists (household, friend, and planning tables
 * reference it). Returns null when nobody is signed in.
 */
export async function getAuthUser(): Promise<AuthUser | null> {
    const supabase = await createSupabaseServerClient();
    // The App Store app sends its session as a bearer token; the website uses cookies.
    // Either way getClaims verifies the token's signature before it is trusted.
    const bearer = (await headers()).get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
    const { data, error } = await supabase.auth.getClaims(bearer);
    const claims = data?.claims;
    if (error || !claims?.sub) return null;

    const meta = (claims.user_metadata ?? {}) as Record<string, unknown>;
    const fullName = stringClaim(meta.full_name) ?? stringClaim(meta.name);
    const profile = {
        id: claims.sub,
        email: stringClaim(claims.email),
        firstName:
            stringClaim(meta.first_name) ?? fullName?.split(" ")[0] ?? null,
        lastName:
            stringClaim(meta.last_name) ??
            (fullName?.includes(" ")
                ? fullName.split(" ").slice(1).join(" ")
                : null),
        profileImageUrl:
            stringClaim(meta.avatar_url) ?? stringClaim(meta.picture),
    };

    if (knownUsers.get(profile.id) !== profile.email) {
        await db
            .insert(usersTable)
            .values(profile)
            .onConflictDoUpdate({
                target: usersTable.id,
                set: {
                    email: profile.email,
                    // Keep names/photos the user already has if the
                    // provider doesn't send any.
                    firstName: sql`coalesce(excluded.first_name, ${usersTable.firstName})`,
                    lastName: sql`coalesce(excluded.last_name, ${usersTable.lastName})`,
                    profileImageUrl: sql`coalesce(excluded.profile_image_url, ${usersTable.profileImageUrl})`,
                    updatedAt: new Date(),
                },
            });
        knownUsers.set(profile.id, profile.email);
    }

    return profile;
}
