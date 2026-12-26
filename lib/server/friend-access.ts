import "server-only";
import type { ApiRequest, ApiResponse } from "@/lib/server/http";
import { and, eq, or } from "drizzle-orm";
import {
  db,
  friendBlocksTable,
  friendConnectionsTable,
} from "@/lib/server/db";
import { canAccessFriendContent } from "@/lib/server/friend-policy";

export function requireUserId(req: ApiRequest, res: ApiResponse): string | null {
  if (!req.user) {
    res.status(401).json({ error: "Please sign in to use friends." });
    return null;
  }
  return req.user.id;
}

/** Everyone this user blocked or was blocked by: neither side sees the other. */
export async function blockedUserIds(userId: string): Promise<Set<string>> {
  const rows = await db
    .select()
    .from(friendBlocksTable)
    .where(or(eq(friendBlocksTable.blockerUserId, userId), eq(friendBlocksTable.blockedUserId, userId)));
  return new Set(rows.map((row) => row.blockerUserId === userId ? row.blockedUserId : row.blockerUserId));
}

export async function isBlockedBetween(userA: string, userB: string): Promise<boolean> {
  const [row] = await db
    .select({ blockerUserId: friendBlocksTable.blockerUserId })
    .from(friendBlocksTable)
    .where(or(
      and(eq(friendBlocksTable.blockerUserId, userA), eq(friendBlocksTable.blockedUserId, userB)),
      and(eq(friendBlocksTable.blockerUserId, userB), eq(friendBlocksTable.blockedUserId, userA)),
    ))
    .limit(1);
  return !!row;
}

export async function acceptedFriendIds(userId: string): Promise<string[]> {
  const relationships = await db
    .select()
    .from(friendConnectionsTable)
    .where(
      and(
        eq(friendConnectionsTable.status, "accepted"),
        or(
          eq(friendConnectionsTable.requesterUserId, userId),
          eq(friendConnectionsTable.recipientUserId, userId),
        ),
      ),
    );
  return relationships.map((relationship) =>
    relationship.requesterUserId === userId
      ? relationship.recipientUserId
      : relationship.requesterUserId,
  );
}

export async function canAccessUserContent(
  requesterUserId: string,
  authorUserId: string,
): Promise<boolean> {
  if (requesterUserId === authorUserId) return true;
  const relationships = await db
    .select({
      requesterUserId: friendConnectionsTable.requesterUserId,
      recipientUserId: friendConnectionsTable.recipientUserId,
      status: friendConnectionsTable.status,
    })
    .from(friendConnectionsTable)
    .where(
      and(
        eq(friendConnectionsTable.status, "accepted"),
        or(
          and(
            eq(friendConnectionsTable.requesterUserId, requesterUserId),
            eq(friendConnectionsTable.recipientUserId, authorUserId),
          ),
          and(
            eq(friendConnectionsTable.requesterUserId, authorUserId),
            eq(friendConnectionsTable.recipientUserId, requesterUserId),
          ),
        ),
      ),
    );
  return canAccessFriendContent(requesterUserId, authorUserId, relationships);
}
